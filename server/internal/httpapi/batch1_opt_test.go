package httpapi

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/tabunugoku/mars/server/internal/auth"
)

func TestSeriesTitleSortQueryPlan(t *testing.T) {
	e := newEnv(t)
	ctx := context.WithValue(context.Background(), userKey, auth.User{
		ID:           "admin-1",
		Role:         "admin",
		AllLibraries: true,
	})

	cases := []struct {
		name      string
		index     string
		where     string
		tail      string
		args      []any
		wantIndex string
	}{
		{
			name:      "library_asc",
			index:     "",
			where:     ` AND s.library_id = ?`,
			tail:      `ORDER BY s.title_sort ASC, s.id ASC LIMIT ? OFFSET ?`,
			args:      []any{"lib-1", 60, 0},
			wantIndex: "series_library_title_sort",
		},
		{
			name:      "library_desc",
			index:     "",
			where:     ` AND s.library_id = ?`,
			tail:      `ORDER BY s.title_sort DESC, s.id DESC LIMIT ? OFFSET ?`,
			args:      []any{"lib-1", 60, 0},
			wantIndex: "series_library_title_sort",
		},
		{
			name:      "global_asc",
			index:     "series_title_sort",
			where:     "",
			tail:      `ORDER BY s.title_sort ASC, s.id ASC LIMIT ? OFFSET ?`,
			args:      []any{60, 0},
			wantIndex: "series_title_sort",
		},
		{
			name:      "global_desc",
			index:     "series_title_sort",
			where:     "",
			tail:      `ORDER BY s.title_sort DESC, s.id DESC LIMIT ? OFFSET ?`,
			args:      []any{60, 0},
			wantIndex: "series_title_sort",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			q, base := seriesQueryIndexed(ctx, tc.index)
			rows, err := e.db.QueryContext(ctx, "EXPLAIN QUERY PLAN "+q+tc.where+" "+tc.tail, append(base, tc.args...)...)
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
				t.Fatalf("unexpected temp sort in plan: %s", plan)
			}
			if !strings.Contains(plan, tc.wantIndex) {
				t.Fatalf("expected index %s in plan, got: %s", tc.wantIndex, plan)
			}
		})
	}
}

func TestSeriesTitleSortTieBreakDesc(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	_, err := e.db.ExecContext(ctx, `INSERT INTO libraries (id, name, root, kind, created_at) VALUES ('lib-tie', 'Tie', '/tie', 'manga', 1)`)
	if err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"s-1", "s-2", "s-3"} {
		_, err := e.db.ExecContext(ctx,
			`INSERT INTO series (id, library_id, dir, title, title_sort, status, created_at, updated_at)
			 VALUES (?, 'lib-tie', ?, 'Same', 'same', 'ongoing', 1, 1)`,
			id, id)
		if err != nil {
			t.Fatal(err)
		}
	}

	var asc []Series
	rec := e.admin.do(http.MethodGet, "/api/v1/series?libraryId=lib-tie&sort=title&desc=false&limit=10", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("asc -> %d: %s", rec.Code, rec.Body.String())
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &asc); err != nil {
		t.Fatal(err)
	}
	if len(asc) != 3 || asc[0].Id != "s-1" || asc[1].Id != "s-2" || asc[2].Id != "s-3" {
		t.Fatalf("asc order mismatch: %v", asc)
	}

	var desc0, desc1 []Series
	rec = e.admin.do(http.MethodGet, "/api/v1/series?libraryId=lib-tie&sort=title&desc=true&limit=2&offset=0", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("desc page 0 -> %d: %s", rec.Code, rec.Body.String())
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &desc0); err != nil {
		t.Fatal(err)
	}
	rec = e.admin.do(http.MethodGet, "/api/v1/series?libraryId=lib-tie&sort=title&desc=true&limit=2&offset=2", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("desc page 1 -> %d: %s", rec.Code, rec.Body.String())
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &desc1); err != nil {
		t.Fatal(err)
	}
	if len(desc0) != 2 || desc0[0].Id != "s-3" || desc0[1].Id != "s-2" || len(desc1) != 1 || desc1[0].Id != "s-1" {
		t.Fatalf("desc paged tie-break mismatch: p0=%v p1=%v", desc0, desc1)
	}
}

