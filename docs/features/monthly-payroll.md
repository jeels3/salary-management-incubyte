# FR-06: Monthly Payroll and Proration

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
