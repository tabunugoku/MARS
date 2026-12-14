package media

import (
	"bytes"
	"context"
	"errors"
	"io"
	"sync"
	"testing"
	"time"

	"github.com/tabunugoku/mars/server/internal/archive"
)

func TestPageCacheCancelledWaitersReturnPromptly(t *testing.T) {
	c := &PageCache{Dir: t.TempDir(), MaxBytes: 1 << 30}

	// Hold the per-book permit so waiters queue on lockBook.
	unlock, err := c.lockBook(context.Background(), "busybook")
	if err != nil {
		t.Fatal(err)
	}

	const waiters = 50
	ctx, cancel := context.WithCancel(context.Background())
	errs := make(chan error, waiters)
	var wg sync.WaitGroup
	for i := 0; i < waiters; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			u, err := c.lockBook(ctx, "busybook")
			if err == nil {
				u()
			}
			errs <- err
		}()
	}

	// Cancel all 50 waiters while the holder still holds the permit.
	cancel()

	done := make(chan struct{})
	go func() {
		wg.Wait()
		close(done)
	}()

	select {
	case <-done:
	case <-time.After(3 * time.Second):
		unlock()
		t.Fatal("cancelled waiters blocked behind holder")
	}
	close(errs)
	for err := range errs {
		if !errors.Is(err, context.Canceled) {
			t.Fatalf("waiter err = %v, want context.Canceled", err)
		}
	}

	unlock()
	c.mu.Lock()
	remaining := len(c.books)
	c.mu.Unlock()
	if remaining != 0 {
		t.Fatalf("residual book lock entries = %d, want 0", remaining)
	}
}

func TestPageCacheOpenWithLoaderSkipsLoaderOnWarmHit(t *testing.T) {
	ctx := context.Background()
	path, pages, want := bookFixture(t)
	c := &PageCache{Dir: t.TempDir(), MaxBytes: 1 << 30}
	digest := PagesHash(pages)

	loads := 0
	loader := func(context.Context) ([]Page, error) {
		loads++
		return pages, nil
	}

	// Cold miss loads the page list once and extracts the book.
	f, err := c.OpenWithLoader(ctx, "warm1", "v1", digest, false, archive.PathOf(path), 1, pages[0].Entry, loader)
	if err != nil {
		t.Fatal(err)
	}
	got, err := io.ReadAll(f)
	f.Close()
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(got, want[1]) {
		t.Fatal("page 1 bytes differ")
	}
	if loads != 1 {
		t.Fatalf("cold loads = %d, want 1", loads)
	}

	// Warm hits must NOT invoke loadPages.
	failLoader := func(context.Context) ([]Page, error) {
		return nil, errors.New("loader called on warm cache hit")
	}
	for n := 1; n <= len(pages); n++ {
		f, err := c.OpenWithLoader(ctx, "warm1", "v1", digest, false, archive.PathOf(path), n, pages[n-1].Entry, failLoader)
		if err != nil {
			t.Fatalf("warm OpenWithLoader(%d): %v", n, err)
		}
		b, err := io.ReadAll(f)
		f.Close()
		if err != nil {
			t.Fatal(err)
		}
		if !bytes.Equal(b, want[n]) {
			t.Fatalf("warm page %d bytes differ", n)
		}
	}
}

func TestPageCacheAccountingTracksSizeAndReleasesReserve(t *testing.T) {
	ctx := context.Background()
	path, pages, _ := bookFixture(t)
	c := &PageCache{Dir: t.TempDir(), MaxBytes: 1 << 30}

	if _, err := readPage(ctx, c, "acct1", "v1", path, pages, 1); err != nil {
		t.Fatal(err)
	}
	c.acctMu.Lock()
	total := c.acctTotal
	res := c.reserved
	entry, ok := c.acct["acct1"]
	c.acctMu.Unlock()

	if !ok || entry.size <= 0 || total != entry.size {
		t.Fatalf("unexpected accounting state: ok=%v entry=%+v total=%d", ok, entry, total)
	}
	if res != 0 {
		t.Fatalf("reserved after completed extract = %d, want 0", res)
	}
}

func TestPageCacheOpenWithLoaderRejectsChangedManifest(t *testing.T) {
	ctx := context.Background()
	path, pages, _ := bookFixture(t)
	c := &PageCache{Dir: t.TempDir(), MaxBytes: 1 << 30}

	_, err := c.OpenWithLoader(ctx, "stale1", "v1", "deadbeef00000000", false, archive.PathOf(path), 1, pages[0].Entry, func(context.Context) ([]Page, error) {
		return pages, nil
	})
	if !errors.Is(err, ErrManifestChanged) {
		t.Fatalf("err = %v, want ErrManifestChanged", err)
	}
}
