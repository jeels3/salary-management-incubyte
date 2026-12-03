# Frontend authentication

## Stable authentication callbacks, 2026-12-03

User request: "Implement first improvement point", referring to stable authentication callbacks and a memoized context value. This is a frontend maintainability/performance change supporting FR-09, BR-64/BR-69 and AC-09.1 through AC-09.5. Authentication policies are unchanged.

`AuthProvider` now uses `useCallback` for `signIn` (dependent on the API), `signOut` (dependent on API and session) and `expireSession` (no changing dependencies). Its context value uses `useMemo` with every state value and callback included. Real session/API changes continue to propagate. Keeping `signOut` dependent on session preserves its existing unauthenticated no-op and authenticated logout behavior.

Added a browser-only app-shell fixture and `tests/e2e/auth-provider.spec.ts`. The fixture renders the real application and allows an unrelated parent render. With a fixed clock and intercepted synthetic responses, the RED run observed two employee-directory requests instead of the expected one after the shell refreshed. After the fix, the request count remains one on desktop and mobile. The first GREEN attempt passed the request-count assertion but failed a secondary assertion for an employee heading absent from the current layout; corrected that locator to the existing employee-directory region. ESLint also identified a missing component export in the fixture; exported the fixture component without changing lint rules.

Verification commands from `frontend`:

- `node node_modules/@playwright/test/cli.js test tests/e2e/auth-provider.spec.ts --project=desktop`: expected RED failure before implementation.
- `node node_modules/@playwright/test/cli.js test tests/e2e/auth-provider.spec.ts tests/e2e/api-client.spec.ts`: 18 passed across desktop and mobile, including unauthorized-session handling and logout. Used `E2E_REUSE_SERVER=1`; all API responses in these specs are intercepted synthetic fixtures.
- `node node_modules/@playwright/test/cli.js test tests/e2e/authentication.spec.ts --config .verification-auth.playwright.config.ts`: two passed against the real backend and dedicated `acme_salary_e2e` database. Temporary test configs used ports 3001/5174 to leave development servers untouched and were removed after verification. The retained normal configuration runs this spec with ports 3000/5173 available and `E2E_DATABASE_URL` configured.
- `npm run typecheck`, `npm run lint` and `npm run build`: passed after fixing the fixture export.

Changed production code is limited to `AuthProvider.tsx`; other changes are the browser spec, its HTML/TSX fixture and this record. No dependencies or backend/database code changed. Backend unit and repository integration suites were not rerun; the real authentication browser workflow exercised backend/database integration. No general load-performance improvement is claimed beyond the demonstrated removal of the redundant request. Human review remains pending.

## Shared frontend API client, 2026-12-02

The user requested a common frontend API method and then authorized implementation: "Implement this generic component functionality". Extracted the repeated request logic from authentication, employees, salary components, salary templates, salary structures, payroll, FX and analytics into `frontend/src/shared/api/api-client.ts`. This supports maintainability across FR-01 through FR-09, preserving BR-64/BR-69 and AC-09.1 through AC-09.5 session behavior and the subsequent approved cookie-persistence update below.

Chose a small function returning a typed `request<T>()`, using existing fetch and Zod dependencies. Feature modules retain endpoint/query/body construction, schemas, error classes and messages. A new dependency or base-class hierarchy was unnecessary. Cookie credentials and `cache: "no-store"` are centralized. Invalid success responses, including malformed JSON, now consistently produce a safe `UNEXPECTED_RESPONSE` error with status 502. Server messages are not displayed; HTTP status is preserved for unauthorized-response handling. Logout still accepts an empty 204 response. This helper is for the current JSON endpoints.

TDD evidence: wrote the payroll invalid-success browser scenario first. `node node_modules/@playwright/test/cli.js test tests/e2e/api-client.spec.ts --project=desktop` failed on the expected message assertion (generic fallback instead of the response-validation message). After introducing the helper and migrating payroll, the same test passed. Migrated the remaining modules and added browser regression scenarios for malformed JSON, network errors, unknown server errors, non-JSON 401 responses, normalized login JSON and 204 logout. Test sessions use an explicit browser clock and synthetic account.

