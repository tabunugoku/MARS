package scan

import (
	"context"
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

	for _, invalid := range []string{"/abs", `\abs`, ".", "..", "../escape", "a/../../escape"} {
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
