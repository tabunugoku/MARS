# MARS

A lightweight, self-hosted comic/manga server (Komga-class features, no Java).
"MARS: A Reading Server" — tagline "Your manga. Your server. Your universe."
(English in both languages).
Backend: Go + SQLite (`server/`, contract in `api/openapi.yaml`). Frontend: React 19 + Vite +
Tailwind v4 + shadcn with the Fluid Functionalism registry (`web/`).

Current phase: **v1.0.0** (2026-11-30; previews v0.1.0–v0.1.4 from 2026-11-14 to 2026-11-23, after the first 1.0.0 was withdrawn on 2026-11-14 for large-library OOM and SQLITE_BUSY).
Distribution: `Dockerfile` (distroless/static), CI builds and smoke-tests the
image, `release.yml` publishes amd64/arm64 images to GHCR on a `v*` tag; the
site in `site/` deploys to GitHub Pages (`pages.yml`). Next: the phases in
`docs/roadmap.md`; feature decisions in `docs/dev/features.md`. Every API operation is classified in
`server/internal/httpapi/access.go` (`opAccess`); an unlisted one is refused,
and series/books are read only through the builders in `query.go`.
The server listens on all interfaces (`MARS_HOST` narrows it); a first
start prints a one-time setup token and writes it to `DATA/setup-token`;
the web app's /login page shows the setup form until an admin exists.
Reader progress writes carry a per-reader `writer` and `seq`; the server
ignores a stale one. `web/` talks to the Go API through
`web/src/api/real.ts`. The app is an installable PWA
(`web/public/manifest.webmanifest`, `web/public/sw.js`): the worker caches the
app shell only and must never touch `/api`. On touch screens every control
answers to 44 px (`.touch-hit` in `styles/tokens.css`). The invented sample data in `web/src/mock/` loads only
when `VITE_API=mock` (`npm run dev:mock`) and never ships in a normal build.
The interface is Japanese and English (`docs/dev/i18n.md`): every UI string lives
in a `defineMessages` block (ja and en) next to its code, server errors carry
a `code` and a message in the request's `Accept-Language`, and
`npm run i18n:check` (CI) fails on Japanese left outside a `ja:` block.

## Working agreement

- **Gemini 4 Neon** (lead session, Antigravity `agy`, `--agent antigravity --model gemini-4-neon`)
  owns architecture, design tokens, shared components, the reader's interaction
  model, screen specs (`docs/dev/screens/`), integration, triage and PRs.
- **Implementation**: routine Go/React/test work runs in Antigravity (the
  lead's plan-and-execute flow or native subagents for single-branch tasks;
  lighter `gemini-4-carbon` / `gemini-4-hydrogen` for routine exploration;
  Orca workers for parallel multi-branch work). Heavy parallel backend/SQLite
  work may also be dispatched to **Codex** (`--agent codex --model gpt-6.3-astra`
  or `gpt-6.2-sol`). Every UI task reads `.claude/skills/mars-design/SKILL.md`
  first and follows it (also exposed to Antigravity via `.agents/skills.json`).
  Until **2027-01-02** (while Claude Pro remains active), `--agent claude`
  (`claude-sonnet-5-5` for `site/` / public copy polish, `claude-haiku-5-5` for
  well-scoped tasks) may be used to consume remaining quota; after
  **2027-01-02**, retire `--agent claude` and use `gemini-4-neon` plus project
  skills by default, reserving `--agent antigravity --model claude-sonnet-5-5`
  for occasional spot use when Claude design/copy judgement is specifically
  needed. The promo video (`promo/`) stays with Gemini 4 Neon (no Haiku/Sonnet).
- **Adversarial reviews** at milestones run in a separate read-only Orca
  worker with a fresh context: **Codex** (`--agent codex --model gpt-6.3-astra`)
  is the permanent primary cross-model reviewer. If Codex quota is exhausted,
  fall back to a separate fresh-context Antigravity worker
  (`--agent antigravity --model gemini-4-neon` or `claude-sonnet-5-5`).
  The lead triages findings and coordinates fixes.

## Commands (run in `web/`)

- `npm run dev` — dev server on http://localhost:5173; `/api` is proxied to
  the Go server on :25600 (`MARS_DEV=1 go run ./cmd/mars` in `server/`)
- `npm run dev:mock` — the same UI on invented data, no Go server needed
- `npm run build:embed` — production build copied into the Go binary's
  `server/internal/webui/dist`
- `npm run build` — typecheck + production build (must pass before handing back)
- `npm run localize:fluid` — rerun after any `shadcn add --overwrite`: swaps
  the few hard-coded English strings in `components/ui/` for Japanese
- `npm run budget` — production build plus the JS budget check below; exits 1
  when over

## Layout

- `web/src/api/` — types generated from the contract (`npm run api:types`),
  the fetch client (`real.ts`), the mock client (`mock.ts`, dev only)
- `web/src/mock/` — invented sample data (no real works)
- `web/src/components/ui/` — Fluid/shadcn components (don't edit; wrap)
- `web/src/components/shell/` — sidebar, topbar, bottom tabs, theme
- `web/src/components/media/` — Cover, cards, grids, shelves, skeletons
- `web/src/routes/` — one file (or folder) per screen, lazy-loaded
- `web/src/styles/tokens.css` — MARS colour tokens over the Fluid theme
- `docs/dev/features.md` — Komga feature inventory and adoption decisions
- `docs/` — user docs: Japanese original `name.ja.md`, English translation
  `name.md`; change both in the same PR. Japanese public text goes through
  the `natural-japanese` and `yomiyasu` skills. `docs/dev/` is internal.
- `site/` — official website (static, en + `ja/`); links to docs on GitHub
- `promo/` — Remotion promo video (audio and captures are gitignored)

## Tools

- Icons: Keyline (`@keyline-icons/react`). For missing glyphs use the
  project MCP server `iconmcp` (`.mcp.json`).
- Fluid's icon slots: `lucide-react` is aliased to a blank stub
  (`src/lib/lucide-stub.ts`), so only the slots mapped in `src/lib/icons.ts`
  draw anything. After installing a Fluid component, grep it for
  `useIcons()` and map each slot it reads to Keyline. An unmapped slot draws
  an empty box and warns `[icons]` in the dev console.
- Skills in this repo: `mars-design`, `shadcn`,
  `vercel-react-best-practices`, `web-design-guidelines`.
- Initial JS budget: 260 KB gzip for everything loaded before the first
  screen (the entry chunk and its static imports: React, router, motion,
  Fluid shell), not just the `index-*.js` chunk. Screens are lazy chunks;
  keep each under 30 KB gzip. `npm run budget` checks both.
