# FR-02: Salary Component Management

Status: backend `FR-02` salary component management, currency seeding, PostgreSQL integration tests, and OpenAPI contract are implemented and verified locally.

## Scope and Traceability

Implements `FR-02` (`BR-08`–`BR-19`, `BR-33`, `BR-55`, `PD-06`, `PD-11`, `AC-02.1`–`AC-02.8`).

- Seeds supported currencies (`USD`, `INR`, `EUR`, `GBP`, `SGD`, `AED`, `JPY`, `KWD`) idempotently via `backend/prisma/seed.ts` (`npm run db:seed`).
- Exposes `GET /currencies` and protected CRUD endpoints (`GET /salary-components`, `POST /salary-components`, `GET /salary-components/:id`, `PATCH /salary-components/:id`).
- Enforces `BASIC` as an active, strictly positive fixed earning; enforces percentage basis rules (`EARNING` → `BASIC` only; `DEDUCTION` / `EMPLOYER_CONTRIBUTION` → `BASIC` or `GROSS`); requires active currency context for `FIXED` defaults; permits non-negative percentages with no upper cap (`PD-11`).
- Master edits update only `salary_components`, preserving existing assignment snapshots (`BR-33`, `PD-06`).

## Verification on 2026-12-02

Commands run from `backend/`:
- `npm run db:seed`: idempotently seeded 8 currencies into local PostgreSQL (`acme_salary` and `acme_salary_e2e`).
- `npm test`: 12 files, 57 tests passed (including 3 tests in `tests/salary-components/salary-component-service.test.ts` and 3 tests in `tests/salary-components/salary-component-api.test.ts`).
- `npm run typecheck`: passed (`tsc --project tsconfig.tests.json`).
- `npm run build`: passed (`prisma generate && tsc`).
- `npm run test:integration` with `TEST_DATABASE_URL`: 3 files, 7 tests passed (including 2 tests in `tests/integration/salary-components.test.ts`).
- `git diff --check`: passed.

Limitations: ESLint is not configured in `backend/`. Frontend salary components UI (`frontend/src/features/salary-components/*`) is implemented and verified with Playwright E2E (`desktop` and `mobile`), ESLint, TypeScript, and Vite production build against the running local servers (`E2E_REUSE_SERVER=1`).
