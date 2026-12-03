# FR-06: Monthly Payroll and Proration

## Unpaid leave day deduction, 2026-12-03

Implements `PD-12`, `BR-70` through `BR-74`, and `AC-06.18` through `AC-06.24` on top of `FR-06`:

- **Persistence (`unpaid_leave_entries`, `unpaid_leave_records`, and `payroll_records`)**: Stores individual unpaid leave date entries per `(employeeId, leaveDate)` in `unpaid_leave_entries` (`leavePortion` `1` full day or `0.5` half day, `periodYear`, `periodMonth`, optional `reason`), keeps the monthly aggregate `unpaid_leave_records` synchronized inside the same database transaction, and snapshots `unpaidLeaveDays` and `paidDays` on each `PayrollRecord`.
- **Calculation (`paidDays = eligibleDays - unpaidLeaveDays`)**:
  - Validates calendar dates within active employment periods, `0.5` (single-day only) or `1` day portions, multi-day range expansion (`startDate..endDate`), and `unpaidLeaveDays <= eligibleDays` via exact `BigInt` half-day arithmetic.
  - When `paidDays > 0`, proratable components scale by `paidDays / calendarDaysInMonth` while non-proratable components follow `PD-03` (`BR-72`).
  - When `paidDays = 0` (`unpaidLeaveDays = eligibleDays`), generates/projects a zero-salary record (`0.00` across all components including non-proratable components, and all totals).
- **API & Lifecycle**:
  - `GET /unpaid-leave-entries` (paginated, filterable by period, employeeId, search)
  - `GET /unpaid-leaves` (paginated monthly summaries)
  - `POST /employees/:employeeId/unpaid-leaves` (`{ startDate, endDate?, leavePortion?, reason? }`)
  - `DELETE /employees/:employeeId/unpaid-leave-entries/:leaveDate`
  - Adding, updating, or deleting leave dates automatically recalculates affected `DRAFT` payroll records, and is rejected with `409 PAYROLL_ALREADY_FINALIZED` once finalized (`BR-74`).
  - Batch generation loads `unpaidLeaveRecords` inline per batch page without N+1 queries, and `GET /employees/:employeeId/next-salary` applies recorded unpaid leave to `PROJECTED` salaries.
- **Frontend UI**: Added leave-date tracking (`Start date`, `End date`, `Full day / Half day`, `Reason`) and recorded leave date tables in `EmployeeSalarySection` (`Unpaid leave` tab), `PayrollPage` (`Unpaid leave deductions` panel and paid/unpaid days display), and `PayrollDetailPage` (draft leave-date editor + leave dates table, locked when finalized).
- **Verification on 2026-12-03**:
  - Backend: `npm test` (23 files, 109 passed), `npm run test:integration` against `acme_salary_e2e` (9 files, 18 passed), `npm run typecheck`, and `npm run build` passed.
  - Frontend: `npm run typecheck`, `npm run lint`, `npm run build`, and Playwright `tests/e2e/payroll.spec.ts` (`4 passed` across `desktop` and `mobile`) passed.

## Asynchronous batch generation, 2026-12-03

User request: "Implement third point of Improvement regarding generate payroll in batches(async)". Implements bounded asynchronous processing within the existing request, supporting FR-06, BR-42 through BR-54, BR-66, AC-06.11/12/16/17 and the 10,000-employee maintainability/performance goals. The existing request/response schemas and completion-before-response behavior are preserved; no background worker or additional infrastructure was introduced.

The repository accepts a `PayrollContextBatch` with a limit, optional employee IDs and an optional last employee ID. Generation loads at most 200 employee contexts per query, ordered by immutable primary-key ID, using `id > afterEmployeeId` and `take` rather than offset paging. Targeted employees without eligible employment periods remain visible to the existing skip logic. Single-employee recalculation/projection uses a limit of one. Results are sorted by employee code before returning.

Within each fetched batch, groups of at most five employees are processed concurrently. The next group and next read wait for the current work. Each group uses `Promise.allSettled`: on an unexpected failure, all in-flight saves finish before the request rejects, and no later group or batch starts. Completed records remain committed; a retry recalculates drafts without duplication and preserves finalized records. Transaction boundaries remain per employee rather than one transaction across the whole generation request.

FX results, including absent rates, are cached by currency within the request and use the same period-end selection rule. A single calculation timestamp is used for the whole run. Context memory is bounded by the batch size; the existing API still accumulates record/skip summaries for its response. Concurrency is limited per request, not globally across simultaneous generation requests. Reads across batches are not one database-wide snapshot; concurrent master-data changes retain the system's existing consistency limitations.

