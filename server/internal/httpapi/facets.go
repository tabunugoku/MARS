package httpapi

import (
	"context"
	"database/sql"
	"encoding/json"
	"slices"
)

// ListSeriesFacets returns the filter options of the series list: the
// distinct values over the live series the caller may see (one library when
// libraryId is given). Each list is sorted, and an empty one is [] not null.
//
// Reads visible series in a single table scan and extracts all six facets in
// Go rather than running six separate SELECT DISTINCT queries (three of which
// previously expanded JSON via json_each).
func (s *server) ListSeriesFacets(ctx context.Context, req ListSeriesFacetsRequestObject) (ListSeriesFacetsResponseObject, error) {
	scope, args := libScope(ctx, "s.library_id")
	q := `SELECT s.genres, s.tags, s.publisher, s.language, s.authors, s.age_rating
		FROM series s WHERE s.deleted_at IS NULL AND ` + scope
	if req.Params.LibraryId != nil {
		q += ` AND s.library_id = ?`
		args = append(args, *req.Params.LibraryId)
	}
	rows, err := s.DB.QueryContext(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	genres := map[string]struct{}{}
	tags := map[string]struct{}{}
	publishers := map[string]struct{}{}
	languages := map[string]struct{}{}
	authors := map[string]struct{}{}
	ages := map[int]struct{}{}

	var strList []string
	var authorList []struct {
		Name string `json:"name"`
	}

	for rows.Next() {
		var gJSON, tJSON, pub, lang, aJSON string
		var age sql.NullInt64
		if err := rows.Scan(&gJSON, &tJSON, &pub, &lang, &aJSON, &age); err != nil {
			return nil, err
		}
		if gJSON != "" && gJSON != "[]" {
			strList = strList[:0]
			if err := json.Unmarshal([]byte(gJSON), &strList); err == nil {
				for _, v := range strList {
					genres[v] = struct{}{}
				}
			}
		}
		if tJSON != "" && tJSON != "[]" {
			strList = strList[:0]
			if err := json.Unmarshal([]byte(tJSON), &strList); err == nil {
				for _, v := range strList {
					tags[v] = struct{}{}
				}
			}
		}
		if pub != "" {
			publishers[pub] = struct{}{}
		}
		if lang != "" {
			languages[lang] = struct{}{}
		}
		if aJSON != "" && aJSON != "[]" {
			authorList = authorList[:0]
			if err := json.Unmarshal([]byte(aJSON), &authorList); err == nil {
				for _, a := range authorList {
					if a.Name != "" {
						authors[a.Name] = struct{}{}
					}
				}
			}
		}
		if age.Valid {
			ages[int(age.Int64)] = struct{}{}
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return ListSeriesFacets200JSONResponse(SeriesFacets{
		Genres:     sortedKeys(genres),
		Tags:       sortedKeys(tags),
		Publishers: sortedKeys(publishers),
		Languages:  sortedKeys(languages),
		Authors:    sortedKeys(authors),
		AgeRatings: sortedIntKeys(ages),
	}), nil
}

func sortedKeys(m map[string]struct{}) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	slices.Sort(out)
	return out
}

func sortedIntKeys(m map[int]struct{}) []int {
	out := make([]int, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	slices.Sort(out)
	return out
}

// facetRows runs SELECT DISTINCT expr over the series the caller may see:
// from adds tables (joined to s), cond adds conditions. Used by Komga
// single-facet endpoints.
func (s *server) facetRows(ctx context.Context, lib *string, expr, from, cond string) (*sql.Rows, error) {
	scope, args := libScope(ctx, "s.library_id")
	q := `SELECT DISTINCT ` + expr + ` FROM series s` + from +
		` WHERE s.deleted_at IS NULL AND ` + scope + cond
	if lib != nil {
		q += ` AND s.library_id = ?`
		args = append(args, *lib)
	}
	return s.DB.QueryContext(ctx, q+` ORDER BY 1`, args...)
}

func (s *server) facetStrings(ctx context.Context, lib *string, expr, from, cond string) ([]string, error) {
	rows, err := s.facetRows(ctx, lib, expr, from, cond)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []string{}
	for rows.Next() {
		var v string
		if err := rows.Scan(&v); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}
