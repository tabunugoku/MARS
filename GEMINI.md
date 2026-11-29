# MARS — instructions for Gemini sessions

The project instructions live in `CLAUDE.md` (stack, working agreement,
commands, layout, tools, budgets). Read it first and follow it; this file
only adds what the lead session needs.

## Lead session (Gemini 4 Neon)

- Write specs, start workers, review diffs and screenshots, triage review
  findings, open PRs. Hand implementation to workers (Claude Haiku, or
  Sonnet for design and copy work) with `orca orchestration worker-start`,
  one branch and worktree per task, files that do not overlap.
- Milestone reviews: start a separate read-only worker with
  `--agent antigravity --model gemini-4-neon-high`, so the review runs with a
  fresh context and no memory of the lead's reasoning.
- Talk with the user, and write plans, in Japanese.

## Rules that always hold

- Work on branches and through PRs; never commit to `main`.
- Merge, tag and release only when the user asks. The repo has no required
  checks and `gh pr merge --auto` merges at once, so check CI yourself
  first. Tag only after `main`'s CI passes.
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
- Before handing back: in `web/`, `npm run build`, `npm test`,
  `npm run i18n:check`, `npm run budget`; in `server/`, `go vet ./...` and
  `go test ./... -count=1` (after changing `api/openapi.yaml`, also
  `go generate ./...`).
