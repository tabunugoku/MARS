package httpapi

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	"github.com/tabunugoku/mars/server/internal/events"
)

const upsertProgress = `INSERT INTO read_progress (user_id, book_id, page, completed, read_at) VALUES (?, ?, ?, ?, ?)
	ON CONFLICT(user_id, book_id) DO UPDATE SET page = excluded.page, completed = excluded.completed, read_at = excluded.read_at`

// claimSeq raises a writer's high-water mark. It changes no row when seq is
// not newer than the writer's last one: that write arrived after a later one
// (e.g. the one sent at unload) and must not be applied.
const claimSeq = `INSERT INTO progress_writers (user_id, book_id, writer, seq, updated_at) VALUES (?, ?, ?, ?, ?)
	ON CONFLICT(user_id, book_id, writer) DO UPDATE SET seq = excluded.seq, updated_at = excluded.updated_at
	WHERE excluded.seq > progress_writers.seq`

// writerTTL is how long a writer's mark is kept after its last write. Writes
// in flight take seconds; a day keeps the table small without risk.
const writerTTL = 24 * time.Hour

func (s *server) SetBookProgress(ctx context.Context, req SetBookProgressRequestObject) (SetBookProgressResponseObject, error) {
	book, ok, err := s.oneBook(ctx, req.BookId)
	if err != nil {
		return nil, err
	}
	if !ok {
		return SetBookProgress404JSONResponse{notFound(ctx, "not_found.book")}, nil
	}
	b := req.Body
	if b == nil {
		return SetBookProgress400JSONResponse{badRequest(ctx, "bad_request.body_missing")}, nil
	}
	if b.Page < 1 || b.Page > book.PageCount {
		return SetBookProgress400JSONResponse{badRequest(ctx, "bad_request.page_number")}, nil
	}
	now := time.Now().UTC()
	p := ReadProgress{Page: b.Page, Completed: b.Page == book.PageCount, ReadAt: now.Format(time.RFC3339)}
	if b.Completed != nil {
		p.Completed = *b.Completed
	}
	var writer string
	var seq int
	if b.Writer != nil {
		writer = *b.Writer
	}
	if b.Seq != nil {
		seq = *b.Seq
	}
	if len(writer) > 64 || seq < 0 {
		return SetBookProgress400JSONResponse{badRequest(ctx, "bad_request.writer_seq")}, nil
	}
	uid := currentUser(ctx).ID
	// A write without a writer (mark read) is not ordered: it always applies.
	if writer == "" {
		if _, err := s.DB.ExecContext(ctx, upsertProgress, uid, book.Id, p.Page, p.Completed, p.ReadAt); err != nil {
			return nil, err
		}
		s.progressChanged(ctx, events.Progress{LibraryID: book.LibraryId, SeriesID: book.SeriesId, BookID: book.Id})
		return SetBookProgress200JSONResponse(p), nil
	}

	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	res, err := tx.ExecContext(ctx, claimSeq, uid, book.Id, writer, seq, p.ReadAt)
	if err != nil {
		return nil, err
	}
	n, err := res.RowsAffected()
	if err != nil {
		return nil, err
	}
	if n == 0 {
		// Stale write: answer with what is stored. With nothing stored (the
		// progress was cleared since) there is no order left to keep, so it
		// applies like any other write.
		err := tx.QueryRowContext(ctx, `SELECT page, completed, read_at FROM read_progress WHERE user_id = ? AND book_id = ?`,
			uid, book.Id).Scan(&p.Page, &p.Completed, &p.ReadAt)
		if err == nil {
			return SetBookProgress200JSONResponse(p), nil
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return nil, err
		}
	}
	if _, err := tx.ExecContext(ctx, upsertProgress, uid, book.Id, p.Page, p.Completed, p.ReadAt); err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM progress_writers WHERE user_id = ? AND book_id = ? AND writer <> ? AND updated_at < ?`,
		uid, book.Id, writer, now.Add(-writerTTL).Format(time.RFC3339)); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	s.progressChanged(ctx, events.Progress{LibraryID: book.LibraryId, SeriesID: book.SeriesId, BookID: book.Id, Writer: writer})
	return SetBookProgress200JSONResponse(p), nil
}

func (s *server) ClearBookProgress(ctx context.Context, req ClearBookProgressRequestObject) (ClearBookProgressResponseObject, error) {
	book, ok, err := s.oneBook(ctx, req.BookId)
	if err != nil {
		return nil, err
	}
	if !ok {
		return ClearBookProgress404JSONResponse{notFound(ctx, "not_found.book")}, nil
	}
	if _, err := s.DB.ExecContext(ctx, `DELETE FROM read_progress WHERE user_id = ? AND book_id = ?`,
		currentUser(ctx).ID, req.BookId); err != nil {
		return nil, err
	}
	s.progressChanged(ctx, events.Progress{LibraryID: book.LibraryId, SeriesID: book.SeriesId, BookID: book.Id})
	return ClearBookProgress204Response{}, nil
}

func (s *server) MarkSeriesRead(ctx context.Context, req MarkSeriesReadRequestObject) (MarkSeriesReadResponseObject, error) {
	ok, err := s.visible(ctx, "series", req.SeriesId)
	if err != nil {
		return nil, err
	}
	if !ok {
		return MarkSeriesRead404JSONResponse{notFound(ctx, "not_found.series")}, nil
	}
	if err := s.markRead(ctx, "series_id", req.SeriesId, req.Body != nil && req.Body.Completed); err != nil {
		return nil, err
	}
	var libID string
	if err := s.DB.QueryRowContext(ctx, `SELECT library_id FROM series WHERE id = ?`, req.SeriesId).Scan(&libID); err == nil {
		s.progressChanged(ctx, events.Progress{LibraryID: libID, SeriesID: req.SeriesId})
	}
	return MarkSeriesRead204Response{}, nil
}

func (s *server) MarkLibraryRead(ctx context.Context, req MarkLibraryReadRequestObject) (MarkLibraryReadResponseObject, error) {
	cond, args := libScope(ctx, "l.id")
	var one int
	err := s.DB.QueryRowContext(ctx, `SELECT 1 FROM libraries l WHERE l.id = ? AND `+cond, append([]any{req.LibraryId}, args...)...).Scan(&one)
	if errors.Is(err, sql.ErrNoRows) {
		return MarkLibraryRead404JSONResponse{notFound(ctx, "not_found.library")}, nil
	}
	if err != nil {
		return nil, err
	}
	if err := s.markRead(ctx, "library_id", req.LibraryId, req.Body != nil && req.Body.Completed); err != nil {
		return nil, err
	}
	s.progressChanged(ctx, events.Progress{LibraryID: req.LibraryId})
	return MarkLibraryRead204Response{}, nil
}

// markRead marks every live book whose col (series_id or library_id) is id
// read, or clears the caller's progress on them. The caller checked access.
func (s *server) markRead(ctx context.Context, col, id string, completed bool) error {
	uid := currentUser(ctx).ID
	var err error
	if completed {
		// Read on the book's last page, or page 1 for a book with no pages.
		_, err = s.DB.ExecContext(ctx, `INSERT INTO read_progress (user_id, book_id, page, completed, read_at)
			SELECT ?, b.id, max(b.page_count, 1), 1, ? FROM books b WHERE b.`+col+` = ? AND b.deleted_at IS NULL
			ON CONFLICT(user_id, book_id) DO UPDATE SET page = excluded.page, completed = 1, read_at = excluded.read_at`,
			uid, time.Now().UTC().Format(time.RFC3339), id)
	} else {
		_, err = s.DB.ExecContext(ctx, `DELETE FROM read_progress WHERE user_id = ?
			AND book_id IN (SELECT id FROM books WHERE `+col+` = ?)`, uid, id)
	}
	return err
}

var defaultGlobalPrefs = GlobalReaderPrefs{
	Direction: GlobalReaderPrefsDirectionSeries,
	Spread:    GlobalReaderPrefsSpreadOff,
	Fit:       GlobalReaderPrefsFitScreen,
	Bg:        GlobalReaderPrefsBgBlack,
}

// visiblePrefs loads the caller's reader prefs of one scope, keeping only the
// targets (series or books, in table) that the caller can see.
func (s *server) visiblePrefs(ctx context.Context, scope, table string, dst map[string]ReaderPrefs) error {
	cond, args := libScope(ctx, "t.library_id")
	rows, err := s.DB.QueryContext(ctx, `SELECT rp.target, rp.prefs FROM reader_prefs rp
		WHERE rp.user_id = ? AND rp.scope = ? AND rp.target IN (SELECT t.id FROM `+table+` t WHERE t.deleted_at IS NULL AND `+cond+`)`,
		append([]any{currentUser(ctx).ID, scope}, args...)...)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var target, raw string
		if err := rows.Scan(&target, &raw); err != nil {
			return err
		}
		var p ReaderPrefs
		if err := json.Unmarshal([]byte(raw), &p); err != nil {
			return err
		}
		dst[target] = p
	}
	return rows.Err()
}

func (s *server) GetReaderPrefs(ctx context.Context, req GetReaderPrefsRequestObject) (GetReaderPrefsResponseObject, error) {
	out := ReaderPrefsAll{Global: defaultGlobalPrefs, Series: map[string]ReaderPrefs{}, Books: map[string]ReaderPrefs{}}
	var raw string
	err := s.DB.QueryRowContext(ctx, `SELECT prefs FROM reader_prefs WHERE user_id = ? AND scope = 'global' AND target = ''`,
		currentUser(ctx).ID).Scan(&raw)
	switch {
	case err == nil:
		if err := json.Unmarshal([]byte(raw), &out.Global); err != nil {
			return nil, err
		}
	case !errors.Is(err, sql.ErrNoRows):
		return nil, err
	}
	// The mobile profile (target 'mobile'), only once it has been saved.
	err = s.DB.QueryRowContext(ctx, `SELECT prefs FROM reader_prefs WHERE user_id = ? AND scope = 'global' AND target = 'mobile'`,
		currentUser(ctx).ID).Scan(&raw)
	switch {
	case err == nil:
		m := defaultGlobalPrefs
		if err := json.Unmarshal([]byte(raw), &m); err != nil {
			return nil, err
		}
		out.GlobalMobile = &m
	case !errors.Is(err, sql.ErrNoRows):
		return nil, err
	}
	if err := s.visiblePrefs(ctx, "series", "series", out.Series); err != nil {
		return nil, err
	}
	if err := s.visiblePrefs(ctx, "book", "books", out.Books); err != nil {
		return nil, err
	}
	return GetReaderPrefs200JSONResponse(out), nil
}

func (s *server) SetGlobalReaderPrefs(ctx context.Context, req SetGlobalReaderPrefsRequestObject) (SetGlobalReaderPrefsResponseObject, error) {
	b := req.Body
	if b == nil {
		return SetGlobalReaderPrefs400JSONResponse{badRequest(ctx, "bad_request.body_missing")}, nil
	}
	if !b.Direction.Valid() || !b.Spread.Valid() || !b.Fit.Valid() || !b.Bg.Valid() ||
		(b.TapTurn != nil && !b.TapTurn.Valid()) || (b.VolumeTurn != nil && !b.VolumeTurn.Valid()) {
		return SetGlobalReaderPrefs400JSONResponse{badRequest(ctx, "bad_request.reader_prefs")}, nil
	}
	target := ""
	if p := req.Params.Profile; p != nil {
		switch *p {
		case Mobile:
			target = "mobile"
		case Desktop:
		default:
			return SetGlobalReaderPrefs400JSONResponse{badRequest(ctx, "bad_request.profile")}, nil
		}
	}
	if err := s.putPrefs(ctx, "global", target, jsonText(b)); err != nil {
		return nil, err
	}
	return SetGlobalReaderPrefs204Response{}, nil
}

// putPrefs upserts one reader_prefs row for the caller.
func (s *server) putPrefs(ctx context.Context, scope, target, prefs string) error {
	_, err := s.DB.ExecContext(ctx, `INSERT INTO reader_prefs (user_id, scope, target, prefs) VALUES (?, ?, ?, ?)
		ON CONFLICT(user_id, scope, target) DO UPDATE SET prefs = excluded.prefs`,
		currentUser(ctx).ID, scope, target, prefs)
	return err
}

// checkPrefs reports whether a series or book override holds only known values.
func checkPrefs(b *ReaderPrefs) bool {
	return b != nil && b.Direction.Valid() && b.Spread.Valid() && b.Fit.Valid() && b.Bg.Valid()
}

func (s *server) SetSeriesReaderPrefs(ctx context.Context, req SetSeriesReaderPrefsRequestObject) (SetSeriesReaderPrefsResponseObject, error) {
	ok, err := s.visible(ctx, "series", req.SeriesId)
	if err != nil {
		return nil, err
	}
	if !ok {
		return SetSeriesReaderPrefs404JSONResponse{notFound(ctx, "not_found.series")}, nil
	}
	if !checkPrefs(req.Body) {
		return SetSeriesReaderPrefs400JSONResponse{badRequest(ctx, "bad_request.reader_prefs")}, nil
	}
	if err := s.putPrefs(ctx, "series", req.SeriesId, jsonText(req.Body)); err != nil {
		return nil, err
	}
	return SetSeriesReaderPrefs204Response{}, nil
}

func (s *server) DeleteSeriesReaderPrefs(ctx context.Context, req DeleteSeriesReaderPrefsRequestObject) (DeleteSeriesReaderPrefsResponseObject, error) {
	ok, err := s.visible(ctx, "series", req.SeriesId)
	if err != nil {
		return nil, err
	}
	if !ok {
		return DeleteSeriesReaderPrefs404JSONResponse{notFound(ctx, "not_found.series")}, nil
	}
	if _, err := s.DB.ExecContext(ctx, `DELETE FROM reader_prefs WHERE user_id = ? AND scope = 'series' AND target = ?`,
		currentUser(ctx).ID, req.SeriesId); err != nil {
		return nil, err
	}
	return DeleteSeriesReaderPrefs204Response{}, nil
}

func (s *server) SetBookReaderPrefs(ctx context.Context, req SetBookReaderPrefsRequestObject) (SetBookReaderPrefsResponseObject, error) {
	ok, err := s.visible(ctx, "books", req.BookId)
	if err != nil {
		return nil, err
	}
	if !ok {
		return SetBookReaderPrefs404JSONResponse{notFound(ctx, "not_found.book")}, nil
	}
	if !checkPrefs(req.Body) {
		return SetBookReaderPrefs400JSONResponse{badRequest(ctx, "bad_request.reader_prefs")}, nil
	}
	if err := s.putPrefs(ctx, "book", req.BookId, jsonText(req.Body)); err != nil {
		return nil, err
	}
	return SetBookReaderPrefs204Response{}, nil
}

func (s *server) DeleteBookReaderPrefs(ctx context.Context, req DeleteBookReaderPrefsRequestObject) (DeleteBookReaderPrefsResponseObject, error) {
	ok, err := s.visible(ctx, "books", req.BookId)
	if err != nil {
		return nil, err
	}
	if !ok {
		return DeleteBookReaderPrefs404JSONResponse{notFound(ctx, "not_found.book")}, nil
	}
	if _, err := s.DB.ExecContext(ctx, `DELETE FROM reader_prefs WHERE user_id = ? AND scope = 'book' AND target = ?`,
		currentUser(ctx).ID, req.BookId); err != nil {
		return nil, err
	}
	return DeleteBookReaderPrefs204Response{}, nil
}
