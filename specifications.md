# Functional Specifications --- v1.2

Confirmed scope is in requirements.md. PD-01 through PD-12 are approved. See the decision register below.

## FR-01: Employee Management

Create, view, update, search by name/ID, filter by country, department, employment type and status, sort and paginate employees. Fields: unique employee ID, unique valid email, full name, country, department, job title, employment type, joining date, last working date when ending employment, status and timestamps. Deactivate without deleting history; retrieve current and historical salary.

## FR-02: Salary Component Management

HR manages unique component codes, names, descriptions, categories (earning, deduction, employer contribution), fixed or percentage calculation, default value, Basic/Gross basis where applicable, proration flag and active status. Basic is a mandatory positive fixed earning. Percentage earnings use Basic only; deductions and employer contributions may use Basic or Gross. No circular dependencies. Percentage values are non-negative and have no arbitrary cap. Apply only configured rules. Fixed defaults must have currency context. Inactive components cannot be newly assigned.

## FR-03: Salary Template Management

HR creates reusable named templates with description, currency, components, defaults and status. Assign a template or configure a custom structure; enter Basic, add/remove optional components, override values, preview salary and choose effective date. Assignment snapshots are immutable. Template and component master edits leave existing assignments intact. Template currency must match salary currency. Value overrides preserve calculation type, basis and proration. Inactive templates cannot be newly assigned.

## FR-04: Salary Structure and History

Each employee has effective-dated salary revisions in one currency. Preserve prior component definitions, values, categories, basis and proration settings. Support future revisions and historical retrieval. Prevent overlapping periods. Inactive employees cannot receive new revisions. Salary revisions take effect on the first day of a calendar month. Reject other revision dates. The initial assignment starts on the employment period start date, including for mid-month joiners. Effective dates are inclusive. Prevent gaps during active employment and allow backdating only for unfinalized periods. On termination, invalidate future revisions and preserve history. Reactivation requires a new employment period and salary assignment.

## FR-05: Salary Calculation

Calculate Basic and earnings first, then Gross, deductions and employer contributions. Gross = sum of earnings; deductions = sum of employee deductions; net = gross minus deductions; simplified CTC = gross plus employer contributions. Reject negative component values and deductions exceeding gross; zero net is valid. Unassigned components have no effect. Use decimal-safe arithmetic. Preserve intermediate precision, round each component HALF_UP at currency precision, then calculate totals from rounded components.

## FR-06: Monthly Payroll and Proration

Salary covers the previous calendar month. HR initiates generation manually. Payday is configurable in the following month (e.g. 5 February for January). New joiners receive partial-month salary. HR records specific unpaid leave dates per employee (`YYYY-MM-DD`, either `1` full day or `0.5` half day for single dates, or multi-day ranges at `1` day per calendar day within employment), and the monthly unpaid leave total is automatically summed from those dates (`0 <= unpaidLeaveDays <= eligibleDays`). Component proration is configurable. Use actual calendar days, including joining and last working dates, and subtract unpaid leave days to compute paid days (`paidDays = eligibleDays - unpaidLeaveDays`). Use one salary structure per monthly calculation. When `paidDays > 0`, prorate eligible components by `paidDays / calendarDaysInMonth`, pay non-proratable components once using the full monthly base for percentages, and apply proration once. When `paidDays = 0` (`unpaidLeaveDays = eligibleDays`), produce a zero-salary record across all components (including non-proratable components) and totals. Allow payday from 1 to 28 without calendar adjustments. Support Draft recalculation and safe retries with one payroll record per employee and month. Finalized records are immutable and unpaid leave changes for finalized periods are rejected; corrections are separate. Retain employee, period, eligible days, unpaid leave days, paid days, revision references, component amounts, totals, currency, applied FX when available, payday and calculation timestamp. Payment transfer is excluded.

## FR-07: Currency Management

HR configures positive fixed rates with effective dates; preserve local currency and historical rates. Rate convention: local units per USD; USD = local amount / rate. USD rate is 1. Missing rates must not silently produce incorrect totals. Preserve rates used in finalized records. Select the latest rate effective on or before period end and allow local-currency calculation when no rate is available.

## FR-08: Salary Analytics

