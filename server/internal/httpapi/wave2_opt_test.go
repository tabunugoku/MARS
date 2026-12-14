package httpapi

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/tabunugoku/mars/server/internal/auth"
	"github.com/tabunugoku/mars/server/internal/db"
	"github.com/tabunugoku/mars/server/internal/scan"
)

func TestSinglePassSeriesFacetsParity(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()

	if _, err := e.db.ExecContext(ctx, `INSERT INTO libraries (id, name, root, kind, created_at) VALUES ('lib-f1', 'F1', '/f1', 'manga', 1), ('lib-f2', 'F2', '/f2', 'manga', 1)`); err != nil {
		t.Fatal(err)
	}
	if _, err := e.db.ExecContext(ctx, `INSERT INTO series (id, library_id, dir, title, title_sort, status, publisher, language, age_rating, genres, tags, authors, created_at, updated_at) VALUES
		('sf-1', 'lib-f1', 's1', 'S1', 's1', 'ongoing', 'PubB', 'ja', 16, '["Action","Sci-Fi"]', '["classic","mecha"]', '[{"name":"AuthorB","role":"writer"},{"name":"","role":"penciller"}]', 1, 1),
		('sf-2', 'lib-f1', 's2', 'S2', 's2', 'ongoing', 'PubA', 'en', 12, '["Action","Drama"]', '["mecha"]', '[{"name":"AuthorA","role":"writer"},{"name":"AuthorB","role":"penciller"}]', 1, 1),
		('sf-3', 'lib-f1', 's3', 'S3', 's3', 'ongoing', '', '', NULL, '[]', '[]', '[]', 1, 1),
		('sf-4', 'lib-f2', 's4', 'S4', 's4', 'ongoing', 'PubC', 'fr', 18, '["Mystery"]', '["noir"]', '[{"name":"AuthorC","role":"writer"}]', 1, 1)`); err != nil {
		t.Fatal(err)
	}

	var f1 SeriesFacets
	e.admin.json(http.MethodGet, "/api/v1/series/facets?libraryId=lib-f1", nil, http.StatusOK, &f1)
	if !slices.Equal(f1.Genres, []string{"Action", "Drama", "Sci-Fi"}) {
		t.Fatalf("genres = %v", f1.Genres)
	}
	if !slices.Equal(f1.Tags, []string{"classic", "mecha"}) {
		t.Fatalf("tags = %v", f1.Tags)
	}
	if !slices.Equal(f1.Publishers, []string{"PubA", "PubB"}) {
		t.Fatalf("publishers = %v", f1.Publishers)
	}
	if !slices.Equal(f1.Languages, []string{"en", "ja"}) {
		t.Fatalf("languages = %v", f1.Languages)
	}
	if !slices.Equal(f1.Authors, []string{"AuthorA", "AuthorB"}) {
		t.Fatalf("authors = %v", f1.Authors)
	}
	if !slices.Equal(f1.AgeRatings, []int{12, 16}) {
		t.Fatalf("ageRatings = %v", f1.AgeRatings)
	}

	// Empty library returns six non-nil empty arrays.
	if _, err := e.db.ExecContext(ctx, `INSERT INTO libraries (id, name, root, kind, created_at) VALUES ('lib-empty', 'Empty', '/empty', 'manga', 1)`); err != nil {
		t.Fatal(err)
	}
	var empty SeriesFacets
	e.admin.json(http.MethodGet, "/api/v1/series/facets?libraryId=lib-empty", nil, http.StatusOK, &empty)
	if empty.Genres == nil || len(empty.Genres) != 0 ||
		empty.Tags == nil || len(empty.Tags) != 0 ||
		empty.Publishers == nil || len(empty.Publishers) != 0 ||
		empty.Languages == nil || len(empty.Languages) != 0 ||
		empty.Authors == nil || len(empty.Authors) != 0 ||
		empty.AgeRatings == nil || len(empty.AgeRatings) != 0 {
		t.Fatalf("empty facets must have six non-nil empty slices: %+v", empty)
	}

	// Malformed JSON propagates an error instead of silently returning 200.
	if _, err := e.db.ExecContext(ctx, `INSERT INTO libraries (id, name, root, kind, created_at) VALUES ('lib-bad', 'Bad', '/bad', 'manga', 1)`); err != nil {
		t.Fatal(err)
	}
	if _, err := e.db.ExecContext(ctx, `INSERT INTO series (id, library_id, dir, title, title_sort, status, genres, created_at, updated_at)
		VALUES ('sf-bad', 'lib-bad', 'sb', 'SB', 'sb', 'ongoing', '{not-an-array', 1, 1)`); err != nil {
		t.Fatal(err)
	}
	rec := e.admin.do(http.MethodGet, "/api/v1/series/facets?libraryId=lib-bad", nil)
	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("malformed facets JSON -> %d, want 500", rec.Code)
	}
}

