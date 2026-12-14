package library

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/tabunugoku/mars/server/internal/events"
	"github.com/tabunugoku/mars/server/internal/media"
	"github.com/tabunugoku/mars/server/internal/scan"
)

// SeriesCoverSQL is the SQL expression for the file name of a series' cover
// (empty when it has none), over the alias s: the uploaded or local file when
// there is one, else the thumbnail of the cover book when that book is live
// and has one, else the first live book that has one. Every reader of a
// series cover uses it, so the URL version and the bytes always agree.
const SeriesCoverSQL = `CASE WHEN s.thumbnail != '' THEN s.thumbnail ELSE COALESCE(
	(SELECT cb.thumbnail FROM books cb WHERE cb.id = s.cover_book_id AND cb.deleted_at IS NULL AND cb.thumbnail != ''),
	(SELECT fb.thumbnail FROM books fb WHERE fb.series_id = s.id AND fb.deleted_at IS NULL AND fb.thumbnail != ''
	 ORDER BY fb.number_sort, fb.path LIMIT 1), '') END`

// ThumbVersion is the token a thumbnail URL carries (?v=) for a file name.
// Every stored thumbnail has a fresh name, so the token changes with the image.
func ThumbVersion(name string) string { return fmt.Sprintf("%x", hash(name)) }

// ErrImage means uploaded or local bytes are not an image a thumbnail can be
// made from. Other errors are server errors.
var ErrImage = errors.New("library: image")

// newThumbName is a file name under ThumbDir that no earlier thumbnail had,
// with the extension ext (".jpg", ".webp" or ".avif").
func newThumbName(prefix string, ext string) string {
	var b [8]byte
	if _, err := rand.Read(b[:]); err != nil {
		// Never expected; the clock still makes the name fresh.
		return fmt.Sprintf("%s-%x%s", prefix, time.Now().UnixNano(), ext)
	}
	return prefix + "-" + hex.EncodeToString(b[:]) + ext
}

// JPEGCopyDir is the folder under a thumbnail folder that keeps JPEG copies
// of WebP and AVIF thumbnails, for clients that only read JPEG (OPDS, the
// Komga API). A copy is named after its thumbnail, so RemoveThumb removes both.
const JPEGCopyDir = "jpeg"

// RemoveThumb deletes a thumbnail file that no row refers to any more, and
// its JPEG copy if one was made, so the two always go together. An error is
// ignored: a file left behind is harmless.
func (s *Service) RemoveThumb(name string) {
	if name == "" {
		return
	}
	base := filepath.Base(name)
	_ = os.Remove(filepath.Join(s.ThumbDir, base))
	if ext := filepath.Ext(base); ext != ".jpg" && ext != ".jpeg" {
		_ = os.Remove(filepath.Join(s.ThumbDir, JPEGCopyDir, strings.TrimSuffix(base, ext)+".jpg"))
	}
}

// thumbStored checks the UPDATE that points a row at the new thumbnail file
// name. When the statement failed, or matched no live row (a scan trashed
// the row after the thumbnail was written), the new file is removed and the
// error (or ErrNotFound) is returned; the caller then keeps the old file.
func (s *Service) thumbStored(res sql.Result, err error, name string) error {
	if err == nil {
		var n int64
		if n, err = res.RowsAffected(); err == nil && n == 0 {
			err = ErrNotFound
		}
	}
	if err != nil {
		s.RemoveThumb(name)
	}
	return err
}

// seriesArt is what the cover logic needs of a live series.
type seriesArt struct {
	id, libraryID, dir, oneshot, thumb, source, sig string
}

func seriesCoverKey(id string) string { return "series:" + id }

func (s *Service) loadSeriesArt(ctx context.Context, id string) (seriesArt, error) {
	var a seriesArt
	err := s.DB.QueryRowContext(ctx, `SELECT id, library_id, dir, oneshot_file, thumbnail, thumbnail_source, artwork_sig
		FROM series WHERE id = ? AND deleted_at IS NULL`, id).
		Scan(&a.id, &a.libraryID, &a.dir, &a.oneshot, &a.thumb, &a.source, &a.sig)
	if errors.Is(err, sql.ErrNoRows) {
		return a, ErrNotFound
	}
	return a, err
}

