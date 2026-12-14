package httpapi

import (
	"context"
	"strings"
	"unicode/utf8"
)

// likePattern turns user text into a LIKE pattern matching it anywhere,
// with % _ and \ taken literally (use with ESCAPE '\').
func likePattern(q string) string {
	r := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
	return "%" + r.Replace(q) + "%"
}

// placeholders returns "?, ?, ?" for n values.
func placeholders(n int) string {
	return strings.TrimSuffix(strings.Repeat("?, ", n), ", ")
}

// dedupStrings returns unique values from xs preserving first-seen order.
func dedupStrings(xs []string) []string {
	if len(xs) <= 1 {
		return xs
	}
	seen := make(map[string]struct{}, len(xs))
	out := make([]string, 0, len(xs))
	for _, x := range xs {
		if _, ok := seen[x]; !ok {
			seen[x] = struct{}{}
			out = append(out, x)
		}
	}
	return out
}

// searchIndexClause returns the SQL subquery and bound argument for matching
// q against search_index rows of kind ('series' or 'book'). Queries of 3+
// runes use the FTS5 trigram MATCH index (consistent with Search and OPDS,
// including Unicode case-insensitivity); shorter queries fall back to LIKE.
// Queries containing a NUL byte safely return no matches instead of failing FTS5.
func searchIndexClause(kind, q string) (string, any) {
	if strings.ContainsRune(q, 0) {
		return `SELECT ref FROM search_index WHERE 0 AND ? IS NOT NULL`, ""
	}
	if utf8.RuneCountInString(q) >= 3 {
		return `SELECT ref FROM search_index WHERE kind = '` + kind + `' AND text MATCH ?`,
			`"` + strings.ReplaceAll(q, `"`, `""`) + `"`
	}
	return `SELECT ref FROM search_index WHERE kind = '` + kind + `' AND text LIKE ? ESCAPE '\'`, likePattern(q)
}

// Per-user book counts of a series s, for filters and sorting. Each takes
// the caller's user id as its one argument.
const (
	seriesTotalBooks = `(SELECT count(*) FROM books b WHERE b.series_id = s.id AND b.deleted_at IS NULL)`
	seriesReadBooks  = `(SELECT count(*) FROM books b CROSS JOIN read_progress rp ON rp.book_id = b.id AND rp.user_id = ?
	  WHERE b.series_id = s.id AND b.deleted_at IS NULL AND rp.completed = 1)`
	seriesTouched = `EXISTS (SELECT 1 FROM books b CROSS JOIN read_progress rp ON rp.book_id = b.id AND rp.user_id = ?
	  WHERE b.series_id = s.id AND b.deleted_at IS NULL)`
)

func (s *server) ListSeries(ctx context.Context, req ListSeriesRequestObject) (ListSeriesResponseObject, error) {
	p := req.Params
	var limit, offset *int64
	if p.Limit != nil {
		v := int64(min(max(*p.Limit, 1), 1000))
		limit = &v
	}
	if p.Offset != nil {
		v := int64(max(*p.Offset, 0))
		offset = &v
	}
	out, total, err := s.querySeries(ctx, p, nil, limit, offset)
	if err != nil {
		return nil, err
	}
	return ListSeries200JSONResponse{Body: out, Headers: ListSeries200ResponseHeaders{XTotalCount: &total}}, nil
}

