# FR-03: Salary Template Management

Status: backend `FR-03` salary template management, FR-05 live preview, PostgreSQL integration tests, and OpenAPI contract are implemented and verified locally.

## Scope and Traceability

Implements `FR-03` (`BR-18`, `BR-20`–`BR-26`, `BR-28`, `BR-33`, `PD-06`, `PD-11`, `AC-03.1`–`AC-03.10`).

- Endpoints: `GET /salary-templates`, `POST /salary-templates`, `GET /salary-templates/:id`, `PATCH /salary-templates/:id`, `POST /salary-templates/preview`.
- Enforces unique case-insensitive template names (`BR-20`), mandatory active positive `BASIC` (`BR-21`), no duplicate components (`BR-22`), active-only component assignment (`BR-18`, `AC-02.7`), and explicit currency value when a fixed component's default currency differs from the template currency (`FR-02`, `BR-28`).
- `POST /salary-templates/preview` validates template rules and invokes `calculateMonthlySalary` (`FR-05`) at the currency's `decimalPrecision`.
- Template updates replace `salary_template_components` atomically and never mutate existing `salary_structure_components` snapshots (`BR-25`, `PD-06`, `AC-03.7`).


## Verification on 2026-12-02

Backend (`backend/`):
- `npm test`: 14 files, 63 tests passed (including 3 tests in `tests/salary-templates/salary-template-service.test.ts` and 3 tests in `tests/salary-templates/salary-template-api.test.ts`).
- `npm run typecheck`: passed (`tsc --project tsconfig.tests.json`).
- `npm run build`: passed (`prisma generate && tsc`).
- `npm run test:integration` with `TEST_DATABASE_URL`: 4 files, 8 tests passed (including `tests/integration/salary-templates.test.ts`).

Frontend (`frontend/`):
- `npm run typecheck`: passed (`tsc --noEmit`).
- `npm run lint`: passed (`eslint .`).
- `npm run build`: passed (`tsc --noEmit && vite build`).
- `npm run test:e2e` (with `E2E_DATABASE_URL` and `E2E_REUSE_SERVER=1`): 8 tests passed (`authentication`, `employees`, `salary-components`, `salary-templates` across `desktop` and `mobile`).
- `git diff --check`: passed.

Limitations: ESLint is not configured in `backend/`. Assigning templates/custom structures to employees with effective-dated revisions belongs to `FR-04`.