// SetSeriesUpload makes img (JPEG, PNG or WebP bytes) the series cover. It
// replaces an earlier upload or local artwork file.
func (s *Service) SetSeriesUpload(ctx context.Context, seriesID string, img []byte) error {
	mu := s.coverLock(seriesCoverKey(seriesID))
	if err := mu.Lock(ctx); err != nil {
		return err
	}
	defer mu.Unlock()
	sr, err := s.loadSeriesArt(ctx, seriesID)
	if err != nil {
		return err
	}
	w, h := s.thumbBounds(ctx)
	f := s.thumbFormat(ctx)
	jpg, err := media.Thumbnail(img, w, h, f)
	if err != nil {
		return fmt.Errorf("%w: %v", ErrImage, err)
	}
	name, err := s.writeThumb("series-"+seriesID, jpg, f)
	if err != nil {
		return err
	}
	res, err := s.DB.ExecContext(ctx, `UPDATE series SET thumbnail = ?, thumbnail_source = 'upload', artwork_sig = '', updated_at = ?
		WHERE id = ? AND deleted_at IS NULL`, name, time.Now().UTC().Format(time.RFC3339Nano), seriesID)
	if err := s.thumbStored(res, err, name); err != nil {
		return err
	}
	s.RemoveThumb(sr.thumb)
	s.seriesChanged(sr.libraryID)
	return nil
}

// seriesChanged announces that a series' cover changed. There is no series
// event: a "library" event makes open screens of the library refetch, which
// includes the series covers (see queueScan).
func (s *Service) seriesChanged(libraryID string) {
	s.Events.Publish(events.Event{Type: "library", LibraryID: libraryID, Data: events.Library{LibraryID: libraryID}})
}

// DropSeriesUpload removes an uploaded series cover. Local artwork is picked
// up again at once when the library still has it; otherwise the cover book's
// thumbnail shows. A series whose cover is not an upload is left as it is.
func (s *Service) DropSeriesUpload(ctx context.Context, seriesID string) error {
	mu := s.coverLock(seriesCoverKey(seriesID))
	if err := mu.Lock(ctx); err != nil {
		return err
	}
	defer mu.Unlock()
	sr, err := s.loadSeriesArt(ctx, seriesID)
	if err != nil {
		return err
	}
	if sr.source != "upload" {
		return nil
	}
	if _, err := s.DB.ExecContext(ctx, `UPDATE series SET thumbnail = '', thumbnail_source = '', artwork_sig = '', updated_at = ?
		WHERE id = ?`, time.Now().UTC().Format(time.RFC3339Nano), seriesID); err != nil {
		return err
	}
	s.RemoveThumb(sr.thumb)
	sr.thumb, sr.source, sr.sig = "", "", ""
	s.seriesChanged(sr.libraryID)
	l, err := s.load(ctx, sr.libraryID)
	if err != nil {
		return err
	}
	changed, err := s.syncSeriesArt(ctx, l, sr)
	if changed {
		s.seriesChanged(sr.libraryID) // local artwork came back
	}
	return err
}

// SetBookUpload makes img the book's thumbnail, until it is regenerated or its
// cover page is chosen again.
func (s *Service) SetBookUpload(ctx context.Context, bookID string, img []byte) error {
	mu := s.coverLock(bookID)
	if err := mu.Lock(ctx); err != nil {
		return err
	}
	defer mu.Unlock()
	var libID, seriesID, status, old string
	err := s.DB.QueryRowContext(ctx, `SELECT library_id, series_id, media_status, thumbnail FROM books
		WHERE id = ? AND deleted_at IS NULL`, bookID).Scan(&libID, &seriesID, &status, &old)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	w, h := s.thumbBounds(ctx)
	f := s.thumbFormat(ctx)
	jpg, err := media.Thumbnail(img, w, h, f)
	if err != nil {
		return fmt.Errorf("%w: %v", ErrImage, err)
	}
	name, err := s.writeThumb(bookID, jpg, f)
	if err != nil {
		return err
	}
	res, err := s.DB.ExecContext(ctx, `UPDATE books SET thumbnail = ?, thumbnail_uploaded = 1, updated_at = ?
		WHERE id = ? AND deleted_at IS NULL`, name, time.Now().UTC().Format(time.RFC3339Nano), bookID)
	if err := s.thumbStored(res, err, name); err != nil {
		return err
	}
	s.RemoveThumb(old)
	s.bookChanged(libID, seriesID, bookID, status)
	return nil
}

