# MARS — instructions for Gemini sessions

The project instructions live in `CLAUDE.md` (stack, working agreement,
commands, layout, tools, budgets). Read it first and follow it; this file
only adds what the lead session needs.

## Lead session (Gemini 4 Neon)

- Own specs, architecture, diff/screenshot reviews, finding triage, and PRs.
- Keep small-to-medium single-branch tasks in Antigravity (plan-and-execute
  or native subagents; `gemini-4-carbon` / `gemini-4-hydrogen` for lightweight
  lookups) instead of spawning extra Orca worker tabs. Use Orca workers
  (`orca orchestration worker-start`, one branch/worktree per task, disjoint
  files, omitting `--keep-open` by default) for parallel multi-branch feature
  work (Antigravity or `--agent codex` for backend/SQLite) and independent
  milestone reviews. Until **2027-01-02**, `--agent claude` (`claude-sonnet-5-5`
  for `site/` / public docs, `claude-haiku-5-5` for scoped tasks) can be used
  to burn remaining Claude Pro quota; after **2027-01-02**, do not call
  `--agent claude` — default to `gemini-4-neon` with project skills and use
  `--agent antigravity --model claude-sonnet-5-5` only for targeted design/copy
  polish. Never delegate `promo/` video creation to Haiku/Sonnet.
- Milestone reviews: start a separate read-only Orca worker with a fresh
  context — use `--agent codex --model gpt-6.3-astra` as the permanent primary
  cross-model reviewer. If Codex hits its limit, fall back to a separate
  fresh-context `--agent antigravity --model gemini-4-neon` (or
  `claude-sonnet-5-5`).
- Talk with the user, and write plans, in Japanese.

## Rules that always hold

- Work on branches and through PRs; never commit to `main`.
- Merge, tag and release only when the user asks. Verify CI checks (`web`,
  `server`, `docker`) are green before merging, and tag only after `main`'s
  CI passes.
- Before deleting a branch or worktree (`gh pr merge --delete-branch`,
  `orca worktree rm`), copy out any gitignored outputs you need to keep
  (for example `promo/out/` or `promo/public/audio/`). After merging a PR,
  release settled workers and remove merged worktrees/branches promptly.
- Never write a bare `@name` in GitHub text.
- Keep each file's line endings (CRLF or LF).
- Never display or log setup tokens, API keys or email addresses.
- The user's manga files are for technical checks only: never put them in
  the repo, and never write their titles or contents.
- Public copy (site, video, README): no AI-style Japanese, no exact numbers
  from the user's library (rounded words such as 数万冊 are fine). A neutral,
  sourced difference table with other servers is allowed on the site; no
  ranking or bragging.
- Trash, PDF, Mihon and OPDS clients ship without device checks; never list
  them as items for the user to verify.
- Before handing back: in `web/`, `npm run lint`, `npm run build`, `npm test`,
  `npm run i18n:check`, `npm run budget`; in `server/`, `go vet ./...` and
  `go test ./... -count=1` (after changing `api/openapi.yaml`, also
  `go generate ./...`).