// querySeries filters, counts, sorts, and pages visible series in SQL.
// When libraryIDs is non-empty it overrides p.LibraryId (used by Komga's
// multi-library filter) and is still intersected with libScope.
func (s *server) querySeries(ctx context.Context, p ListSeriesParams, libraryIDs []string, limit, offset *int64) ([]Series, int, error) {
	uid := currentUser(ctx).ID
	var where []string
	var args []any
	if len(libraryIDs) > 0 {
		uniq := dedupStrings(libraryIDs)
		if len(uniq) == 1 {
			where, args = append(where, `s.library_id = ?`), append(args, uniq[0])
		} else {
			where = append(where, `s.library_id IN (`+placeholders(len(uniq))+`)`)
			for _, id := range uniq {
				args = append(args, id)
			}
		}
	} else if p.LibraryId != nil {
		where, args = append(where, `s.library_id = ?`), append(args, *p.LibraryId)
	}
	if p.Search != nil && strings.TrimSpace(*p.Search) != "" {
		sub, arg := searchIndexClause("series", strings.TrimSpace(*p.Search))
		where = append(where, `s.id IN (`+sub+`)`)
		args = append(args, arg)
	}
	if p.Status != nil && len(*p.Status) > 0 {
		where = append(where, `s.status IN (`+placeholders(len(*p.Status))+`)`)
		for _, v := range *p.Status {
			args = append(args, string(v))
		}
	}
	// anyOf adds a condition that holds when the value (the one ?LIST
	// placeholder stands for the list) is one of vals. Empty lists are not
	// filters.
	anyOf := func(tmpl string, vals []string) {
		if len(vals) == 0 {
			return
		}
		where = append(where, strings.Replace(tmpl, "?LIST", placeholders(len(vals)), 1))
		for _, v := range vals {
			args = append(args, v)
		}
	}
	if p.Genres != nil {
		anyOf(`EXISTS (SELECT 1 FROM json_each(s.genres) g WHERE g.value IN (?LIST))`, *p.Genres)
	}
	if p.Tags != nil {
		anyOf(`EXISTS (SELECT 1 FROM json_each(s.tags) t WHERE t.value IN (?LIST))`, *p.Tags)
	}
	if p.Authors != nil {
		anyOf(`EXISTS (SELECT 1 FROM json_each(s.authors) a WHERE json_extract(a.value, '$.name') IN (?LIST))`, *p.Authors)
	}
	if p.Publishers != nil {
		anyOf(`s.publisher IN (?LIST)`, *p.Publishers)
	}
	if p.Languages != nil {
		anyOf(`s.language IN (?LIST)`, *p.Languages)
	}
	if p.AgeRatingMax != nil {
		where, args = append(where, `(s.age_rating IS NULL OR s.age_rating <= ?)`), append(args, *p.AgeRatingMax)
	}
	if p.Complete != nil {
		// Known total reached: the book count is at least the total.
		reached := `(s.total_book_count IS NOT NULL AND ` + seriesTotalBooks + ` >= s.total_book_count)`
		if *p.Complete {
			where = append(where, reached)
		} else {
			where = append(where, `NOT `+reached)
		}
	}
	if p.ReadState != nil && len(*p.ReadState) > 0 {
		var alts []string
		for _, st := range *p.ReadState {
			switch st {
			case Unread:
				alts, args = append(alts, `NOT `+seriesTouched), append(args, uid)
			case Read:
				alts, args = append(alts, `(`+seriesTotalBooks+` > 0 AND `+seriesReadBooks+` = `+seriesTotalBooks+`)`), append(args, uid)
			case InProgress:
				alts, args = append(alts, `(`+seriesTouched+` AND `+seriesReadBooks+` < `+seriesTotalBooks+`)`), append(args, uid, uid)
			}
		}
		if len(alts) == 0 {
			alts = []string{"0"}
		}
		where = append(where, `(`+strings.Join(alts, ` OR `)+`)`)
	}
	cond := ""
	if len(where) > 0 {
		cond = ` AND ` + strings.Join(where, ` AND `)
	}

	scope, scopeArgs := libScope(ctx, "s.library_id")
	var total int
	if err := s.DB.QueryRowContext(ctx, `SELECT count(*) FROM series s WHERE s.deleted_at IS NULL AND `+scope+cond,
		append(scopeArgs, args...)...).Scan(&total); err != nil {
		return nil, 0, err
	}

	dir := "ASC"
	if p.Desc != nil && *p.Desc {
		dir = "DESC"
	}
	isTitleSort := true
	order := `s.title_sort ` + dir
	if p.Sort != nil {
		switch *p.Sort {
		case Updated:
			order = `s.updated_at ` + dir
			isTitleSort = false
		case Created:
			order = `s.created_at ` + dir
			isTitleSort = false
		case BookCount:
			order = seriesTotalBooks + ` ` + dir
			isTitleSort = false
		case ReleaseDate:
			order = `(SELECT min(b.release_date) FROM books b WHERE b.series_id = s.id AND b.deleted_at IS NULL) ` + dir + ` NULLS LAST`
			isTitleSort = false
		}
	}
	var tail string
	if isTitleSort {
		tail = `ORDER BY ` + order + `, s.id ` + dir
	} else {
		tail = `ORDER BY ` + order + `, s.title_sort, s.id`
	}
	if limit != nil {
		off := int64(0)
		if offset != nil && *offset > 0 {
			off = *offset
		}
		tail += ` LIMIT ? OFFSET ?`
		args = append(args, max(*limit, int64(1)), off)
	} else if offset != nil && *offset > 0 {
		tail += ` LIMIT -1 OFFSET ?`
		args = append(args, *offset)
	}
	// Global unfiltered paged title listings use the partial title index so
	// SQLite walks in sort order instead of picking a library index and
	// sorting the whole catalog (see GetDashboard's shelf comment below).
	index := ""
	if isTitleSort && cond == "" && limit != nil && seesAllLibraries(ctx) {
		index = "series_title_sort"
	}
	out, err := s.listSeriesIndexed(ctx, index, cond, tail, args...)
	if err != nil {
		return nil, 0, err
	}
	return out, total, nil
}

