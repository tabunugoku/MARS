-- Default series listing orders by title_sort, then id (live rows only).
-- Per-library and global partial indexes let SQLite return paged slices in
-- index order without building a temporary B-tree.
CREATE INDEX series_library_title_sort ON series(library_id, title_sort, id) WHERE deleted_at IS NULL;
CREATE INDEX series_title_sort ON series(title_sort, id) WHERE deleted_at IS NULL;