Provide headcount, gross, net, deductions, employer contributions, CTC, average, median, min/max, distribution, monthly trend and country/department/component breakdowns. Filter by period, country, department, employment type, status and salary range. Normalize mixed currencies to USD; retain local values. Empty datasets must be handled. Use finalized payroll records and historical employee snapshots. Support gross, net and CTC as reporting metrics, defaulting to gross. Empty counts and totals are zero. Empty average, minimum and maximum are null.

## FR-09: Authentication

Basic HR email/password login, logout, session expiry, protected UI and server endpoints. Reject invalid credentials and unauthenticated access; hash passwords, keep secrets out of Git. Advanced roles and employee self-service excluded.

Approved authentication decisions: anyone can register an HR account; normalize HR email by trimming and lowercasing and reject duplicate normalized email. Registration passwords require at least eight characters with uppercase, lowercase, a number and a symbol. Login sessions have a fixed eight-hour absolute lifetime with no sliding renewal. Registration does not automatically log in. The backend issues short-lived (15-minute) EdDSA-signed JWT access tokens paired with rotating opaque refresh tokens (storing only refresh token hashes and session revocation state), invalidates the presented session immediately on logout (including active access JWTs via session ID check and refresh token reuse detection), and rejects sessions at their expiry instant. See [HR authentication](docs/features/hr-authentication.md) for the API contract and verification. These decisions were approved in the implementation conversation and do not alter payroll policies.

## Non-functional requirements

NFR-01--14: performance for 10,000 employees; pagination and database aggregation; maintainability; isolated domain testability; decimal accuracy; transactional reliability; secure access and HTTPS; relational integrity; reproducible migrations and synthetic data; clear validation and previews; accessible UI; deployed delivery; deterministic tests; engineering documentation. Proposed benchmarks (not measured): listings/search \<500 ms, individual calculation \<200 ms, analytics \<2 s, 10,000 monthly calculations \<60 s. Establish environment and workload before evaluating.

## Approved decision register

| ID | Approved policy |
| --- | --- |
| PD-01 | Use actual calendar days, including joining and last working dates. |
| PD-02 | Salary revisions take effect only on the first of a calendar month. Initial assignments start on the employment period start date. Effective dates are inclusive. Prevent active-employment gaps and overlaps. Allow backdating only for unfinalized periods. |
| PD-03 | Pay non-proratable components once using the salary structure applicable to that month. Use full monthly bases for non-proratable percentages and apply proration once. |
| PD-04 | Allow payday 1 through 28 with no weekend or holiday adjustment. |
| PD-05 | HR generates payroll manually. Support Draft and Finalized statuses, draft recalculation and safe retries. Prevent duplicates, preserve finalized records and handle corrections separately. |
| PD-06 | Preserve immutable salary assignment snapshots across template and master edits. Require matching template and salary currencies. This aligns with the historical snapshot rule in [AGENTS.md](AGENTS.md) and supports the maintainability expected by the [assessment brief](Interview-Task.docx), which leaves snapshot and currency policy to the product design. |
| PD-07 | Use and preserve the latest rate effective on or before period end. Allow local-currency calculation when a rate is unavailable. |
| PD-08 | Preserve intermediate decimal precision, round components HALF_UP at currency precision and calculate totals from rounded components. |
| PD-09 | Report from finalized records and historical employee snapshots. Support gross by default, net and CTC. Empty counts and totals are zero. Empty average, minimum and maximum are null. |
| PD-10 | Include the last working date, preserve employment history and invalidate future revisions after termination. Require a new employment period and salary assignment on reactivation. |
| PD-11 | Allow non-negative percentages without an arbitrary cap. Overrides can change fixed amounts and percentage values while preserving calculation type, basis and proration. Apply only configured rules. |
| PD-12 | Record unpaid leave by calendar date (`YYYY-MM-DD`) per employee (`1` full day or `0.5` half day for single dates, and `1` day per calendar day for multi-day ranges) within active employment, and automatically sum monthly `unpaidLeaveDays` from those date entries (`0 <= unpaidLeaveDays <= eligibleDays`). Deduct via paid-days proration (`paidDays = eligibleDays - unpaidLeaveDays` over `calendarDaysInMonth`), keeping `PD-03` for non-proratable components when `paidDays > 0` and producing a `0` salary record (including non-proratable components) when `paidDays = 0`. Reject unpaid leave edits for finalized periods and recalculate existing Draft records when unpaid leave changes. |
