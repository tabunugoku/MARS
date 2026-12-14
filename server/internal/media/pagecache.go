package media

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/tabunugoku/mars/server/internal/archive"
)

var bookIDPattern = regexp.MustCompile(`^[0-9A-Za-z]{1,64}$`)

const (
	keyFileName = "key"
	tmpInfix    = ".tmp-"
	staleTmp    = time.Hour

	defaultExtractions = 2
	reconcileInterval  = 5 * time.Minute
)

// PageCache keeps extracted pages on disk for archives without cheap random
// access. Layout: Dir/<bookID>/<n> for each page, and Dir/<bookID>/key
// holding the file-version key, written last. Use it through a pointer.
type PageCache struct {
	Dir      string // e.g. DATA/cache/pages
	MaxBytes int64  // total budget; least recently used books are evicted beyond it

	// MaxExtractions limits how many archives are extracted at once, which
	// bounds the temporary disk space in use. Zero means 2.
	MaxExtractions int

	mu    sync.Mutex
	books map[string]*bookLock
	sem   chan struct{} // extraction slots, created on first use under mu

	// In-memory per-book size and last-use accounting, avoiding full-cache
	// directory walks on every miss. Reconciled against disk on first use and
	// periodically thereafter under reconcileMu + per-book permits.
	// PageCache assumes it is the exclusive writer of Dir.
	reconcileMu   sync.Mutex
	acctMu        sync.Mutex
	acctReady     bool
	acct          map[string]bookAcct
	acctTotal     int64
	reserved      int64
	lastReconcile time.Time
}

type bookAcct struct {
	size   int64
	used   time.Time
	dirMod time.Time
}

// bookLock serialises extraction for one book with a context-selectable
// 1-buffered permit channel. refs counts holders and waiters so the entry
// can be removed from the map when nobody uses it.
type bookLock struct {
	ch   chan struct{}
	refs int
}

// Open returns page n (1-based) of the book as an open file, extracting the
// whole book on first use. key identifies the file version (e.g. size+mtime);
// a different key re-extracts. The file is opened while the book's lock is
// held, so eviction cannot delete it between validation and open. The caller
// must close it.
func (c *PageCache) Open(ctx context.Context, bookID, key string, archivePath archive.Path, pages []Page, n int) (*os.File, error) {
	if n < 1 || n > len(pages) {
		return nil, fmt.Errorf("media: page %d out of range 1..%d", n, len(pages))
	}
	digest := PagesHash(pages)
	drawn := drawnBook(archivePath, pages)
	return c.OpenWithLoader(ctx, bookID, key, digest, drawn, archivePath, n, pages[n-1].Entry, func(context.Context) ([]Page, error) {
		return pages, nil
	})
}