// ListGenres lists the distinct genres of the series the caller may see:
// the genre filter's options, without sending every series to the client.
func (s *server) ListGenres(ctx context.Context, req ListGenresRequestObject) (ListGenresResponseObject, error) {
	scope, args := libScope(ctx, "s.library_id")
	q := `SELECT DISTINCT g.value FROM series s, json_each(s.genres) g WHERE s.deleted_at IS NULL AND ` + scope
	if req.Params.LibraryId != nil {
		q += ` AND s.library_id = ?`
		args = append(args, *req.Params.LibraryId)
	}
	rows, err := s.DB.QueryContext(ctx, q+` ORDER BY g.value`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := ListGenres200JSONResponse{}
	for rows.Next() {
		var g string
		if err := rows.Scan(&g); err != nil {
			return nil, err
		}
		out = append(out, g)
	}
	return out, rows.Err()
}

func (s *server) GetAdjacentBooks(ctx context.Context, req GetAdjacentBooksRequestObject) (GetAdjacentBooksResponseObject, error) {
	cur, ok, err := s.oneBook(ctx, req.BookId)
	if err != nil {
		return nil, err
	}
	if !ok {
		return GetAdjacentBooks404JSONResponse{notFound(ctx, "not_found.book")}, nil
	}
	prev, err := s.listBooks(ctx, ` AND b.series_id = ? AND (b.number_sort, b.path) < (?, ?)`,
		`ORDER BY b.number_sort DESC, b.path DESC LIMIT 1`, cur.SeriesId, cur.NumberSort, cur.Path)
	if err != nil {
		return nil, err
	}
	next, err := s.listBooks(ctx, ` AND b.series_id = ? AND (b.number_sort, b.path) > (?, ?)`,
		`ORDER BY b.number_sort, b.path LIMIT 1`, cur.SeriesId, cur.NumberSort, cur.Path)
	if err != nil {
		return nil, err
	}
	var out AdjacentBooks
	if len(prev) > 0 {
		out.Prev = &prev[0]
	}
	if len(next) > 0 {
		out.Next = &next[0]
	}
	return GetAdjacentBooks200JSONResponse(out), nil
}

// onDeckWhere selects the first unread book b of a series when the book
// before it is finished, the series has no book in progress, and no earlier
// book is still unread. With nothing in progress and nothing earlier unread,
// every earlier book is finished, so "the book before it is finished" is
// just "there is an earlier book".
//
// The query starts from the caller's finished books: for each series that
// has one, it takes that series' first unread book, then checks the rest.
// Testing every unread book of the library instead cost 5 s at 37,000 books
// (docs/dev/perf-large-library.md). The caller's user id is bound three times,
// then once more in the ORDER BY (see onDeckBooks).
const onDeckWhere = ` AND rp.book_id IS NULL
  AND b.id IN (SELECT (SELECT u.id FROM books u LEFT JOIN read_progress ur ON ur.book_id = u.id AND ur.user_id = ?
      WHERE u.series_id = c.series_id AND u.deleted_at IS NULL AND ur.book_id IS NULL
      ORDER BY u.number_sort, u.path LIMIT 1)
    FROM (SELECT DISTINCT f.series_id FROM read_progress fr CROSS JOIN books f ON f.id = fr.book_id
      WHERE fr.user_id = ? AND fr.completed = 1) c)
  AND NOT EXISTS (SELECT 1 FROM books q CROSS JOIN read_progress qr ON qr.book_id = q.id AND qr.user_id = ?
    WHERE q.series_id = b.series_id AND q.deleted_at IS NULL AND qr.completed = 0)
  AND EXISTS (SELECT 1 FROM books p WHERE p.series_id = b.series_id AND p.deleted_at IS NULL
    AND (p.number_sort, p.path) < (b.number_sort, b.path))`

// onDeckOrder ranks on-deck books: the series' latest finished read first.
const onDeckOrder = `(SELECT max(sr.read_at) FROM books sb
	  CROSS JOIN read_progress sr ON sr.book_id = sb.id AND sr.user_id = ?
	  WHERE sb.series_id = b.series_id AND sb.deleted_at IS NULL) DESC, b.id`

// onDeckBooks returns the dashboard's on-deck books. Sorting the full rows
// of every candidate cost about 170 ms at 37,000 books, so the 20 ids are
// first picked by a narrow query (id and sort key only, same filter, same
// order), and then those books are read in full in that order.
func (s *server) onDeckBooks(ctx context.Context, uid, bLib string, libArgs []any) ([]Book, error) {
	scope, scopeArgs := libScope(ctx, "b.library_id")
	inner := `SELECT b.id FROM books b LEFT JOIN read_progress rp ON rp.book_id = b.id AND rp.user_id = ?
	  WHERE b.deleted_at IS NULL AND ` + scope + bLib + onDeckWhere + ` ORDER BY ` + onDeckOrder + ` LIMIT 20`
	args := append([]any{uid}, scopeArgs...)
	args = append(args, libArgs...)
	args = append(args, uid, uid, uid, uid)
	// The outer query takes the library filter, then the inner ids, then the
	// sort key's user id; listBooks adds the caller's own bookQuery arguments.
	where := bLib + ` AND b.id IN (` + inner + `)`
	outer := append(append(append([]any{}, libArgs...), args...), uid)
	return s.listBooks(ctx, where, `ORDER BY `+onDeckOrder+` LIMIT 20`, outer...)
}

func (s *server) GetDashboard(ctx context.Context, req GetDashboardRequestObject) (GetDashboardResponseObject, error) {
	uid := currentUser(ctx).ID
	var libArgs []any
	bLib, sLib := "", ""
	if req.Params.LibraryId != nil {
		libArgs = []any{*req.Params.LibraryId}
		bLib, sLib = ` AND b.library_id = ?`, ` AND s.library_id = ?`
	}
	books := func(where, tail string, args ...any) ([]Book, error) {
		return s.listBooks(ctx, bLib+where, tail, append(append([]any{}, libArgs...), args...)...)
	}
	booksIn := func(index, where, tail string, args ...any) ([]Book, error) {
		return s.listBooksIndexed(ctx, index, bLib+where, tail, append(append([]any{}, libArgs...), args...)...)
	}
	seriesIn := func(index, where, tail string, args ...any) ([]Series, error) {
		return s.listSeriesIndexed(ctx, index, sLib+where, tail, append(append([]any{}, libArgs...), args...)...)
	}

	var d Dashboard
	var err error
	if d.KeepReading, err = books(` AND rp.completed = 0`, `ORDER BY rp.read_at DESC, b.id LIMIT 20`); err != nil {
		return nil, err
	}
	if d.OnDeck, err = s.onDeckBooks(ctx, uid, bLib, libArgs); err != nil {
		return nil, err
	}
	// The shelves name the partial indexes that hold them in sort order, so an
	// unscoped dashboard walks the index and stops after 20 rows. The access
	// scope (libScope) is an IN subquery on library_id, which otherwise made
	// the planner walk a library index and sort the whole library (see
	// docs/dev/perf-large-library.md). A scoped call (libraryId, or a user with
	// a few libraries) can have fewer than 20 matching rows, and then the forced
	// walk would scan the whole global index, so it keeps the planner's choice.
	shelf := func(index string) string {
		if req.Params.LibraryId != nil || !seesAllLibraries(ctx) {
			return ""
		}
		return index
	}
	if d.RecentlyAddedBooks, err = booksIn(shelf("books_recent"), ``, `ORDER BY b.created_at DESC, b.id DESC LIMIT 20`); err != nil {
		return nil, err
	}
	if d.RecentlyAddedSeries, err = seriesIn(shelf("series_created"), ``, `ORDER BY s.created_at DESC, s.id DESC LIMIT 20`); err != nil {
		return nil, err
	}
	if d.RecentlyRead, err = books(` AND rp.completed = 1`, `ORDER BY rp.read_at DESC, b.id LIMIT 20`); err != nil {
		return nil, err
	}
	if d.RecentlyUpdatedSeries, err = seriesIn(shelf("series_updated"), ` AND s.updated_at > s.created_at`, `ORDER BY s.updated_at DESC, s.id DESC LIMIT 20`); err != nil {
		return nil, err
	}
	return GetDashboard200JSONResponse(d), nil
}

func (s *server) Search(ctx context.Context, req SearchRequestObject) (SearchResponseObject, error) {
	q := strings.TrimSpace(req.Params.Q)
	res := SearchResult{Series: []Series{}, Books: []Book{}, Collections: []Collection{}, ReadLists: []ReadList{}}
	if q == "" {
		return Search200JSONResponse(res), nil
	}
	// trigram needs three characters; shorter queries use LIKE on the index.
	seriesSub, match := searchIndexClause("series", q)
	bookSub, _ := searchIndexClause("book", q)
	series, err := s.listSeries(ctx, ` AND s.id IN (`+seriesSub+`)`, "ORDER BY s.title_sort LIMIT 20", match)
	if err != nil {
		return nil, err
	}
	books, err := s.listBooks(ctx, ` AND b.id IN (`+bookSub+`)`, "ORDER BY b.title, b.number_sort LIMIT 20", match)
	if err != nil {
		return nil, err
	}
	res.Series, res.Books = series, books

	// Collections and read lists match by name, with the visibility rule of
	// lists.go (a normal user sees only those with a member they may see).
	pat := likePattern(q)
	cs, err := s.collections(ctx, ` WHERE name LIKE ? ESCAPE '\'`, pat)
	if err != nil {
		return nil, err
	}
	rl, err := s.readLists(ctx, ` WHERE name LIKE ? ESCAPE '\'`, pat)
	if err != nil {
		return nil, err
	}
	res.Collections, res.ReadLists = cs[:min(len(cs), 20)], rl[:min(len(rl), 20)]
	return Search200JSONResponse(res), nil
}

// seesAllLibraries reports whether the caller sees every library, as libScope
// decides it: an administrator, or a user with AllLibraries.
func seesAllLibraries(ctx context.Context) bool {
	u, ok := userFrom(ctx)
	return ok && u.ID != "" && (u.IsAdmin() || u.AllLibraries)
}
