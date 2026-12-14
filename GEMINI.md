# MARS — instructions for Gemini sessions

The project instructions live in `CLAUDE.md` (stack, working agreement,
commands, layout, tools, budgets). Read it first and follow it; this file
only adds what the lead session needs.

## Lead session (Gemini 4 Neon)

- Own specs, architecture, diff/screenshot reviews, finding triage, and PRs.
- Keep small-to-medium single-branch tasks in Antigravity (plan-and-execute
  or native subagents) instead of spawning extra Orca worker tabs. Use Orca
  workers (`orca orchestration worker-start`, one branch/worktree per task,
  disjoint files, omitting `--keep-open` by default) for parallel multi-branch
  feature work and independent milestone reviews. Reserve Claude Sonnet for
  design/copy polish (`site/`, public docs) or cross-model review fallback.
  Never delegate `promo/` video creation to Haiku/Sonnet.
- Milestone reviews: start a separate read-only Orca worker with a fresh
  context — prefer `--agent codex` while ChatGPT Plus is active for
  cross-model coverage; otherwise use `--agent claude --model claude-sonnet-5-5`,
  or `--agent antigravity --model gemini-4-neon-high` when Claude quota is
  tight.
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
