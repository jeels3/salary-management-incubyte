# Business Rules --- v1.2

Identifiers follow v1.2 and supersede earlier drafts. See the [approved decision register](specifications.md#approved-decision-register) for the payroll policies.

| ID | Rule |
| --- | --- |
| BR-01 | Employee ID unique. |
| BR-02 | Employee email unique. |
| BR-03 | Mandatory employee information nonblank and valid. |
| BR-04 | Joining date mandatory. |
| BR-05 | Last working date cannot precede joining date. |
| BR-06 | Deactivation preserves history. |
| BR-07 | Inactive employees cannot receive new salary revisions. |
| BR-08 | Component code unique. |
| BR-09 | Valid component category required. |
| BR-10 | Fixed and percentage calculations supported. |
| BR-11 | Fixed amounts nonnegative. |
| BR-12 | Percentages are non-negative with no arbitrary upper limit (PD-11). |
| BR-13 | Percentage basis valid: earnings Basic only; deductions/employer Basic or Gross. |
| BR-14 | No circular dependencies. |
| BR-15 | Basic salary mandatory and positive. |
| BR-16 | Basic is a fixed earning. |
| BR-17 | Unassigned components have no effect. |
| BR-18 | Inactive components cannot be newly assigned. |
| BR-19 | Every component has a proration policy. |
| BR-20 | Template names unique. |
| BR-21 | Template includes Basic. |
| BR-22 | No duplicate template components. |
| BR-23 | Fixed amounts and percentage values can be overridden. Preserve calculation type, basis and proration (PD-11). |
| BR-24 | Optional components can be added or removed. |
| BR-25 | Assignment snapshots are immutable across template updates (PD-06). |
| BR-26 | Inactive templates cannot be newly assigned. |
| BR-27 | Structure belongs to one employee. |
| BR-28 | One salary currency per structure. Template and salary currencies must match (PD-06). |
| BR-29 | No duplicate structure components. |
| BR-30 | HR selects revision effective date. |
| BR-31 | Preserve previous revisions. |
| BR-32 | Revision effective dates are inclusive and must fall on the first of a calendar month. Initial assignments start on the employment period start date. Prevent gaps and overlaps during active employment. Backdating is allowed only for unfinalized periods (PD-02). |
| BR-33 | Master edits leave all existing salary assignments intact (PD-06). |
| BR-34 | Gross is sum of earnings. |
| BR-35 | Deductions are sum of employee deductions. |
| BR-36 | Net equals gross minus deductions. |
| BR-37 | Deductions cannot exceed gross. |
| BR-38 | Zero net allowed; negative net rejected. |
| BR-39 | Employer contributions do not reduce net. |
| BR-40 | CTC equals gross plus employer contributions. |
| BR-41 | Use decimal-safe arithmetic. Preserve intermediate precision, round HALF_UP at currency precision and calculate totals from rounded components (PD-08). |
| BR-42 | Calendar-month salary period. |
| BR-43 | Payday in following month. |
| BR-44 | Payday is configurable from 1 to 28 without weekend or holiday adjustments (PD-04). |
| BR-45 | New joiners receive prorated first-month salary. |
| BR-46 | Use actual calendar days for proration (PD-01). |
| BR-47 | Include joining and last working dates in eligible days (PD-01). |
| BR-48 | Pay non-proratable components once using the salary structure applicable to that month. Use the full monthly base for non-proratable percentages (PD-03). |
| BR-49 | No double proration. |
| BR-50 | Use a single salary structure for each monthly calculation. Prorate for partial employment within the month (PD-01, PD-02). |
| BR-51 | Keep one payroll record per employee and month (PD-05). |
| BR-52 | HR initiates generation manually. Allow Draft recalculation and safe retries (PD-05). |
| BR-53 | Finalized records are immutable. Handle corrections separately (PD-05). |
| BR-54 | Include the last working date, preserve employment history and invalidate future revisions after termination. Reactivation requires a new employment period and salary assignment (PD-10). |
| BR-55 | Supported salary currency required. |
| BR-56 | FX rates positive. |
| BR-57 | HR configures rates. |
| BR-58 | USD consolidated reporting currency. |
| BR-59 | Use and preserve the latest FX rate effective on or before period end (PD-07). |
| BR-60 | Allow local-currency calculations without FX. Keep consolidated totals accurate when conversion is unavailable (PD-07). |
| BR-61 | Report from finalized records and historical employee snapshots. Support gross by default, net and CTC (PD-09). |
| BR-62 | Empty counts and totals are zero. Empty average, minimum and maximum are null (PD-09). |
| BR-63 | Respect report filters. |
| BR-64 | Protected salary data requires authentication. |
| BR-65 | Passwords securely hashed. |
| BR-66 | Database operations preserve transactional consistency. |
| BR-67 | Public HR registration requires a valid, unique email after trimming and lowercasing. |
| BR-68 | HR registration passwords require at least eight characters with uppercase, lowercase, a number and a symbol. |
| BR-69 | HR login sessions have a fixed eight-hour absolute lifetime with no sliding renewal, issuing 15-minute EdDSA-signed JWT access tokens paired with rotating opaque refresh tokens. Reject at the expiry instant, invalidate the presented session (both access JWT and refresh family) immediately on logout or refresh-token reuse, and persist only refresh token hashes. |
| BR-70 | Record unpaid leave by specific calendar date (`YYYY-MM-DD`) per employee as `1` (full day) or `0.5` (half day), supporting single-day and multi-day ranges (`1` day per day). Each date entry must fall within the employee's employment period, and monthly unpaid leave days equal the sum of recorded leave dates in that month. |
| BR-71 | Unpaid leave days for a period cannot exceed the employee's eligible employment days in that month (`unpaidLeaveDays <= eligibleDays`). |
| BR-72 | Paid days equal eligible days minus unpaid leave days (`paidDays = eligibleDays - unpaidLeaveDays`); proratable components scale by `paidDays / calendarDaysInMonth` while non-proratable components follow PD-03 when `paidDays > 0`. |
| BR-73 | When `paidDays = 0` (`unpaidLeaveDays = eligibleDays`), all component amounts (including non-proratable components) and payroll totals equal zero. |
| BR-74 | Unpaid leave date entries cannot be created, modified or deleted once the corresponding employee-month payroll record is finalized; updating or deleting leave dates for an unfinalized period recalculates any existing Draft record. |