// OpenWithLoader is Open when the caller already has the book's persisted
// manifest digest, drawn-page flag, and requested page's entry name. Warm
// cache hits and single drawn PDF page misses return without calling loadPages.
func (c *PageCache) OpenWithLoader(
	ctx context.Context,
	bookID, versionKey, pagesDigest string,
	drawn bool,
	archivePath archive.Path,
	n int,
	pageEntry string,
	loadPages func(context.Context) ([]Page, error),
) (*os.File, error) {
	if !bookIDPattern.MatchString(bookID) {
		return nil, fmt.Errorf("media: invalid book id %q", bookID)
	}
	if n < 1 {
		return nil, fmt.Errorf("media: page %d out of range", n)
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	// The page list digest is part of the key: a new analysis of the same file
	// can change what a page number holds (a PDF page that was served as its
	// JPEG and is drawn now), and a cached page must not outlive that.
	key := versionKey + "-" + pagesDigest
	unlock, err := c.lockBook(ctx, bookID)
	if err != nil {
		return nil, err
	}
	defer unlock()

	if drawn {
		return c.openPage(ctx, bookID, key, pagesDigest, archivePath, n, pageEntry, loadPages)
	}

	bookDir := filepath.Join(c.Dir, bookID)
	pagePath := filepath.Join(bookDir, strconv.Itoa(n))
	// A valid dir without the page was filled one page at a time (an earlier
	// analysis had drawn pages), so it is extracted again in full.
	if c.valid(bookDir, key) && fileExists(pagePath) {
		now := time.Now()
		if err := os.Chtimes(filepath.Join(bookDir, keyFileName), now, now); err != nil {
			return nil, err
		}
		c.touchBook(bookID, now)
	} else {
		pages, err := loadPages(ctx)
		if err != nil {
			return nil, err
		}
		if PagesHash(pages) != pagesDigest {
			return nil, ErrManifestChanged
		}
		if n > len(pages) {
			return nil, fmt.Errorf("media: page %d out of range 1..%d", n, len(pages))
		}
		if err := c.extract(ctx, bookID, key, archivePath, pages); err != nil {
			return nil, err
		}
	}

	f, err := os.Open(pagePath)
	if err != nil {
		return nil, fmt.Errorf("media: page %d not cached: %w", n, err)
	}
	return f, nil
}

// PagesHash identifies the page list: each page's number and entry name.
func PagesHash(pages []Page) string {
	h := sha256.New()
	for _, p := range pages {
		fmt.Fprintf(h, "%d\x00%s\x00", p.Number, p.Entry)
	}
	return hex.EncodeToString(h.Sum(nil)[:8])
}

// HasDrawnPages reports whether a book of format has any PDF page rendered by pdfium.
func HasDrawnPages(format archive.Format, pages []Page) bool {
	if format != archive.PDF {
		return false
	}
	for _, p := range pages {
		if _, ok := archive.RenderedPDFPage(p.Entry); ok {
			return true
		}
	}
	return false
}

// drawnBook reports whether the book is a PDF with pages drawn by pdfium. Such
// a book is cached one page at a time (see openPage); any other book is
// extracted whole.
func drawnBook(archivePath archive.Path, pages []Page) bool {
	f, ok := archive.FormatOf(archivePath.Rel)
	if !ok {
		return false
	}
	return HasDrawnPages(f, pages)
}

// openPage is Open for a book with drawn pages. Each page is written the first
// time it is asked for: a drawn page is rendered alone, and the image pages
// are extracted in one walk that never draws anything. The caller holds the
// book's lock.
func (c *PageCache) openPage(
	ctx context.Context,
	bookID, key, pagesDigest string,
	archivePath archive.Path,
	n int,
	pageEntry string,
	loadPages func(context.Context) ([]Page, error),
) (*os.File, error) {
	bookDir := filepath.Join(c.Dir, bookID)
	pagePath := filepath.Join(bookDir, strconv.Itoa(n))
	if c.valid(bookDir, key) {
		now := time.Now()
		if err := os.Chtimes(filepath.Join(bookDir, keyFileName), now, now); err != nil {
			return nil, err
		}
		c.touchBook(bookID, now)
	} else {
		if err := resetBookDir(c.Dir, bookDir, key); err != nil {
			return nil, err
		}
		c.setBookSize(bookID, int64(len(key)), time.Now())
	}

	if !fileExists(pagePath) {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		if pdfPage, drawn := archive.RenderedPDFPage(pageEntry); drawn {
			if err := c.drawPage(ctx, bookID, bookDir, archivePath, n, pdfPage); err != nil {
				return nil, err
			}
		} else {
			pages, err := loadPages(ctx)
			if err != nil {
				return nil, err
			}
			if PagesHash(pages) != pagesDigest {
				return nil, ErrManifestChanged
			}
			if err := c.extractImages(ctx, bookID, bookDir, archivePath, pages); err != nil {
				return nil, err
			}
		}
	}

	f, err := os.Open(pagePath)
	if err != nil {
		return nil, fmt.Errorf("media: page %d not cached: %w", n, err)
	}
	return f, nil
}

// resetBookDir replaces bookDir with an empty directory that holds only the
// key file. In a book with drawn pages a valid key does not mean every page is
// present, so this runs only when the key differs.
func resetBookDir(cacheDir, bookDir, key string) error {
	if err := os.RemoveAll(bookDir); err != nil {
		return err
	}
	if err := os.MkdirAll(cacheDir, 0o755); err != nil {
		return err
	}
	if err := os.Mkdir(bookDir, 0o755); err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(bookDir, keyFileName), []byte(key), 0o644)
}

