# FR-08: Salary Analytics

Status: `FR-08` USD-normalized compensation analytics backend (`$queryRaw` PostgreSQL aggregations + pure decimal aggregator), OpenAPI v1.6.0 contract, and React UI (`/analytics`) with Playwright E2E coverage are implemented and verified locally.

## Scope and Traceability

Implements `FR-08` (`BR-58`, `BR-60`, `BR-61`–`BR-63`, `PD-09`, `AC-08.1`–`AC-08.9`).

- Endpoint:
  - `GET /analytics/salary` supporting `metric` (`gross` default, `net`, `ctc`), `periodYear`, `periodMonth`, `country`, `department`, `employmentType`, `employeeStatus`, `minSalaryUsd`, and `maxSalaryUsd`.
- Policy Guarantees:
  - Queries strictly `FINALIZED` payroll records (`DRAFT` records excluded) and groups using historical snapshots (`countrySnapshot`, `departmentSnapshot`, `employmentTypeSnapshot`) rather than mutable live employee rows (`AC-08.8`).
  - Normalizes mixed currencies to USD using finalized USD columns, preserves `localCurrencyTotals` per currency, and surfaces `recordsExcludedWithoutFx` transparently when any finalized record lacked an applicable FX rate.
  - Returns zero counts/totals and `null` for `averageUsd`, `medianUsd`, `minUsd`, and `maxUsd` on empty datasets (`BR-62`, `AC-08.6`).
  - Computes 5-band USD salary distribution, monthly trend, country/department breakdowns, and component expenditure (`AC-08.7`) directly in PostgreSQL using parameterized queries for 10,000-employee scalability.