Prisma integration exposed `Concurrent nested transactions are not supported` when injected with an already-open transaction. Prisma 7 can expose `$transaction` on that client, so checking only for that method was insufficient. `PrismaPayrollRepository` uses the root client's `$connect` capability to distinguish independent transaction ownership, and serializes transaction work when given a transaction-scoped client. Root-client generation continues to use independent concurrent transactions. PostgreSQL tests cover both paths.

Test-first evidence:

- The initial 205-employee test failed because generation requested all contexts without a limit; bounded reads then passed.
- The concurrency test failed with one active save instead of five; bounded parallel processing then passed.
- The failure test failed because four writes were still active when plain `Promise.all` rejected; waiting for all results fixed it. The test verifies partial completion, no later batch and a safe retry.
- Added regression coverage for zero/exact/multiple batch boundaries, shared/missing FX rates, one timestamp and targeted skips. PostgreSQL tests cover cursor pages, a real 201-employee generation, retry/recalculation, finalized-record immutability and existing payroll API behavior. An initial integration assertion expected formatted `3000.00`; corrected it to Prisma's actual decimal string `3000` without changing the expected monetary value.

Verification from `backend`:

- `npm test -- tests/payroll/payroll-service.test.ts`: incremental RED/GREEN cycles above.
- `npm test`: 100 tests passed in 23 files, including payroll calculations, services and Supertest API regressions.
- With `TEST_DATABASE_URL` pointing to dedicated synthetic database `acme_salary_e2e`, `npm run test:integration -- tests/integration/payroll-batches.test.ts tests/integration/payroll.test.ts`: four tests passed.
- With the same dedicated database, `npm run test:integration`: all 17 PostgreSQL integration tests passed in nine files. New fixtures are rolled back or deleted by exact synthetic IDs. No database reset or schema migration was performed.
- `npm run typecheck` and `npm run build`: passed. Build regenerated the ignored Prisma client and compiled TypeScript.
- Backend ESLint has no script/configuration and was not run. Existing PostgreSQL driver query-concurrency deprecation warnings appeared during integration tests.

Changed files: payroll application service, repository contract and Prisma implementation; in-memory test repository; new payroll service and real-database batch tests; existing payroll integration test; OpenAPI endpoint description and this record. No frontend or dependency changes. The API-engineer skill's contract-preservation guidance was used with existing OpenAPI/Supertest artifacts; additional Postman setup was unnecessary. No 10,000-employee load benchmark or performance target is claimed. Human review remains pending.

Status: `FR-06` calendar-day proration domain logic, payroll API endpoints, PostgreSQL persistence with concurrent finalization protection, OpenAPI v1.6.0 updates, and React UI (`/payroll` and `/payroll/:id`) with Playwright E2E coverage are implemented and verified locally.

## Scope and Traceability

Implements `FR-06` (`BR-42`–`BR-54`, `PD-01`, `PD-03`, `PD-04`, `PD-05`, `PD-07`, `PD-08`, `AC-06.1`–`AC-06.17`).

- Endpoints:
  - `GET /payroll` (filters by `periodYear`, `periodMonth`, `status`, `employeeId`, `country`, `department`, `search`, paginated)
  - `GET /payroll/:id` (full snapshot + component breakdown)
  - `POST /payroll/generate` (manual batch or targeted draft generation / draft recalculation; skips already-finalized records and ineligible employees)
  - `POST /payroll/finalize` (bulk-finalizes draft records for a period)
  - `PATCH /payroll/:id` (updates `paydayDay` on a `DRAFT`; returns `409 PAYROLL_ALREADY_FINALIZED` on finalized records)
  - `POST /payroll/:id/recalculate` (recalculates a `DRAFT` from active structure/FX; rejects finalized records)
  - `POST /payroll/:id/finalize` (atomically transitions `DRAFT` to `FINALIZED` via conditional `status = 'DRAFT'` update)
- Proration & Payday Rules:
  - Actual calendar days (`28`–`31`, including leap February), inclusive of joining and last working dates.
  - Non-proratable components are paid once using the full monthly base for percentage calculations (`PD-03`); proratable percentage components avoid double proration (`BR-49`).
  - Payday is configurable from `1` to `28` in the following calendar month with no weekend/holiday adjustment (`PD-04`).
- Snapshots & FX:
  - Retains employee snapshots (`employeeCodeSnapshot`, `employeeNameSnapshot`, `countrySnapshot`, `departmentSnapshot`, `jobTitleSnapshot`, `employmentTypeSnapshot`), eligible days, structure reference, component amounts, local currency totals, and applied FX rate `<= periodEnd` (leaving `*Usd` null when unavailable).