// drawPage renders page pdfPage of the PDF (the number in its entry name) and
// stores it as bookDir/<n>, n being the book's page number. It makes room
// first, and gives the render ExtractTimeout. The caller holds the book's lock.
func (c *PageCache) drawPage(ctx context.Context, bookID, bookDir string, archivePath archive.Path, n, pdfPage int) error {
	unreserve := c.reserveAndEvict(bookID, 4<<20)
	defer unreserve()

	ctx, cancel := context.WithTimeout(ctx, ExtractTimeout)
	defer cancel()
	data, err := archive.RenderPDFPage(ctx, archivePath, pdfPage)
	if err != nil {
		return err
	}
	if len(data) > MaxEntryBytes {
		return ErrTooLarge
	}
	// The pages already kept count too: a book read page by page must stay
	// within the same budget as one extracted whole.
	used, err := c.bookUsedSize(bookID, bookDir)
	if err != nil {
		return err
	}
	if used+int64(len(data)) > MaxExtractedBook {
		return ErrCacheTooBig
	}
	if err := writeFileAtomic(bookDir, strconv.Itoa(n), data); err != nil {
		return err
	}
	c.addBookSize(bookID, int64(len(data)), time.Now())
	unreserve()
	c.evictIfOver(bookID)
	return nil
}

// extractImages writes every image page of a PDF book that is not cached yet,
// from one walk of the archive. Drawn pages are left out of the walk's list,
// so the walk never reads, and so never draws, them. The caller holds the
// book's lock.
func (c *PageCache) extractImages(ctx context.Context, bookID, bookDir string, archivePath archive.Path, pages []Page) error {
	var missing []Page
	for _, p := range pages {
		if _, drawn := archive.RenderedPDFPage(p.Entry); drawn {
			continue
		}
		if !fileExists(filepath.Join(bookDir, strconv.Itoa(p.Number))) {
			missing = append(missing, p)
		}
	}
	if len(missing) == 0 {
		return nil
	}
	release, err := c.takeSlot(ctx)
	if err != nil {
		return err
	}
	defer release()

	info, err := archivePath.Stat()
	if err != nil {
		return err
	}
	unreserve := c.reserveAndEvict(bookID, info.Size())
	defer unreserve()

	used, err := c.bookUsedSize(bookID, bookDir)
	if err != nil {
		return err
	}
	_, added, err := writePages(ctx, bookDir, archivePath, missing, true, used)
	if err != nil {
		// Some pages may have been atomically renamed before failure; sync size
		// and trim after releasing the reservation so partial writes stay in budget.
		if sz, serr := dirSize(bookDir); serr == nil {
			c.setBookSize(bookID, sz, time.Now())
		}
		unreserve()
		c.evictIfOver(bookID)
		return err
	}
	c.addBookSize(bookID, added, time.Now())
	unreserve()
	c.evictIfOver(bookID)
	return nil
}

// writeFileAtomic writes data to dir/name through a temp file in dir, which is
// renamed into place once complete, so the file only exists when whole.
func writeFileAtomic(dir, name string, data []byte) error {
	f, err := os.CreateTemp(dir, name+tmpInfix+"*")
	if err != nil {
		return err
	}
	_, err = f.Write(data)
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err == nil {
		err = os.Rename(f.Name(), filepath.Join(dir, name))
	}
	if err != nil {
		_ = os.Remove(f.Name())
	}
	return err
}

func fileExists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}

// lockBook takes the per-book permit and returns the function that releases it.
// If ctx ends while waiting, the waiter drops its reference and returns ctx.Err().
func (c *PageCache) lockBook(ctx context.Context, id string) (func(), error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	bl := c.ref(id)
	select {
	case bl.ch <- struct{}{}:
		return c.unlocker(id, bl), nil
	case <-ctx.Done():
		c.unref(id, bl)
		return nil, ctx.Err()
	}
}

