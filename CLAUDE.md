# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working in this repository.

## Project shape

Angui is a React workbench backed by a Rust API for access-controlled missing-person response coordination. The repository is in MVP development; treat the code, tests, and registered routes as the source of truth for what is implemented. Start with `README.md` and `docs/README.md`; use `CODEX.md` for the fuller repository-specific agent and safety constraints, and `CONTRIBUTING.md` for change and review requirements.

- `frontend/` is the React 19, TypeScript, Vite, HeroUI 3, Tailwind CSS 4 client. `frontend/src/App.tsx` defines routes and client-side role gates; authenticated workbench pages are rendered inside `AppShell`. Route gates improve navigation only—API authorization is enforced by the server.
- Frontend feature API modules in `frontend/src/api/` use the shared HTTP/SSE/blob transport in `client.ts`. `AuthProvider` in `frontend/src/auth/` restores the tab-scoped session from `sessionStorage`, fetches the current user, and clears the local session on expiry. Keep feature pages, API types, and tests aligned with the server contract.
- The Rust 2024 / Actix Web backend is at the repository root, not in a `backend/` directory. `src/api/` registers HTTP routes, authentication, request/response models, and errors; `src/application/services/` contains business workflows and transactional orchestration; `src/domain/` holds shared domain rules; `src/persistence/entities/` maps SeaORM records; `src/integrations/` adapts external services such as AI, maps, audio storage, and message delivery. `src/application/app_state.rs` assembles shared dependencies. Follow an existing route → service → persistence/integration path rather than putting business logic in handlers.
- `migration/` is a separate SeaORM migration crate. Rust migrations register execution order and load the reviewed SQL scripts under `migration/sql/{sqlite,postgres,mysql}/{up,down}`. Keep dialects aligned and never rewrite an already shared/executed migration; add a new numbered migration instead. The application does not migrate or bootstrap accounts on startup.
- `frontend/src/**/*.test.{ts,tsx}` are Vitest/Testing Library tests. `frontend/e2e/` contains Playwright browser tests; its harness starts isolated services and uses test fixtures. Rust unit and integration tests live alongside `src/` and under `tests/`.

## Common commands

Run these from the repository root unless noted. Install frontend dependencies with `npm install --prefix frontend`.

```sh
# Frontend
npm run dev:frontend
npm run lint:frontend
npm run build:frontend
npm --prefix frontend run test
npm --prefix frontend run test -- src/pages/AccessRequestPage.test.tsx
npm --prefix frontend run test -- src/pages/AccessRequestPage.test.tsx -t "test name pattern"

# One Playwright spec (the configured E2E harness starts its required services)
npm run test:e2e -- e2e/access-request-layout.spec.ts

# Rust backend
npm run format:backend
npm run check:backend
npm run test:backend

# Database (set DATABASE_URL first; local SQLite example)
# macOS/Linux shell:
export DATABASE_URL='sqlite://data/angui.db?mode=rwc'
npm run migrate:up
npm run migrate:status
npm run migrate:down
```

For a focused Rust test, use `cargo test --workspace --all-features --locked <test_name>`; omit the filter to run the full backend suite. Run the frontend by itself at `http://127.0.0.1:5173`; Vite proxies `/api` to `http://127.0.0.1:8080` by default (`VITE_API_PROXY_TARGET` overrides the proxy target). Backend development uses `npm run dev:backend` after explicitly preparing the database. See `README.md` for environment variables and explicit demo-account bootstrap requirements.

## Product and data boundaries

- Preserve the existing green brand palette and design tokens; do not introduce a new color system for a page redesign.
- Use synthetic or sufficiently de-identified fixtures. Do not use real case, location, health, account, or conversation data in tests or screenshots.
- Authorization and field visibility belong on the server; a hidden frontend control is not a permission boundary. Global capabilities do not grant case membership.
- AI output is a reviewable draft, never an automatically confirmed fact, public update, or task dispatch. Keep external-service failure paths explicit and safe.
- Do not describe planned or partially implemented features as production-ready; verify them against registered routes, tests, and current product/security docs.