// syncArtwork looks at the live series of the library for local artwork: all
// of them, or for a scoped scan (scope not nil) only those inside the scope. It
// reports whether any series thumbnail changed.
func (s *Service) syncArtwork(ctx context.Context, l lib, scope []string) (bool, error) {
	rows, err := s.DB.QueryContext(ctx, `SELECT id, dir, oneshot_file FROM series WHERE library_id = ? AND deleted_at IS NULL`, l.id)
	if err != nil {
		return false, err
	}
	var ids []string
	for rows.Next() {
		var id, dir, oneshot string
		if err := rows.Scan(&id, &dir, &oneshot); err != nil {
			rows.Close()
			return false, err
		}
		if scan.InScope(scan.SeriesPath(dir, oneshot), scope) {
			ids = append(ids, id)
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return false, err
	}
	changed := false
	for _, id := range ids {
		c, err := s.syncSeriesArtwork(ctx, l, id)
		if err != nil {
			return changed, err
		}
		changed = changed || c
	}
	return changed, nil
}

// syncSeriesArtwork syncs one series' local artwork and reports whether its
// thumbnail changed.
func (s *Service) syncSeriesArtwork(ctx context.Context, l lib, id string) (bool, error) {
	mu := s.coverLock(seriesCoverKey(id))
	if err := mu.Lock(ctx); err != nil {
		return false, err
	}
	defer mu.Unlock()
	sr, err := s.loadSeriesArt(ctx, id)
	if errors.Is(err, ErrNotFound) {
		return false, nil // trashed meanwhile
	}
	if err != nil {
		return false, err
	}
	return s.syncSeriesArt(ctx, l, sr)
}

// syncSeriesArt makes the series' local artwork match its folder. The caller
// holds the series' cover lock. An upload is never touched. It reports
// whether the series' thumbnail changed.
func (s *Service) syncSeriesArt(ctx context.Context, l lib, sr seriesArt) (bool, error) {
	if sr.source == "upload" {
		return false, nil
	}
	if l.importArtwork && sr.dir != "" && sr.oneshot == "" {
		name, info := findArtwork(l.root, sr.dir)
		if name != "" {
			sig := fmt.Sprintf("%d-%d", info.Size(), info.ModTime().UnixNano())
			if sr.source == "local" && sr.sig == sig && sr.thumb != "" {
				return false, nil
			}
			img, err := readArtwork(l.root, filepath.Join(sr.dir, name))
			var jpg []byte
			var f media.Format
			if err == nil {
				w, h := s.thumbBounds(ctx)
				f = s.thumbFormat(ctx)
				jpg, err = media.Thumbnail(img, w, h, f)
			}
			if err == nil {
				thumb, err := s.writeThumb("series-"+sr.id, jpg, f)
				if err != nil {
					return false, err
				}
				res, err := s.DB.ExecContext(ctx, `UPDATE series SET thumbnail = ?, thumbnail_source = 'local', artwork_sig = ?, updated_at = ?
					WHERE id = ? AND deleted_at IS NULL`, thumb, sig, time.Now().UTC().Format(time.RFC3339Nano), sr.id)
				if err := s.thumbStored(res, err, thumb); errors.Is(err, ErrNotFound) {
					return false, nil // trashed meanwhile; the old file stays
				} else if err != nil {
					return false, err
				}
				s.RemoveThumb(sr.thumb)
				return true, nil
			}
			slog.Warn("local artwork", "series", sr.id, "file", name, "err", err)
		}
	}
	if sr.source != "local" {
		return false, nil
	}
	if _, err := s.DB.ExecContext(ctx, `UPDATE series SET thumbnail = '', thumbnail_source = '', artwork_sig = '', updated_at = ?
		WHERE id = ?`, time.Now().UTC().Format(time.RFC3339Nano), sr.id); err != nil {
		return false, err
	}
	s.RemoveThumb(sr.thumb)
	return true, nil
}

// artworkStems and artworkExts give the order in which a series folder's
// cover files are tried.
var (
	artworkStems = []string{"cover", "folder", "poster"}
	artworkExts  = []string{".jpg", ".jpeg", ".png", ".webp"}
)

// findArtwork returns the first cover file in the folder dir (relative to the
// library root; subfolders are not searched), with its info, or "" when there
// is none. Names compare case-insensitively. A folder that cannot be read has
// none.
func findArtwork(root, dir string) (string, fs.FileInfo) {
	r, err := os.OpenRoot(root)
	if err != nil {
		return "", nil
	}
	defer r.Close()
	d, err := r.Open(filepath.FromSlash(dir))
	if err != nil {
		return "", nil
	}
	defer d.Close()
	ents, err := d.ReadDir(-1)
	if err != nil {
		return "", nil
	}
	byName := map[string]fs.DirEntry{}
	for _, e := range ents {
		if e.Type().IsRegular() {
			byName[strings.ToLower(e.Name())] = e
		}
	}
	for _, stem := range artworkStems {
		for _, ext := range artworkExts {
			e, ok := byName[stem+ext]
			if !ok {
				continue
			}
			if info, err := e.Info(); err == nil {
				return e.Name(), info
			}
		}
	}
	return "", nil
}

// readArtwork reads a cover file inside the library root, at most one entry's
// worth of bytes.
func readArtwork(root, rel string) ([]byte, error) {
	r, err := os.OpenRoot(root)
	if err != nil {
		return nil, err
	}
	defer r.Close()
	f, err := r.Open(rel)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		return nil, err
	}
	if !st.Mode().IsRegular() {
		return nil, ErrNotFound
	}
	if st.Size() > media.MaxEntryBytes {
		return nil, media.ErrTooLarge
	}
	return io.ReadAll(io.LimitReader(f, media.MaxEntryBytes+1))
}