// tryLockBook takes the per-book permit without waiting. ok is false when
// another request holds it; in that case there is nothing to release.
func (c *PageCache) tryLockBook(id string) (unlock func(), ok bool) {
	bl := c.ref(id)
	select {
	case bl.ch <- struct{}{}:
		return c.unlocker(id, bl), true
	default:
		c.unref(id, bl)
		return nil, false
	}
}

// ref registers a holder or waiter for the book's lock entry.
func (c *PageCache) ref(id string) *bookLock {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.books == nil {
		c.books = make(map[string]*bookLock)
	}
	bl := c.books[id]
	if bl == nil {
		bl = &bookLock{ch: make(chan struct{}, 1)}
		c.books[id] = bl
	}
	bl.refs++
	return bl
}

// unref drops a holder or waiter and removes the entry when none are left.
func (c *PageCache) unref(id string, bl *bookLock) {
	c.mu.Lock()
	defer c.mu.Unlock()
	bl.refs--
	if bl.refs == 0 {
		delete(c.books, id)
	}
}

func (c *PageCache) unlocker(id string, bl *bookLock) func() {
	return func() {
		<-bl.ch
		c.unref(id, bl)
	}
}

// semaphore returns the channel that limits concurrent extractions.
func (c *PageCache) semaphore() chan struct{} {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.sem == nil {
		n := c.MaxExtractions
		if n <= 0 {
			n = defaultExtractions
		}
		c.sem = make(chan struct{}, n)
	}
	return c.sem
}

// takeSlot waits for an extraction slot and returns the func that gives it
// back. It gives up with ctx.Err() if ctx ends while waiting.
func (c *PageCache) takeSlot(ctx context.Context) (func(), error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	sem := c.semaphore()
	select {
	case sem <- struct{}{}:
	case <-ctx.Done():
		return nil, ctx.Err()
	}
	return func() { <-sem }, nil
}

// valid reports whether bookDir was extracted from the file version key.
func (c *PageCache) valid(bookDir, key string) bool {
	b, err := os.ReadFile(filepath.Join(bookDir, keyFileName))
	return err == nil && string(b) == key
}

// extract makes room for the book, then writes it. It waits for an extraction
// slot first, and gives up with ctx.Err() if ctx ends while waiting. The
// caller must hold the book's lock.
func (c *PageCache) extract(ctx context.Context, bookID, key string, archivePath archive.Path, pages []Page) error {
	release, err := c.takeSlot(ctx)
	if err != nil {
		return err
	}
	defer release()

	info, err := archivePath.Stat()
	if err != nil {
		return err
	}
	if err := os.MkdirAll(c.Dir, 0o755); err != nil {
		return err
	}
	// Reserve the archive size up front, so concurrent extractions do not
	// together overrun the budget. The archive size is only an estimate.
	unreserve := c.reserveAndEvict(bookID, info.Size())
	defer unreserve()

	writtenBytes, err := c.writeBook(ctx, bookID, key, archivePath, pages)
	if err != nil {
		return err
	}
	c.setBookSize(bookID, writtenBytes, time.Now())
	unreserve()
	c.evictIfOver(bookID) // the real size is known now; trim to the budget
	return nil
}

// writeBook writes every page into a temp dir, then swaps it in for Dir/<bookID>.
// It returns the total bytes written into the book directory (pages + key).
func (c *PageCache) writeBook(ctx context.Context, bookID, key string, archivePath archive.Path, pages []Page) (int64, error) {
	tmp, err := os.MkdirTemp(c.Dir, bookID+tmpInfix)
	if err != nil {
		return 0, err
	}
	done := false
	defer func() {
		if !done {
			_ = os.RemoveAll(tmp)
		}
	}()

	written, pageBytes, err := writePages(ctx, tmp, archivePath, pages, false, 0)
	if err != nil {
		return 0, err
	}
	for _, p := range pages {
		if _, ok := written[p.Entry]; !ok {
			return 0, fmt.Errorf("media: page %d (%q) not found in archive", p.Number, p.Entry)
		}
	}
	if err := os.WriteFile(filepath.Join(tmp, keyFileName), []byte(key), 0o644); err != nil {
		return 0, err
	}
	final := filepath.Join(c.Dir, bookID)
	if err := os.RemoveAll(final); err != nil {
		return 0, err
	}
	if err := os.Rename(tmp, final); err != nil {
		return 0, err
	}
	done = true
	return pageBytes + int64(len(key)), nil
}