Verification:

- `npm run typecheck`, `npm run lint` and `npm run build`: passed.
- `node node_modules/@playwright/test/cli.js test tests/e2e/api-client.spec.ts`: 16 passed across desktop/mobile, using intercepted synthetic responses.
- `node node_modules/@playwright/test/cli.js test --config .verification-api-client.playwright.config.ts`: 32 passed across desktop/mobile in 1.6 minutes, including all existing real backend/PostgreSQL workflow tests. Used `E2E_DATABASE_URL` for the dedicated `acme_salary_e2e` database. Temporary Playwright/Vite configs ran servers on 3001/5174 because the development servers occupied 3000/5173; those configs were removed afterward. With the normal ports available, the retained suite runs using `npm run test:e2e` and the documented test-database environment variable.
- Playwright initially encountered the occupied default port and sandbox `spawn EPERM`; no assertions ran in those attempts. Browser runs succeeded with the required process permission. The initial temporary configuration merged rather than replaced the default server list; corrected it before the successful full run.

Changed files are the shared client, eight feature API modules, the authentication error-message module, the browser regression spec, this verification record and `frontend/README.md`. Backend code, database schema and dependencies are unchanged. Backend unit/repository integration suites were not rerun for this frontend refactor; the full browser suite exercised backend/database integration. Human review remains pending. Existing PostgreSQL driver concurrency deprecation warnings appeared during the full browser run.

Implementation requested: create the React frontend project and folder structure, then implement registration and login against the existing backend. Follow FR-09, BR-64 through BR-69 and AC-09.1 through AC-09.8. No payroll or employee features are added in this slice.

Status: frontend setup and registration/login/logout/expiry UI are implemented and verified locally. Deployment remains pending.

## Structure and decisions

Use React with strict TypeScript and Vite. Keep application routing and composition in `frontend/src/app`, authentication API calls, state, validation and screens in `frontend/src/features/auth`, shared visual components in `frontend/src/shared` and global styles in `frontend/src/styles`. Browser tests live in `frontend/tests/e2e`. The user subsequently approved removing frontend unit and component tests; Playwright is the frontend behaviour-verification tool.

The browser calls `/api/auth/*`. The Vite development proxy forwards `/api` to the local backend on port 3000 and removes the prefix. A production reverse proxy must provide the same mapping; no broad CORS access is introduced.

Public routes are `/login` and `/register`. Registration validates the approved password policy and password confirmation, creates the account and takes the user to login with a success message. It does not automatically create a session. Login establishes the backend's eight-hour session and opens a protected account workspace. This screen shows the signed-in email and session expiry, with logout; it does not pretend compensation features are implemented.

Session tokens remain in React memory, never local storage, session storage or URLs. Reloading the page requires login again. The UI returns to login at expiry and handles server-rejected sessions. Logout calls the backend before clearing the local session; a failed logout leaves the session available for retry. Forms provide associated labels, field errors, pending states and accessible error/status messages. No credentials are logged.

## Cookie-based session persistence update

At the user's request, authentication now persists across page refreshes via a server-managed `HttpOnly`, `SameSite=Lax`, `Path=/` cookie (`acme_session`) with an eight-hour `Max-Age` and no sliding renewal (`BR-69`):

- `POST /api/auth/login` sets the `acme_session` `HttpOnly` cookie on the response.
- `AuthProvider` calls `GET /api/auth/session` on startup (waiting on `isLoading` before redirecting) to restore `{ account, expiresAt }` into React state without storing any token in JavaScript memory, `localStorage`, or `sessionStorage`.
- All frontend API clients send `credentials: "same-origin"` instead of `Authorization: Bearer` headers.
- `POST /api/auth/logout` revokes the backend session and clears the `acme_session` cookie.

