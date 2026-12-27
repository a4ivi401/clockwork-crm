# Clockwork CRM

Personal time-tracking CRM: projects (clients) → stages → tasks → subtasks, a timer on subtasks,
md artifacts linked as a graph per task, and xlsx invoice export ("Звіт про виконані роботи") with export history.
UI languages: Russian (source), Ukrainian, English. Report language is chosen per export (uk default).

## Layout

- `backend/` — Node 24, TypeScript, Express 5, PostgreSQL (`pg`, raw SQL), zod validation.
- `frontend/` — React 19 + Vite 8 + Tailwind v4 + HeroUI v3 SPA (design source: `design/clockwork.pen`).
- `caddy/` — Caddyfile + Dockerfile that builds the SPA and serves it, proxying `/api/*` to the backend.
- `docker-compose.yml` — caddy + backend + db (prod). `docker-compose.dev.yml` — only Postgres on :5433 for local dev.
- Caddy modes (env): `TLS_MODE=auto|cloudflare` (Origin cert from `./certs`), `PROXY_MODE=direct|edge` (where the real
  client IP comes from — matters for the per-IP login lockout). `docker-compose.edge.yml` runs behind another proxy
  on the shared `edge` network, no published ports.

## Commands

```bash
docker compose --env-file backend/.env -f docker-compose.dev.yml up -d   # dev Postgres
cd backend && npm run dev                              # API on :3000 (reads backend/.env)
cd backend && npm run typecheck
cd backend && npm run user:dev -- create <login> --name "Имя"   # master utility (no self-signup)
cd frontend && npm run dev                             # SPA on :5173, proxies /api → :3000
cd frontend && npx tsc -b --noEmit && npm run build

# production
cp .env.example .env && docker compose up -d --build
docker compose exec backend node dist/cli/user.js create <login> --name "Имя"
docker compose exec backend node dist/cli/user.js passwd|list|delete ...
```

Migrations (`backend/src/migrations/NNN_*.sql`) run automatically on API start and on `user create`.
Add new ones as new numbered files; never edit an applied migration.

## Backend architecture (OOP, layered)

`src/app/Container.ts` is the composition root — the only place concrete classes are instantiated;
everything else receives dependencies through constructors.

Per module (`src/modules/<name>/`): `*Repository` (SQL only, maps rows to camelCase via `AS "camelCase"`)
→ `*Service` (use-cases, ownership checks) → `*Controller` (extends `core/http/BaseController`, zod-validates input,
routes return values → JSON; `undefined` → 204).

Rules that are easy to break:
- Every service method touching a resource calls `AccessGuard.assert(resource, id, userId)` first. It answers 404 for
  foreign ids. Moving an item to another parent must also check the target (see `WorkItemService.assertSameProject`).
- Errors: throw `AppError` subclasses from `core/errors` with a message key from `core/i18n/messages.ts` (ru/uk/en);
  the error handler renders it in the request's `Accept-Language` (the SPA sends the UI language). No literal text.
- At most one running timer per user (partial unique index); `TimerService.start` closes the previous one in a transaction.
- Time is aggregated on subtasks and rolled up in `ProjectTree` (pure, no DB). Task progress = done/total subtasks,
  or the task's own `isDone` if it has none; stage/project progress = mean of task progress.
- Reports: `ReportBuilder` groups closed time entries by local date (`APP_TIMEZONE`, default Europe/Kyiv).
  The whole report is stored as a JSONB `snapshot` in `exports`; `XlsxReportRenderer` always re-renders from the
  snapshot, so history never changes when tasks are edited later. Cell texts per language live in `ReportLabels.ts`
  (mirrored by `frontend/src/i18n/report.ts` for the preview); snapshots without `language` are Ukrainian. Keep the xlsx cell layout in sync with the
  user's template (header B3–B9, totals B11–B13 with formulas, table header row 16, data from row 17).
- zod 4 applies `.default()` even inside `.partial()`. Never build a PATCH schema as `CreateSchema.partial()` when the
  create schema has defaults — it silently resets untouched columns. Keep a defaults-free `*Fields` object, `extend` it
  with defaults for create, and use `Fields.partial()` for patch (see `ProjectController`, `ArtifactController`).
- `PATCH /time-entries/:id {endedAt: null}` resumes a stopped entry (used by the timer-switch undo); 409 if another runs.
- Artifact files: an artifact may carry one uploaded file (`file_*` columns; `content` then holds notes).
  `ArtifactFileStore` writes to `UPLOAD_DIR/artifacts/<uuid><ext>` (limit `MAX_UPLOAD_MB`). They are served only by
  `GET /artifacts/:id/file` after the ownership check — `/api/uploads` statically serves `avatars/` only, keep it so.
  Inline only for the whitelist in `ArtifactFileStore` (pdf, raster images, mp4/webm, audio, text/plain; mirrored by
  `previewKind` in the SPA); everything else goes out as `application/octet-stream` attachment, so uploaded HTML/SVG
  never runs on our origin. Deleting an artifact deletes its file; files orphaned by task/project cascades are swept on
  start and every 6 h (only files older than 1 h). The SPA previews PDFs via a `blob:` URL because Caddy sends
  `X-Frame-Options: DENY`.
- `GET /api/search?q=` powers ⌘K (subtasks — recent first when q is empty — plus projects and artifacts).
- MCP (`modules/mcp`): `/api/mcp` is mounted before the cookie auth and authenticates personal access tokens
  (`cw_pat_…`, stored as sha256; managed at `/api/mcp-tokens`, the `/mcp` page and `cli/token.ts`). Tools are
  registered per scope in `tools/*.ts`, call the same services as REST and wrap bodies in `run()` (`createRunner`),
  which hides unexpected errors from the client and logs them. Keep tool lists in `frontend/src/features/mcp/scopes.ts`
  in sync. Tests: `npm test`; `TEST_DATABASE_URL=… npm run test:integration` (use a separate database).
