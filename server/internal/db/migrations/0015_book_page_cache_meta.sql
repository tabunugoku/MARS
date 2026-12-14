-- Persisted page-cache metadata populated atomically by book analysis so warm
-- cached page reads can validate cache keys without loading every page row or
-- probing nested CBZ archives. Existing rows default to '' / 0 and fall back
-- to the legacy path until re-analyzed.
ALTER TABLE books ADD COLUMN pages_digest TEXT NOT NULL DEFAULT '';
ALTER TABLE books ADD COLUMN random_access INTEGER NOT NULL DEFAULT 0;
ALTER TABLE books ADD COLUMN has_drawn_pages INTEGER NOT NULL DEFAULT 0;
