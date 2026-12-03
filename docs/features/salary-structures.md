# FR-04: Salary Structure and History

Status: backend `FR-04` salary assignments, effective-dated revisions, historical lookup, PostgreSQL integration tests, and OpenAPI contract are implemented and verified locally.

## Scope and Traceability

Implements `FR-04` (`BR-07`, `BR-18`, `BR-25`–`BR-33`, `BR-54`, `PD-02`, `PD-06`, `PD-10`, `PD-11`, `AC-03.4`–`AC-03.10`, `AC-04.1`–`AC-04.7`, `AC-06.14`).

- Endpoints:
  - `GET /employees/:employeeId/salary-structures`
  - `GET /employees/:employeeId/salary-structures/applicable?asOf=YYYY-MM-DD`
  - `POST /employees/:employeeId/salary-structures`
  - `GET /salary-structures/:id`
  - `PATCH /salary-structures/:id`
- Snapshots `SalaryStructureComponent` metadata and values at assignment time (`PD-06`).
- Enforces initial assignment on the active `EmploymentPeriod.startDate`, 1st-of-month revisions (`BR-32`), contiguous non-overlapping date ranges (`excl_salary_structures_no_overlap`), backdating guard against `FINALIZED` `PayrollRecord`s (`AC-04.7`), and rejection of revisions for inactive employees (`BR-07`).
- Allows editing an `ACTIVE` salary structure in the active employment period via `PATCH /salary-structures/:id` (using invalidate-and-replace to preserve the superseded snapshot as `INVALIDATED`), rejecting edits on invalidated structures (`STRUCTURE_ALREADY_INVALIDATED`), inactive employees/closed periods (`EMPLOYEE_INACTIVE`), or structures overlapping `FINALIZED` payroll periods (`FINALIZED_PERIOD_CONFLICT`).


## Verification on 2026-12-02

Backend (`backend/`):
- `npm test`: 16 files, 68 tests passed (including 3 tests in `tests/salary-structures/salary-structure-service.test.ts` and 2 tests in `tests/salary-structures/salary-structure-api.test.ts`).
- `npm run typecheck`: passed (`tsc --project tsconfig.tests.json`).
- `npm run build`: passed (`prisma generate && tsc`).
- `npm run test:integration` with `TEST_DATABASE_URL`: 5 files, 10 tests passed (including `tests/integration/salary-structures.test.ts`).

Frontend (`frontend/`):
- `npm run typecheck`: passed (`tsc --noEmit`).
- `npm run lint`: passed (`eslint .`).
- `npm run build`: passed (`tsc --noEmit && vite build`).
- `npm run test:e2e` (with `E2E_DATABASE_URL` and `E2E_REUSE_SERVER=1`): 10 tests passed (`authentication`, `employees`, `salary-components`, `salary-structures`, `salary-templates` across `desktop` and `mobile`).
- `git diff --check`: passed.

Limitations: ESLint is not configured in `backend/`.