// writePages walks the archive once and writes each page entry to dir/<n>.
// Only the entries of pages are read; any other entry is skipped unread.
// Duplicate entry names keep the first page number, and duplicate entries in
// the archive keep the first occurrence. With atomic, each page is written to
// a temp file that is renamed into place when complete. used is what the book
// already holds in dir; it counts toward MaxExtractedBook. It returns the
// entry names that were written, mapped to their page number, and the number
// of bytes written in this call. It stops with ctx.Err() once ctx ends.
func writePages(ctx context.Context, dir string, archivePath archive.Path, pages []Page, atomic bool, used int64) (map[string]int, int64, error) {
	want := make(map[string]int, len(pages))
	for _, p := range pages {
		if _, dup := want[p.Entry]; !dup {
			want[p.Entry] = p.Number
		}
	}
	written := make(map[string]int, len(want))

	ctx, cancel := context.WithTimeout(ctx, ExtractTimeout)
	defer cancel()
	// OpenPathContext, not OpenPath: parsing a PDF is the slow part and must
	// stop when the timeout or the request ends.
	a, _, err := archive.OpenPathContext(ctx, archivePath)
	if err != nil {
		return nil, 0, err
	}
	defer a.Close()

	total := used // bytes the book already has in dir
	var added int64
	err = archive.WalkLimited(a, archive.Limit{Ctx: ctx, MaxBytes: MaxDecompressed}, func(e archive.Entry, r io.Reader) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		num, ok := want[e.Name]
		if !ok {
			return nil
		}
		if _, dup := written[e.Name]; dup {
			return nil
		}
		// Read at most the remaining budget plus one byte, so an oversized
		// book is detected without writing much past the limit.
		n, err := copyPage(dir, num, r, MaxExtractedBook-total+1, atomic)
		total += n
		added += n
		written[e.Name] = num
		if err != nil {
			return err
		}
		if total > MaxExtractedBook {
			return ErrCacheTooBig
		}
		if len(written) == len(want) {
			return archive.SkipRest
		}
		return nil
	})
	if err != nil {
		return nil, added, err
	}
	return written, added, nil
}