func TestKomgaMultiLibrarySQLPaging(t *testing.T) {
	f := newKomgaFix(t)
	ctx := context.Background()

	// Add a 3rd visible library with a series that must be excluded when
	// querying only libA,libB.
	if _, err := f.e.db.ExecContext(ctx, `INSERT INTO libraries (id, name, root, kind, created_at) VALUES ('lib-c', 'LibC', '/libc', 'manga', 1)`); err != nil {
		t.Fatal(err)
	}
	if _, err := f.e.db.ExecContext(ctx,
		`INSERT INTO series (id, library_id, dir, title, title_sort, status, created_at, updated_at)
		 VALUES ('s-delta', 'lib-c', 'Delta', 'Delta', 'delta', 'ongoing', 1, 1)`); err != nil {
		t.Fatal(err)
	}

	type pageResp struct {
		Content       []KomgaSeriesDto `json:"content"`
		TotalElements int              `json:"totalElements"`
		TotalPages    int              `json:"totalPages"`
	}
	get := func(mail, pass, path string) pageResp {
		t.Helper()
		req := httptest.NewRequest(http.MethodGet, path, nil)
		req.SetBasicAuth(mail, pass)
		rec := httptest.NewRecorder()
		f.h.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("%s -> %d: %s", path, rec.Code, rec.Body.String())
		}
		var out pageResp
		if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
			t.Fatal(err)
		}
		return out
	}

	both := fmt.Sprintf("/komga/api/v1/series?library_id=%s,%s", f.libA.Id, f.libB.Id)

	// Paged across libA and libB only (libC's Delta must be excluded).
	p0 := get(komgaAdmin.mail, komgaAdmin.pass, both+"&page=0&size=2")
	if p0.TotalElements != 3 || p0.TotalPages != 2 || len(p0.Content) != 2 || p0.Content[0].Name != "Alpha" || p0.Content[1].Name != "Beta" {
		t.Fatalf("page 0 mismatch: total=%d pages=%d len=%d names=%v", p0.TotalElements, p0.TotalPages, len(p0.Content), p0.Content)
	}
	p1 := get(komgaAdmin.mail, komgaAdmin.pass, both+"&page=1&size=2")
	if p1.TotalElements != 3 || len(p1.Content) != 1 || p1.Content[0].Name != "Gamma" {
		t.Fatalf("page 1 mismatch: total=%d len=%d", p1.TotalElements, len(p1.Content))
	}

	// Duplicate library_id values deduplicate cleanly.
	dup := get(komgaAdmin.mail, komgaAdmin.pass, fmt.Sprintf("/komga/api/v1/series?library_id=%s,%s,%s&page=0&size=10", f.libA.Id, f.libB.Id, f.libA.Id))
	if dup.TotalElements != 3 || len(dup.Content) != 3 {
		t.Fatalf("duplicate library_id mismatch: total=%d len=%d", dup.TotalElements, len(dup.Content))
	}

	// unpaged=true ignores size=1&page=1 and returns all 3 matching series.
	unpaged := get(komgaAdmin.mail, komgaAdmin.pass, both+"&unpaged=true&size=1&page=1")
	if unpaged.TotalElements != 3 || len(unpaged.Content) != 3 {
		t.Fatalf("unpaged mismatch: total=%d len=%d", unpaged.TotalElements, len(unpaged.Content))
	}

	// Restricted user requesting both libA and libB must only see libA (Alpha, Gamma).
	scoped := get(komgaReader.mail, komgaReader.pass, both+"&page=0&size=10")
	if scoped.TotalElements != 2 || len(scoped.Content) != 2 {
		t.Fatalf("scoped user saw wrong count: total=%d len=%d", scoped.TotalElements, len(scoped.Content))
	}
	for _, item := range scoped.Content {
		if item.LibraryId != f.libA.Id {
			t.Fatalf("scoped user leaked series from library %s", item.LibraryId)
		}
	}

	// Restricted user requesting only inaccessible + unknown IDs must get 0 rows.
	denied := get(komgaReader.mail, komgaReader.pass, fmt.Sprintf("/komga/api/v1/series?library_id=%s,nonexistent-lib&page=0&size=10", f.libB.Id))
	if denied.TotalElements != 0 || len(denied.Content) != 0 {
		t.Fatalf("restricted user saw denied libraries: total=%d len=%d", denied.TotalElements, len(denied.Content))
	}
}

func TestKomgaSQLPagingOver1000(t *testing.T) {
	f := newKomgaFix(t)
	ctx := context.Background()

	if _, err := f.e.db.ExecContext(ctx, `INSERT INTO libraries (id, name, root, kind, created_at) VALUES ('lib-big', 'Big', '/big', 'manga', 1)`); err != nil {
		t.Fatal(err)
	}
	tx, err := f.e.db.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback()
	stmt, err := tx.PrepareContext(ctx,
		`INSERT INTO series (id, library_id, dir, title, title_sort, status, created_at, updated_at)
		 VALUES (?, 'lib-big', ?, ?, ?, 'ongoing', 1, 1)`)
	if err != nil {
		t.Fatal(err)
	}
	const totalRows = 1050
	for i := 0; i < totalRows; i++ {
		id := fmt.Sprintf("big-%04d", i)
		if _, err := stmt.ExecContext(ctx, id, id, id, id); err != nil {
			t.Fatal(err)
		}
	}
	if err := stmt.Close(); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}

	type pageResp struct {
		Content       []KomgaSeriesDto `json:"content"`
		TotalElements int              `json:"totalElements"`
		TotalPages    int              `json:"totalPages"`
	}
	get := func(path string) pageResp {
		t.Helper()
		req := httptest.NewRequest(http.MethodGet, path, nil)
		req.SetBasicAuth(komgaAdmin.mail, komgaAdmin.pass)
		rec := httptest.NewRecorder()
		f.h.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("%s -> %d: %s", path, rec.Code, rec.Body.String())
		}
		var out pageResp
		if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
			t.Fatal(err)
		}
		return out
	}

	// size=1500 must NOT be clamped to 1000.
	all := get("/komga/api/v1/series?library_id=lib-big&page=0&size=1500")
	if all.TotalElements != totalRows || all.TotalPages != 1 || len(all.Content) != totalRows {
		t.Fatalf("size=1500 mismatch: total=%d pages=%d len=%d", all.TotalElements, all.TotalPages, len(all.Content))
	}

	// Page boundary across 1050 rows.
	p1 := get("/komga/api/v1/series?library_id=lib-big&page=1&size=600")
	if p1.TotalElements != totalRows || p1.TotalPages != 2 || len(p1.Content) != 450 {
		t.Fatalf("page 1 mismatch: total=%d pages=%d len=%d", p1.TotalElements, p1.TotalPages, len(p1.Content))
	}
	if p1.Content[0].Id != "big-0600" || p1.Content[449].Id != "big-1049" {
		t.Fatalf("page 1 boundary ids mismatch: first=%s last=%s", p1.Content[0].Id, p1.Content[449].Id)
	}
}
