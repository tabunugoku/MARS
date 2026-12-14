-- Per-library oneshot grouping options.
-- root_oneshots = 0 (default) groups root-level files into a single series
-- named after the library; root_oneshots = 1 treats each root file as its own
-- oneshot series. oneshot_dirs holds a JSON array of relative folder paths
-- whose files (recursively) are each treated as their own oneshot series.
ALTER TABLE libraries ADD COLUMN root_oneshots INTEGER NOT NULL DEFAULT 0;
ALTER TABLE libraries ADD COLUMN oneshot_dirs TEXT NOT NULL DEFAULT '[]';