// copyPage writes at most limit bytes of r to dir/<num> and returns how many
// were written. With atomic, the bytes go to a temp file that is renamed to
// dir/<num> when the copy and close both succeed.
func copyPage(dir string, num int, r io.Reader, limit int64, atomic bool) (int64, error) {
	name := strconv.Itoa(num)
	var (
		f   *os.File
		err error
	)
	if atomic {
		f, err = os.CreateTemp(dir, name+tmpInfix+"*")
	} else {
		f, err = os.OpenFile(filepath.Join(dir, name), os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
	}
	if err != nil {
		return 0, err
	}
	n, err := io.Copy(f, io.LimitReader(r, limit))
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err == nil && n >= limit {
		// The limit is the remaining budget plus one byte, so reaching it
		// means the book is over budget: never publish the cut-off page.
		err = ErrCacheTooBig
	}
	if atomic {
		if err == nil {
			err = os.Rename(f.Name(), filepath.Join(dir, name))
		}
		if err != nil {
			_ = os.Remove(f.Name())
		}
	}
	return n, err
}

// ensureAcct initializes the in-memory accounting map from disk on first use,
// and reconciles periodically to sweep stale temp dirs and pick up external
// cache changes. Scans are serialized by reconcileMu and merge each book only
// while holding its per-book permit so concurrent fills are never clobbered.
func (c *PageCache) ensureAcct() {
	now := time.Now()
	c.acctMu.Lock()
	needScan := !c.acctReady || now.Sub(c.lastReconcile) >= reconcileInterval
	c.acctMu.Unlock()
	if !needScan {
		return
	}

	c.reconcileMu.Lock()
	defer c.reconcileMu.Unlock()

	now = time.Now()
	c.acctMu.Lock()
	if c.acctReady && now.Sub(c.lastReconcile) < reconcileInterval {
		c.acctMu.Unlock()
		return
	}
	if c.acct == nil {
		c.acct = make(map[string]bookAcct)
	}
	c.acctMu.Unlock()

	entries, err := os.ReadDir(c.Dir)
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			c.acctMu.Lock()
			c.acctReady = true
			c.lastReconcile = now
			c.acctMu.Unlock()
		}
		return
	}

	seen := make(map[string]struct{}, len(entries))
	for _, de := range entries {
		if !de.IsDir() {
			continue
		}
		name := de.Name()
		dir := filepath.Join(c.Dir, name)
		if strings.Contains(name, tmpInfix) {
			if info, err := os.Stat(dir); err == nil && now.Sub(info.ModTime()) >= staleTmp {
				_ = os.RemoveAll(dir)
			}
			continue
		}
		seen[name] = struct{}{}
		// Only measure books that are currently idle; active holders update
		// their own accounting upon completion.
		unlock, ok := c.tryLockBook(name)
		if !ok {
			continue
		}
		size, serr := dirSize(dir)
		var used, dirMod time.Time
		if serr == nil {
			if info, err := os.Stat(filepath.Join(dir, keyFileName)); err == nil {
				used = info.ModTime()
			}
			if info, err := os.Stat(dir); err == nil {
				dirMod = info.ModTime()
			}
			c.acctMu.Lock()
			if prev, exists := c.acct[name]; exists {
				c.acctTotal -= prev.size
			}
			c.acct[name] = bookAcct{size: size, used: used, dirMod: dirMod}
			c.acctTotal += size
			c.acctMu.Unlock()
		}
		unlock()
	}

	// Remove tracked entries that disappeared externally, under per-book permits.
	c.acctMu.Lock()
	var missing []string
	for name := range c.acct {
		if _, ok := seen[name]; !ok {
			missing = append(missing, name)
		}
	}
	c.acctMu.Unlock()
	for _, name := range missing {
		unlock, ok := c.tryLockBook(name)
		if !ok {
			continue
		}
		if _, err := os.Stat(filepath.Join(c.Dir, name)); errors.Is(err, fs.ErrNotExist) {
			c.acctMu.Lock()
			if cur, exists := c.acct[name]; exists {
				c.acctTotal -= cur.size
				delete(c.acct, name)
			}
			c.acctMu.Unlock()
		}
		unlock()
	}

	c.acctMu.Lock()
	c.acctReady = true
	c.lastReconcile = time.Now()
	c.acctMu.Unlock()
}

func (c *PageCache) touchBook(bookID string, now time.Time) {
	c.acctMu.Lock()
	defer c.acctMu.Unlock()
	if !c.acctReady {
		return
	}
	if b, ok := c.acct[bookID]; ok {
		b.used = now
		c.acct[bookID] = b
	}
}

func (c *PageCache) setBookSize(bookID string, size int64, now time.Time) {
	var dirMod time.Time
	if info, err := os.Stat(filepath.Join(c.Dir, bookID)); err == nil {
		dirMod = info.ModTime()
	}
	c.acctMu.Lock()
	defer c.acctMu.Unlock()
	if !c.acctReady {
		return
	}
	if prev, ok := c.acct[bookID]; ok {
		c.acctTotal -= prev.size
	}
	c.acct[bookID] = bookAcct{size: size, used: now, dirMod: dirMod}
	c.acctTotal += size
}

func (c *PageCache) addBookSize(bookID string, delta int64, now time.Time) {
	var dirMod time.Time
	if info, err := os.Stat(filepath.Join(c.Dir, bookID)); err == nil {
		dirMod = info.ModTime()
	}
	c.acctMu.Lock()
	defer c.acctMu.Unlock()
	if !c.acctReady {
		return
	}
	b := c.acct[bookID]
	b.size += delta
	b.used = now
	b.dirMod = dirMod
	c.acct[bookID] = b
	c.acctTotal += delta
}

