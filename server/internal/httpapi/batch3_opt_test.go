package httpapi

import (
	"context"
	"image/color"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestServePageConditional304AndMissingFile(t *testing.T) {
	e := newEnv(t)
	root := t.TempDir()
	seriesDir := filepath.Join(root, "SeriesA")
	if err := os.MkdirAll(seriesDir, 0o755); err != nil {
		t.Fatal(err)
	}
	cbzPath := filepath.Join(seriesDir, "vol1.cbz")
	writeCBZ(t, cbzPath, map[string][]byte{"01.png": pngBytes(t, 16, 16, color.Black)})

	rec := e.admin.do(http.MethodPost, "/api/v1/libraries", map[string]any{"name": "Lib", "root": root, "kind": "manga"})
	if rec.Code != http.StatusCreated {
		t.Fatalf("create library: %d %s", rec.Code, rec.Body)
	}
	e.waitTasks()

	var bookID string
	if err := e.db.QueryRowContext(context.Background(), `SELECT id FROM books LIMIT 1`).Scan(&bookID); err != nil {
		t.Fatal(err)
	}

	// Verify migration 0015 columns were populated atomically by analysis.
	var digest string
	var randomAccess int
	if err := e.db.QueryRowContext(context.Background(), `SELECT pages_digest, random_access FROM books WHERE id = ?`, bookID).Scan(&digest, &randomAccess); err != nil {
		t.Fatal(err)
	}
	if digest == "" || randomAccess != 1 {
		t.Fatalf("expected populated pages_digest and random_access=1 for plain CBZ, got digest=%q random=%d", digest, randomAccess)
	}

	// First GET returns 200 and ETag.
	r1 := e.admin.do(http.MethodGet, "/api/v1/books/"+bookID+"/pages/1", nil)
	if r1.Code != http.StatusOK {
		t.Fatalf("first page GET: %d %s", r1.Code, r1.Body)
	}
	etag := r1.Header().Get("ETag")
	if etag == "" {
		t.Fatal("missing ETag")
	}

	// Conditional GET with matching ETag returns 304 without body.
	req := httptest.NewRequest(http.MethodGet, "/api/v1/books/"+bookID+"/pages/1", nil)
	req.AddCookie(&http.Cookie{Name: cookieName, Value: e.admin.cookie})
	req.Header.Set("If-None-Match", etag)
	r2 := httptest.NewRecorder()
	e.h.ServeHTTP(r2, req)
	if r2.Code != http.StatusNotModified {
		t.Fatalf("conditional GET -> %d, want 304", r2.Code)
	}
	if r2.Header().Get("ETag") != etag || r2.Header().Get("Cache-Control") != "private, no-cache" {
		t.Fatalf("unexpected 304 headers: ETag=%q CC=%q", r2.Header().Get("ETag"), r2.Header().Get("Cache-Control"))
	}

	// Conditional GET for a missing page returns 404.
	req404 := httptest.NewRequest(http.MethodGet, "/api/v1/books/"+bookID+"/pages/999", nil)
	req404.AddCookie(&http.Cookie{Name: cookieName, Value: e.admin.cookie})
	req404.Header.Set("If-None-Match", etag)
	r404 := httptest.NewRecorder()
	e.h.ServeHTTP(r404, req404)
	if r404.Code != http.StatusNotFound {
		t.Fatalf("missing page conditional GET -> %d, want 404", r404.Code)
	}

	// Changing pages_digest with unchanged size/mtime must invalidate the old ETag.
	if _, err := e.db.ExecContext(context.Background(), `UPDATE books SET pages_digest = 'remapped00000000' WHERE id = ?`, bookID); err != nil {
		t.Fatal(err)
	}
	reqRemap := httptest.NewRequest(http.MethodGet, "/api/v1/books/"+bookID+"/pages/1", nil)
	reqRemap.AddCookie(&http.Cookie{Name: cookieName, Value: e.admin.cookie})
	reqRemap.Header.Set("If-None-Match", etag)
	rRemap := httptest.NewRecorder()
	e.h.ServeHTTP(rRemap, reqRemap)
	if rRemap.Code != http.StatusOK {
		t.Fatalf("remapped digest with old ETag -> %d, want 200", rRemap.Code)
	}
	if rRemap.Header().Get("ETag") == etag {
		t.Fatalf("remapped digest kept old ETag %q", etag)
	}

	// Removing the backing file on disk must NOT return 304.
	if err := os.Remove(cbzPath); err != nil {
		t.Fatal(err)
	}
	reqGone := httptest.NewRequest(http.MethodGet, "/api/v1/books/"+bookID+"/pages/1", nil)
	reqGone.AddCookie(&http.Cookie{Name: cookieName, Value: e.admin.cookie})
	reqGone.Header.Set("If-None-Match", etag)
	rGone := httptest.NewRecorder()
	e.h.ServeHTTP(rGone, reqGone)
	if rGone.Code == http.StatusNotModified {
		t.Fatalf("deleted archive returned 304, want error")
	}
}

func TestOPDSLightweightListHeadersVisibility(t *testing.T) {
	f := newKomgaFix(t)
	// Enable OPDS on the same fixture (which already has komgaAdmin and restricted komgaReader).
	rec := f.e.admin.do(http.MethodPatch, "/api/v1/settings", map[string]any{"opdsEnabled": true})
	if rec.Code != http.StatusOK {
		t.Fatalf("enable opds: %d %s", rec.Code, rec.Body)
	}
	h := opdsHandler(f.e)
	ctx := context.Background()

	// Create an empty collection (visible to admin, hidden from restricted user).
	if _, err := f.e.db.ExecContext(ctx, `INSERT INTO collections (id, name, ordered, created_at) VALUES ('col-empty', 'EmptyCol', 0, 1)`); err != nil {
		t.Fatal(err)
	}
	// Create an empty read list (visible to admin, hidden from restricted user).
	if _, err := f.e.db.ExecContext(ctx, `INSERT INTO read_lists (id, name, summary, created_at) VALUES ('rl-empty', 'EmptyRL', '', 1)`); err != nil {
		t.Fatal(err)
	}

	// Admin sees empty collection and empty read list in navigation feeds.
	if r := opdsGet(h, "/opds/v1.2/collections", komgaAdmin.mail, komgaAdmin.pass); r.Code != http.StatusOK || !strings.Contains(r.Body.String(), "EmptyCol") {
		t.Fatalf("admin should see EmptyCol: %d %s", r.Code, r.Body.String())
	}
	if r := opdsGet(h, "/opds/v1.2/readlists", komgaAdmin.mail, komgaAdmin.pass); r.Code != http.StatusOK || !strings.Contains(r.Body.String(), "EmptyRL") {
		t.Fatalf("admin should see EmptyRL: %d %s", r.Code, r.Body.String())
	}

	// Non-admin must NOT see empty collection or empty read list in feeds or detail endpoints.
	if r := opdsGet(h, "/opds/v1.2/collections", komgaReader.mail, komgaReader.pass); r.Code != http.StatusOK || strings.Contains(r.Body.String(), "EmptyCol") {
		t.Fatalf("reader should not see EmptyCol: %d %s", r.Code, r.Body.String())
	}
	if r := opdsGet(h, "/opds/v1.2/collections/col-empty", komgaReader.mail, komgaReader.pass); r.Code != http.StatusNotFound {
		t.Fatalf("reader detail for EmptyCol -> %d, want 404", r.Code)
	}
	if r := opdsGet(h, "/opds/v1.2/readlists", komgaReader.mail, komgaReader.pass); r.Code != http.StatusOK || strings.Contains(r.Body.String(), "EmptyRL") {
		t.Fatalf("reader should not see EmptyRL: %d %s", r.Code, r.Body.String())
	}
	if r := opdsGet(h, "/opds/v1.2/readlists/rl-empty", komgaReader.mail, komgaReader.pass); r.Code != http.StatusNotFound {
		t.Fatalf("reader detail for EmptyRL -> %d, want 404", r.Code)
	}
}
