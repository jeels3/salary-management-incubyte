# ACME HR frontend

React, strict TypeScript and Vite frontend for FR-09 registration and login. Uses React Router, Zod, ESLint and Playwright. Frontend verification uses browser tests; unit and component tests were removed at the user's request. No compensation screens are implemented yet.

## Project structure

```text
frontend/
  src/
    app/                    Application routes and composition
    features/auth/
      api/                  Typed API client and safe errors
      components/           Registration and login form
      pages/                Public auth screens and protected account workspace
      schemas/              Input and API response validation
      state/                In-memory session provider and context
    shared/components/      Branding and page layout
    styles/                 Responsive styles
  tests/e2e/                Real-browser authentication workflow
```

Browser tests live in `tests/e2e/`. Build, lint, TypeScript and browser configuration live in the frontend root.

## Shared API client

All eight feature API modules use `createApiClient` from `src/shared/api/api-client.ts`. It returns a generic `request<T>(path, responseSchema, options)` function whose result is validated with the supplied Zod schema. The client handles cookie credentials, disabled caching, JSON content headers, response parsing, empty 204 responses and safe network/HTTP/response-validation errors.

Feature modules own endpoint paths, query parameters, serialized request bodies, response schemas and user-facing error messages. Each supplies its existing error factory so pages retain feature-specific `instanceof` and HTTP-status checks. Fetch remains injectable. This client serves the application's JSON endpoints.

`tests/e2e/api-client.spec.ts` exercises invalid response schemas, malformed JSON, network failures, safe fallback messages, unauthorized responses, login request normalization and empty logout responses through the browser. Existing workflow tests exercise successful requests across all features.

## Local development

Use Node.js 22.12+, 24 or 26+. Start the backend on port 3000 using the repository README, then run in a second terminal:

```powershell
Set-Location frontend
npm ci
npm run dev
```

Open http://127.0.0.1:5173. Public screens are `/login` and `/register`; `/workspace` requires a session. The development proxy forwards `/api/*` to the backend with `/api` removed. Both ports must be free for browser tests; Playwright starts and stops its own frontend/backend servers.

Registration confirms the password, creates an account and returns to login. Login verifies the account through `/auth/me`. Sessions live only in memory, expire at the backend's eight-hour timestamp and are cleared on successful logout. Refresh requires login again. Passwords and tokens are not saved in browser storage. Logout failures leave the workspace available for retry.

## Checks

```powershell
npm run typecheck
npm run lint
npm run build
```

Run browser tests against a dedicated migrated local database containing only synthetic data. With PostgreSQL running, create `acme_salary_e2e` once, if it does not already exist:

```powershell
docker compose exec -T db psql -U acme -d postgres -c "CREATE DATABASE acme_salary_e2e;"
```

From `backend`, migrate that database:

```powershell
$env:DATABASE_URL = 'postgresql://acme:acme_local_dev@127.0.0.1:55432/acme_salary_e2e'
npm run db:migrate
```

Then from `frontend`:

```powershell
$env:E2E_DATABASE_URL = 'postgresql://acme:acme_local_dev@127.0.0.1:55432/acme_salary_e2e'
npm run test:e2e
```

The browser configuration uses installed Google Chrome in headless mode, with desktop and mobile emulation. Tests create unique `ui-...@example.test` accounts, which remain in the dedicated local test database. Screenshots are written under ignored `test-results/`. No real employee data is used.

## Production delivery

`npm run build` writes static assets to `dist/`. Production hosting must serve `index.html` for frontend routes and proxy `/api/*` to the backend, stripping `/api`, over HTTPS. The Vite development proxy is not a production server. No deployment is included in this change. See [verification notes](../docs/features/frontend-authentication.md).