func (c *PageCache) bookUsedSize(bookID, bookDir string) (int64, error) {
	var curMod time.Time
	if info, err := os.Stat(bookDir); err == nil {
		curMod = info.ModTime()
	}
	c.acctMu.Lock()
	if c.acctReady {
		if b, ok := c.acct[bookID]; ok && !curMod.IsZero() && curMod.Equal(b.dirMod) {
			c.acctMu.Unlock()
			return b.size, nil
		}
	}
	c.acctMu.Unlock()
	sz, err := dirSize(bookDir)
	if err != nil {
		return 0, err
	}
	c.setBookSize(bookID, sz, time.Now())
	return sz, nil
}

// reserveAndEvict reserves bytes for an in-flight fill and evicts oldest books
// if the tracked total plus reservations exceeds MaxBytes. Callers must call
// the returned release func (safe to call more than once).
func (c *PageCache) reserveAndEvict(keep string, reserve int64) func() {
	c.ensureAcct()
	if reserve < 0 {
		reserve = 0
	}
	c.acctMu.Lock()
	c.reserved += reserve
	c.acctMu.Unlock()

	var once sync.Once
	release := func() {
		once.Do(func() {
			c.acctMu.Lock()
			c.reserved -= reserve
			c.acctMu.Unlock()
		})
	}
	c.evictIfOver(keep)
	return release
}

// evictIfOver removes the least recently used book dirs while the tracked
// cache size plus active reservations exceeds MaxBytes. Under budget it is
// an O(1) lock check with zero disk I/O and no sorting.
func (c *PageCache) evictIfOver(keep string) {
	c.ensureAcct()

	type candidate struct {
		name string
		size int64
		used time.Time
	}

	c.acctMu.Lock()
	if c.acctTotal+c.reserved <= c.MaxBytes {
		c.acctMu.Unlock()
		return
	}
	books := make([]candidate, 0, len(c.acct))
	for name, b := range c.acct {
		if name == keep {
			continue
		}
		books = append(books, candidate{name: name, size: b.size, used: b.used})
	}
	c.acctMu.Unlock()

	sort.Slice(books, func(i, j int) bool { return books[i].used.Before(books[j].used) })

	for _, b := range books {
		c.acctMu.Lock()
		over := c.acctTotal+c.reserved > c.MaxBytes
		c.acctMu.Unlock()
		if !over {
			break
		}
		unlock, ok := c.tryLockBook(b.name)
		if !ok {
			continue // in use by another request; try the next oldest
		}
		// Re-check budget and candidate freshness while holding the permit so
		// we never evict a freshly touched/refilled book or drop its accounting.
		c.acctMu.Lock()
		cur, exists := c.acct[b.name]
		stillVictim := exists && c.acctTotal+c.reserved > c.MaxBytes && cur.used.Equal(b.used)
		c.acctMu.Unlock()
		if !stillVictim {
			unlock()
			continue
		}
		// Drop the key first, so a removal that fails part-way cannot leave
		// a dir that still looks valid.
		_ = os.Remove(filepath.Join(c.Dir, b.name, keyFileName))
		err := os.RemoveAll(filepath.Join(c.Dir, b.name))
		if err == nil {
			c.acctMu.Lock()
			if cur, exists := c.acct[b.name]; exists {
				c.acctTotal -= cur.size
				delete(c.acct, b.name)
			}
			c.acctMu.Unlock()
		}
		unlock()
	}
}

func dirSize(dir string) (int64, error) {
	var size int64
	err := filepath.WalkDir(dir, func(_ string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.Type().IsRegular() {
			info, err := d.Info()
			if err != nil {
				return err
			}
			size += info.Size()
		}
		return nil
	})
	if errors.Is(err, fs.ErrNotExist) {
		return 0, nil
	}
	return size, err
}