## Verification plan

Use incremental RED/GREEN cycles for request validation, API errors, registration-to-login navigation, login-to-protected-workspace navigation, invalid credentials, duplicate accounts, logout and expiry. Use a real browser against the local backend/PostgreSQL for the critical registration/login/logout flow. Record actual commands and results after execution. Visual checks include narrow-screen layout and keyboard access. No deployment is authorized by this repository implementation task.

Following the user's test-scope change, keep new frontend behaviour tests in Playwright. Backend unit/API/integration tests remain required. The initial Vitest results below are historical evidence, not a current frontend test command. Removing the component suite also removes its dedicated automatic-expiry, logout-retry and request-failure checks; the retained browser suite covers the main registration/login/logout flow.

## Verification on 2026-12-02

The API client, registration flow, login workspace, logout and expiry were developed incrementally with failing tests before their implementations. Initial missing-module failures did not execute assertions. The duplicate-registration error test first failed with a raw validation error; the client now maps it safely. Login initially stayed on the form; it now opens a verified account workspace. Logout initially had no button; it now revokes the session. The first expiry harness timed out due to typing-helper/fake-timer interaction; direct form events fixed the harness, after which an assertion confirmed expiry was missing before it was implemented. A manual-history test also needed React `act` synchronization; its assertions were preserved.

- Frontend `npm test`: 15 tests passed, covering API request normalization, bearer headers, safe network/server errors, invalid success responses, registration/login, password mismatch and policy, rejected sessions, logout retry, pending-submit protection and exact expiry.
- Frontend `npm run typecheck`, `npm run lint` and `npm run build`: passed. Vite produced `frontend/dist/`.
- Frontend `npm run test:e2e` with `E2E_DATABASE_URL` pointing to `acme_salary_e2e`: two Chrome tests passed, one desktop and one mobile emulation. They exercised the real backend and PostgreSQL: registration, validation, invalid credentials, profile access, logout returning 204, duplicate accounts, refresh requiring login, no browser token storage, keyboard navigation and password visibility. No page JavaScript errors or horizontal overflow were observed.
- Desktop login and mobile registration screenshots were visually inspected. Screenshots for login, registration and workspace are saved under ignored `frontend/test-results/`.
- Backend `npm test`: all 31 existing tests passed. Backend application code and API contracts were not changed.
- Dependency installation reported zero vulnerabilities in the new frontend dependency tree. Existing backend dependency advisories remain documented in the backend feature notes.
- `git diff --check`: passed.

Browser checks used installed Google Chrome headlessly. The dedicated local test database was created and migrated using the existing authentication migration. Its synthetic `ui-...@example.test` accounts remain available; the development database was not used for these browser fixtures. Playwright stopped the servers it started. React sessions deliberately do not survive a reload. No production hosting or reverse proxy was configured. Node 25.9.0 was used locally even though Vitest's declared supported versions exclude Node 25; a supported Node release is recommended. No human review, load test or comprehensive accessibility audit is claimed.

## Subsequent removal of frontend unit tests

At the user's request, removed `src/app/App.test.tsx`, `src/features/auth/api/auth-api.test.ts` and `src/test/setup.ts`, along with frontend Vitest, jsdom and Testing Library dependencies. Removed the frontend `npm test` script, switched Vite configuration to the Vite import and removed test-only TypeScript settings. Kept Playwright and the existing browser tests. Recorded the frontend-only policy in `frontend/AGENTS.md`; backend tests are unaffected.

Verification after removal: `npm run typecheck`, `npm run lint`, `npm run build` and `git diff --check` passed. A browser-test rerun using the dedicated test database was attempted, but Playwright stopped before executing tests because the existing backend already occupied port 3000. The running backend was left untouched. The two passing browser tests recorded above are evidence from before this tooling removal; a new run requires ports 3000 and 5173 to be available.
