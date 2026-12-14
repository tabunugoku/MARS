package httpapi

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestSeriesTitleSortQueryPlan(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()

	cases := []struct {
		name      string
		query     string
		args      []any
		wantIndex string
	}{
		{
			name:      "library_asc",
			query:     `EXPLAIN QUERY PLAN SELECT s.id FROM series s WHERE s.deleted_at IS NULL AND s.library_id = ? ORDER BY s.title_sort ASC, s.id ASC LIMIT 60`,
			args:      []any{"lib-1"},
			wantIndex: "series_library_title_sort",
		},
		{
			name:      "library_desc",
			query:     `EXPLAIN QUERY PLAN SELECT s.id FROM series s WHERE s.deleted_at IS NULL AND s.library_id = ? ORDER BY s.title_sort DESC, s.id DESC LIMIT 60`,
			args:      []any{"lib-1"},
			wantIndex: "series_library_title_sort",
		},
		{
			name:      "global_asc",
			query:     `EXPLAIN QUERY PLAN SELECT s.id FROM series s WHERE s.deleted_at IS NULL ORDER BY s.title_sort ASC, s.id ASC LIMIT 60`,
			args:      nil,
			wantIndex: "series_title_sort",
		},
		{
			name:      "global_desc",
			query:     `EXPLAIN QUERY PLAN SELECT s.id FROM series s WHERE s.deleted_at IS NULL ORDER BY s.title_sort DESC, s.id DESC LIMIT 60`,
			args:      nil,
			wantIndex: "series_title_sort",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rows, err := e.db.QueryContext(ctx, tc.query, tc.args...)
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
			plan := strings.Join(details, " | ")
			if strings.Contains(plan, "TEMP B-TREE FOR ORDER BY") {
				t.Fatalf("unexpected temp sort in plan: %s", plan)
			}
			if !strings.Contains(plan, tc.wantIndex) {
				t.Fatalf("expected index %s in plan, got: %s", tc.wantIndex, plan)
			}
		})
	}
}

func TestKomgaMultiLibrarySQLPaging(t *testing.T) {
	f := newKomgaFix(t)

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

	// Paged across both libraries: Alpha, Beta, Gamma.
	p0 := get(komgaAdmin.mail, komgaAdmin.pass, both+"&page=0&size=2")
	if p0.TotalElements != 3 || len(p0.Content) != 2 || p0.Content[0].Name != "Alpha" || p0.Content[1].Name != "Beta" {
		t.Fatalf("page 0 mismatch: total=%d len=%d names=%v", p0.TotalElements, len(p0.Content), p0.Content)
	}
	p1 := get(komgaAdmin.mail, komgaAdmin.pass, both+"&page=1&size=2")
	if p1.TotalElements != 3 || len(p1.Content) != 1 || p1.Content[0].Name != "Gamma" {
		t.Fatalf("page 1 mismatch: total=%d len=%d", p1.TotalElements, len(p1.Content))
	}

	// Oversized page (>1000) still uses SQL paging cleanly.
	big := get(komgaAdmin.mail, komgaAdmin.pass, both+"&page=0&size=1500")
	if big.TotalElements != 3 || len(big.Content) != 3 {
		t.Fatalf("size=1500 mismatch: total=%d len=%d", big.TotalElements, len(big.Content))
	}

	// Unpaged returns all matching visible series.
	unpaged := get(komgaAdmin.mail, komgaAdmin.pass, both+"&unpaged=true")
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
}
