package scan

import (
	"context"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"github.com/tabunugoku/mars/server/internal/db"
)

func TestNormalizeOneshotDirs(t *testing.T) {
	got, bad := NormalizeOneshotDirs([]string{" _oneshots/ ", `短編\サブ/`, "_oneshots", ""})
	if bad != "" {
		t.Fatalf("unexpected invalid entry: %q", bad)
	}
	want := []string{"_oneshots", "短編/サブ"}
	if !slices.Equal(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}

	for _, invalid := range []string{"/abs", `\abs`, ".", "..", "../escape", "a/../b", "a/../../escape", `C:\comics`, "D:/manga"} {
		if _, bad := NormalizeOneshotDirs([]string{invalid}); bad == "" {
			t.Errorf("expected %q to be rejected", invalid)
		}
	}
}

func TestOneshotOptionsAndSeriesMigration(t *testing.T) {
	ctx := context.Background()
	root := t.TempDir()
	write(t, root, "vol1.cbz", "r1")
	write(t, root, "vol2.cbz", "r2")
	write(t, root, "_oneshots/short1.cbz", "s1")
	write(t, root, "_oneshots/authorA/short2.cbz", "s2")
	write(t, root, "SeriesA/ch1.cbz", "a1")

	d, err := db.Open(ctx, filepath.Join(t.TempDir(), "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	if _, err := d.Exec(`INSERT INTO libraries (id, name, root, kind, created_at) VALUES ('L', 'MyManga', ?, 'manga', '')`, root); err != nil {
		t.Fatal(err)
	}

	// Default: RootOneshots=false groups vol1.cbz + vol2.cbz into one series
	// named "MyManga", while OneshotDirs=["_oneshots"] recursively treats both
	// _oneshots/short1.cbz and _oneshots/authorA/short2.cbz as separate series.
	opts := Options{RootOneshots: false, OneshotDirs: []string{"_oneshots"}}
	found, err := WalkWithOptions(ctx, root, nil, opts)
	if err != nil {
		t.Fatal(err)
	}
	if len(found.Series) != 4 {
		t.Fatalf("expected 4 series (MyManga root, SeriesA, short1, short2), got %d: %+v", len(found.Series), found.Series)
	}
	st, err := Sync(ctx, d, "L", "manga", found, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	if st.SeriesAdded != 4 || st.BooksAdded != 5 {
		t.Fatalf("first sync stats = %+v", st)
	}

	var rootTitle string
	var rootBookCount int
	if err := d.QueryRow(`SELECT s.title, (SELECT count(*) FROM books b WHERE b.series_id = s.id AND b.deleted_at IS NULL)
		FROM series s WHERE s.library_id = 'L' AND s.dir = '' AND s.oneshot_file = '' AND s.deleted_at IS NULL`).Scan(&rootTitle, &rootBookCount); err != nil {
		t.Fatalf("root grouped series missing: %v", err)
	}
	if rootTitle != "MyManga" || rootBookCount != 2 {
		t.Fatalf("root series = (%q, %d), want (MyManga, 2)", rootTitle, rootBookCount)
	}

	// Mark all books ready and record their IDs.
	if _, err := d.Exec(`UPDATE books SET media_status = 'ready'`); err != nil {
		t.Fatal(err)
	}
	var vol1ID, short2ID string
	if err := d.QueryRow(`SELECT id FROM books WHERE path = 'vol1.cbz'`).Scan(&vol1ID); err != nil {
		t.Fatal(err)
	}
	if err := d.QueryRow(`SELECT id FROM books WHERE path = '_oneshots/authorA/short2.cbz'`).Scan(&short2ID); err != nil {
		t.Fatal(err)
	}

	// Switch to RootOneshots=true and remove OneshotDirs: books must keep
	// their IDs and ready status while moving to their new series.
	found2, err := WalkWithOptions(ctx, root, nil, Options{RootOneshots: true, OneshotDirs: nil})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := Sync(ctx, d, "L", "manga", found2, time.Now()); err != nil {
		t.Fatal(err)
	}

	var gotVol1ID, gotVol1Status, gotVol1Oneshot string
	if err := d.QueryRow(`SELECT b.id, b.media_status, s.oneshot_file FROM books b JOIN series s ON s.id = b.series_id WHERE b.path = 'vol1.cbz' AND b.deleted_at IS NULL`).
		Scan(&gotVol1ID, &gotVol1Status, &gotVol1Oneshot); err != nil {
		t.Fatal(err)
	}
	if gotVol1ID != vol1ID || gotVol1Status != "ready" || gotVol1Oneshot != "vol1.cbz" {
		t.Fatalf("vol1 after toggle = (%q, %q, %q), want (%q, ready, vol1.cbz)", gotVol1ID, gotVol1Status, gotVol1Oneshot, vol1ID)
	}

	var gotShort2ID, gotShort2Status, gotShort2Dir, gotShort2Oneshot string
	if err := d.QueryRow(`SELECT b.id, b.media_status, s.dir, s.oneshot_file FROM books b JOIN series s ON s.id = b.series_id WHERE b.path = '_oneshots/authorA/short2.cbz' AND b.deleted_at IS NULL`).
		Scan(&gotShort2ID, &gotShort2Status, &gotShort2Dir, &gotShort2Oneshot); err != nil {
		t.Fatal(err)
	}
	if gotShort2ID != short2ID || gotShort2Status != "ready" || gotShort2Dir != "_oneshots/authorA" || gotShort2Oneshot != "" {
		t.Fatalf("short2 after toggle = (%q, %q, %q, %q), want (%q, ready, _oneshots/authorA, '')", gotShort2ID, gotShort2Status, gotShort2Dir, gotShort2Oneshot, short2ID)
	}
}

func TestRootGroupUnreadableMemberNotTrashed(t *testing.T) {
	ctx := context.Background()
	root := t.TempDir()
	write(t, root, "Only.cbz", "x")

	d, err := db.Open(ctx, filepath.Join(t.TempDir(), "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	if _, err := d.Exec(`INSERT INTO libraries (id, name, root, kind, created_at) VALUES ('L', 'MyManga', ?, 'manga', '')`, root); err != nil {
		t.Fatal(err)
	}

	found, err := WalkWithOptions(ctx, root, nil, Options{RootOneshots: false})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := Sync(ctx, d, "L", "manga", found, time.Now()); err != nil {
		t.Fatal(err)
	}

	// Simulate a full scan where the sole root file failed to stat (unreadable):
	// both the book AND its parent root-grouped series must remain live so
	// Empty Trash cannot cascade-delete the book.
	unreadableListing := Listing{Series: nil, Unreadable: []string{"Only.cbz"}}
	st, err := Sync(ctx, d, "L", "manga", unreadableListing, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	if st.BooksRemoved != 0 || st.SeriesRemoved != 0 {
		t.Fatalf("unreadable root book caused removal: %+v", st)
	}
	if n := count(t, d, `SELECT count(*) FROM series WHERE library_id = 'L' AND deleted_at IS NULL`); n != 1 {
		t.Fatalf("live series = %d, want 1", n)
	}
}

func TestScopedWalkRootGroupPositionsAndLastDelete(t *testing.T) {
	ctx := context.Background()
	root := t.TempDir()
	write(t, root, "Alpha.cbz", "a")
	write(t, root, "Beta.cbz", "b")

	d, err := db.Open(ctx, filepath.Join(t.TempDir(), "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	if _, err := d.Exec(`INSERT INTO libraries (id, name, root, kind, created_at) VALUES ('L', 'MyManga', ?, 'manga', '')`, root); err != nil {
		t.Fatal(err)
	}

	opts := Options{RootOneshots: false}
	found, err := WalkWithOptions(ctx, root, nil, opts)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := Sync(ctx, d, "L", "manga", found, time.Now()); err != nil {
		t.Fatal(err)
	}

	// Watcher reports only newly added Gamma.cbz: positional numbers must be 1, 2, 3 (no duplicate 1).
	write(t, root, "Gamma.cbz", "c")
	scopedAdd, err := WalkScopeWithOptions(ctx, root, nil, []string{"Gamma.cbz"}, opts)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := Sync(ctx, d, "L", "manga", scopedAdd, time.Now()); err != nil {
		t.Fatal(err)
	}
	for wantPath, wantNum := range map[string]float64{"Alpha.cbz": 1, "Beta.cbz": 2, "Gamma.cbz": 3} {
		var got float64
		if err := d.QueryRow(`SELECT number FROM books WHERE path = ? AND deleted_at IS NULL`, wantPath).Scan(&got); err != nil {
			t.Fatalf("%s: %v", wantPath, err)
		}
		if got != wantNum {
			t.Fatalf("%s number = %v, want %v", wantPath, got, wantNum)
		}
	}

	// Delete Alpha and Beta via scoped scan: Gamma survives, root series stays live and renumbers Gamma to 1.
	if err := os.Remove(filepath.Join(root, "Alpha.cbz")); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(filepath.Join(root, "Beta.cbz")); err != nil {
		t.Fatal(err)
	}
	scopedDel, err := WalkScopeWithOptions(ctx, root, nil, []string{"Alpha.cbz", "Beta.cbz"}, opts)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := Sync(ctx, d, "L", "manga", scopedDel, time.Now()); err != nil {
		t.Fatal(err)
	}
	if n := count(t, d, `SELECT count(*) FROM series WHERE library_id = 'L' AND deleted_at IS NULL`); n != 1 {
		t.Fatalf("live series with sibling remaining = %d, want 1", n)
	}

	// Delete the last root book via scoped scan: root series must be retired immediately.
	if err := os.Remove(filepath.Join(root, "Gamma.cbz")); err != nil {
		t.Fatal(err)
	}
	scopedLast, err := WalkScopeWithOptions(ctx, root, nil, []string{"Gamma.cbz"}, opts)
	if err != nil {
		t.Fatal(err)
	}
	st, err := Sync(ctx, d, "L", "manga", scopedLast, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	if st.BooksRemoved != 1 || st.SeriesRemoved != 1 {
		t.Fatalf("last root delete stats = %+v, want BooksRemoved=1 SeriesRemoved=1", st)
	}
	if n := count(t, d, `SELECT count(*) FROM series WHERE library_id = 'L' AND deleted_at IS NULL`); n != 0 {
		t.Fatalf("live series after last root delete = %d, want 0", n)
	}
}