func TestSearchIndexClauseAndHandlersEdgeCases(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()

	if _, err := e.db.ExecContext(ctx, `INSERT INTO libraries (id, name, root, kind, created_at) VALUES ('lib-s', 'S', '/s', 'manga', 1)`); err != nil {
		t.Fatal(err)
	}
	if _, err := e.db.ExecContext(ctx, `INSERT INTO series (id, library_id, dir, title, title_sort, status, created_at, updated_at)
		VALUES ('ss-1', 'lib-s', 'd1', '火星の記録', 'かせいのきろく', 'ongoing', 1, 1)`); err != nil {
		t.Fatal(err)
	}
	if err := scan.IndexSeries(ctx, e.db, "ss-1"); err != nil {
		t.Fatal(err)
	}

	// 2-rune Japanese LIKE query and 3-rune trigram MATCH query both find ss-1.
	for _, q := range []string{"火星", "火星の"} {
		var got []Series
		e.admin.json(http.MethodGet, "/api/v1/series?libraryId=lib-s&search="+url.QueryEscape(q), nil, http.StatusOK, &got)
		if len(got) != 1 || got[0].Id != "ss-1" {
			t.Fatalf("search %q -> %+v", q, got)
		}
	}

	// NUL byte in 3+ rune query must safely return 0 matches (200), not FTS5 500.
	var nulGot []Series
	e.admin.json(http.MethodGet, "/api/v1/series?libraryId=lib-s&search="+url.QueryEscape("abc\x00x"), nil, http.StatusOK, &nulGot)
	if len(nulGot) != 0 {
		t.Fatalf("NUL query returned %+v, want empty", nulGot)
	}
}

func TestOPDSLatestFeedsQueryPlans(t *testing.T) {
	e := newEnv(t)
	ctx := context.WithValue(context.Background(), userKey, auth.User{
		ID:           "admin-1",
		Role:         "admin",
		AllLibraries: true,
	})

	check := func(name, q string, args []any, wantIdx string) {
		t.Helper()
		rows, err := e.db.QueryContext(ctx, "EXPLAIN QUERY PLAN "+q, args...)
		if err != nil {
			t.Fatal(err)
		}
		defer rows.Close()
		var details []string
		for rows.Next() {
			var id, parent, notused int
			var detail string
			if err := rows.Scan(&id, &parent, &notused, &detail); err != nil {
				t.Fatal(err)
			}
			details = append(details, detail)
		}
		if err := rows.Err(); err != nil {
			t.Fatal(err)
		}
		plan := strings.Join(details, " | ")
		if strings.Contains(plan, "TEMP B-TREE") {
			t.Fatalf("%s used TEMP B-TREE: %s", name, plan)
		}
		if !strings.Contains(plan, wantIdx) {
			t.Fatalf("%s did not use %s: %s", name, wantIdx, plan)
		}
	}

	sq, sbase := seriesQueryIndexed(ctx, "series_created")
	check("opdsLatestSeries", sq+` ORDER BY s.created_at DESC, s.id DESC LIMIT ? OFFSET ?`, append(sbase, 51, 0), "series_created")

	bq, bbase := bookQueryIndexed(ctx, "books_recent")
	check("opdsLatestBooks", bq+` ORDER BY b.created_at DESC, b.id DESC LIMIT ? OFFSET ?`, append(bbase, 51, 0), "books_recent")
}

func BenchmarkListSeriesFacets(b *testing.B) {
	ctx := context.WithValue(context.Background(), userKey, auth.User{
		ID:           "bench-admin",
		Role:         "admin",
		AllLibraries: true,
	})
	d, err := db.Open(ctx, filepath.Join(b.TempDir(), "bench.db"))
	if err != nil {
		b.Fatal(err)
	}
	b.Cleanup(func() { d.Close() })

	if _, err := d.ExecContext(ctx, `INSERT INTO libraries (id, name, root, kind, created_at) VALUES ('lib-bench', 'Bench', '/bench', 'manga', 1)`); err != nil {
		b.Fatal(err)
	}
	tx, err := d.BeginTx(ctx, nil)
	if err != nil {
		b.Fatal(err)
	}
	stmt, err := tx.PrepareContext(ctx, `INSERT INTO series (id, library_id, dir, title, title_sort, status, publisher, language, age_rating, genres, tags, authors, created_at, updated_at)
		VALUES (?, 'lib-bench', ?, ?, ?, 'ongoing', ?, 'ja', ?, ?, ?, ?, 1, 1)`)
	if err != nil {
		b.Fatal(err)
	}
	for i := 0; i < 2000; i++ {
		id := fmt.Sprintf("b-%04d", i)
		pub := fmt.Sprintf("Pub%02d", i%20)
		age := 12 + (i%4)*2
		genres, _ := json.Marshal([]string{fmt.Sprintf("Genre%02d", i%15), "Action"})
		tags, _ := json.Marshal([]string{fmt.Sprintf("Tag%02d", i%30)})
		authors, _ := json.Marshal([]map[string]string{{"name": fmt.Sprintf("Author%03d", i%100), "role": "writer"}})
		if _, err := stmt.ExecContext(ctx, id, id, id, id, pub, age, string(genres), string(tags), string(authors)); err != nil {
			b.Fatal(err)
		}
	}
	if err := stmt.Close(); err != nil {
		b.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		b.Fatal(err)
	}

	srv := &server{Deps: Deps{DB: d}}
	libID := "lib-bench"
	req := ListSeriesFacetsRequestObject{Params: ListSeriesFacetsParams{LibraryId: &libID}}

	// Validate seeded output before timing.
	warm, err := srv.ListSeriesFacets(ctx, req)
	if err != nil {
		b.Fatal(err)
	}
	got := SeriesFacets(warm.(ListSeriesFacets200JSONResponse))
	if len(got.Genres) != 16 || len(got.Tags) != 30 || len(got.Publishers) != 20 || len(got.Authors) != 100 || len(got.AgeRatings) != 4 {
		b.Fatalf("unexpected seeded facets counts: %+v", got)
	}

	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if _, err := srv.ListSeriesFacets(ctx, req); err != nil {
			b.Fatal(err)
		}
	}
}