- OAuth for Claude connectors (`modules/oauth`): discovery at `/.well-known/oauth-*` (proxied by Caddy and Vite),
  anonymous registration + token endpoint under `/api/oauth`, consent page `/oauth/authorize` in the SPA (cookie auth).
  A grant is an `api_tokens` row, so revoking works the same. Redirect URIs are limited to Claude (`redirectUris.ts`).
  OAuth/MCP URLs come from `PUBLIC_URL`; without it, production derives them only for `SITE_ADDRESS` hosts and localhost (421 otherwise).
- UAH rate comes from the NBU API (`NbuExchangeRateProvider`) and is overridable per export.
- Auth: bcrypt + JWT in an httpOnly cookie `cw_session`; its `jti` is a `sessions` row, deleted on logout and (all but the
  current one) on password change via `UserRepository.changePassword`. Brute-force protection is `LoginThrottle` (table
  `login_throttle`, survives restarts): 15 failures per IP → 15-min lock, each further failure re-locks. The login itself
  locks only after 300 failures across many IPs, so one client can't lock a user out. Attempts are counted before bcrypt
  (`reserve`) and taken back on success — keep it that way, or parallel requests bypass the limit;
  responds 429 + `Retry-After` and `details.retryAfterSec` (the login form shows a countdown).

## Design

`design/clockwork.pen` (Pencil): screens 01–08, interaction states 09–18 (menus, modals, ⌘K, popovers),
component states sheet 19, empty states 20–21, reusable `Top Bar`. Behaviour not visible in mockups (keys, timings,
undo, timer rules) is in `design/INTERACTIONS.md` — follow it when building the frontend. Tokens: warm-neutral bg `#F7F6F3`, ink `#1B1B1F`,
single accent `#D9531E` reserved for the running timer, fonts Onest + JetBrains Mono (numbers/time). Minimal: lists over
card grids, no gradients/emoji. Before editing via Pencil MCP, confirm the active editor URI is this file.

## Frontend architecture

- `src/api/` — `client.ts` (fetch wrapper, `ApiError` with `retryAfterSec`, global 401 → redirect to /login),
  `types.ts` (mirrors backend DTOs), `keys.ts` (all query keys), `hooks.ts` (TanStack Query hooks per resource; mutations
  that change hours/progress invalidate projects + project trees + tasks + timer + time entries).
- `src/features/<area>/` — pages and their pieces; `components/` — shared UI (AppModal, ConfirmDialog, InlineEdit,
  InlineAdd, DateRangePicker, …); `lib/` — formatting (locale-aware via `intlLocale()`), optimistic progress (`progress.ts`, mirrors `ProjectTree`).
- Timer: `TimerProvider` holds the running entry from `GET /timer`; elapsed time is derived from `startedAt` and ticks only
  inside leaf components (`ElapsedClock`, `useElapsed`) so pages don't re-render every second.
- Deletes use `lib/undoableDelete.ts` (hide now, send DELETE after the 5 s «Вернуть» toast); project delete uses
  `ConfirmDialog` with typed name instead.
- HeroUI v3 is compound-component based (`Modal.Backdrop > Container > Dialog`, `Dropdown.Popover > Menu > Item`);
  docs are bundled in `node_modules/@heroui/react/docs/`. Overlays only open from `Dropdown.Trigger` /
  `Popover.Trigger` or a HeroUI `Button` — a plain `<button>` child does nothing. `Switch` is inert without
  `Switch.Content` (that is the clickable `SwitchButton`). Theme tokens are mapped in `src/index.css` (HeroUI vars +
  Tailwind `@theme` colors `canvas/card/wash/line/ink/ink-2/ink-3/timer/ok`). Accent `timer` only for running timer,
  errors and destructive actions. Numbers/times use the `.num` class (JetBrains Mono, tabular).
- i18n (`src/i18n`): keys are the Russian strings — wrap UI text in `t('…')` (placeholders `{name}`), add the key to
  `en.ts` + `uk.ts` (tsc fails on a missing one), plurals via `tn(n, 'project'|'task')`. Language lives in
  localStorage `cw.locale` and `users.locale`; changing it reloads the page, so `t()` at module level is fine.
- Mobile (< `md`): top-bar nav moves to `BottomNav` (fixed tab bar + ⌘K «Поиск»), main gets bottom padding for it and
  safe-area insets. Controls revealed by `group-hover` must also get a `pointer-coarse:` variant (touch has no hover);
  touch targets ≥ 36px; fields are forced to 16px on coarse pointers (iOS focus zoom). The task page stacks
  subtasks → graph (65dvh) and the artifact editor becomes a full-screen sheet. Check new screens at 375px width.
- The task page (`features/task`, React Flow graph + CodeMirror editor) is lazy-loaded. Artifact text autosaves 1 s
  after the last edit (and on switch/close/⌘S).
- PWA: `public/manifest.webmanifest`, apple meta in `index.html`, `public/sw.js` (registered in prod only; network-first
  `index.html` with a 3 s fallback to cache, cache-first `/assets/*`, never `/api`; Caddy serves sw/manifest `no-cache`).
  All downloads go through `lib/download.ts` (`download()` / `onDownloadClick()`): in the iOS Home Screen app
  `<a download>` fails silently and new windows have no session cookie, so files are fetched and passed to the share
  sheet. Don't add plain `window.open`/`target="_blank"` to API URLs.
- Docker: the root `.dockerignore` keeps host `node_modules` out of the caddy build context — don't remove it.
