# Acceptance Criteria --- v1.2

These are behavioural scenarios, not executed tests. Monetary examples use illustrative values, not statutory rates. Each AC group maps to the corresponding FR.

## FR-01: Employee Management

| ID | Given / When | Then |
| --- | --- | --- |
| AC-01.1 | Valid employee details | create employee. |
| AC-01.2 | Duplicate ID | reject. |
| AC-01.3 | Duplicate email | reject. |
| AC-01.4 | Missing required field | field error. |
| AC-01.5 | Last working date before joining | reject. |
| AC-01.6 | Search 10,000 employees | matching paginated results. |
| AC-01.7 | Deactivate employee | Preserve history. |
| AC-01.8 | Terminate on 15 April with a revision effective 1 May, then reactivate | Preserve the original period and its history, invalidate the future revision and require a new employment period and salary assignment. |

## FR-02: Salary Component Management

| ID | Given / When | Then |
| --- | --- | --- |
| AC-02.1 | Valid fixed earning | save. |
| AC-02.2 | Valid percentage deduction | save. |
| AC-02.3 | Duplicate component code | reject. |
| AC-02.4 | Negative value | reject. |
| AC-02.5 | Percentage without basis | reject. |
| AC-02.6 | Earning based on final gross | reject. |
| AC-02.7 | Assign inactive component | reject. |
| AC-02.8 | Enter 150% for an employer contribution | Accept the percentage under the existing component rules. |

## FR-03: Salary Template Management

| ID | Given / When | Then |
| --- | --- | --- |
| AC-03.1 | Valid template | save. |
| AC-03.2 | Template missing Basic | reject. |
| AC-03.3 | Duplicate component | reject. |
| AC-03.4 | Assign template | independent structure (PD-06). |
| AC-03.5 | Override HRA 20% to 25% | only selected employee changes. |
| AC-03.6 | Remove optional deduction | excluded. |
| AC-03.7 | Edit template defaults or the component master after assignment | The existing assignment retains its original component configuration and values. |
| AC-03.8 | Assign inactive template | reject. |
| AC-03.9 | Assign a USD template to an INR salary | Reject the assignment. |
| AC-03.10 | Override a fixed amount or percentage value | Save the value while preserving calculation type, basis and proration. |

## FR-04: Salary Structure and History

| ID | Given / When | Then |
| --- | --- | --- |
| AC-04.1 | Valid structure | save. |
| AC-04.2 | New revision | prior revision preserved. |
| AC-04.3 | Submit overlapping revisions or leave a revision gap during active employment | Reject the invalid timeline. |
| AC-04.4 | Future revision | applies only from effective date. |
| AC-04.5 | Historical query | applicable historical structure. |
| AC-04.6 | Revise inactive employee | reject. |
| AC-04.7 | Backdate a revision into an unfinalized period, then try one affecting a finalized period | Allow the first revision if the timeline is valid and reject the second. |

## FR-05: Salary Calculation

| ID | Given / When | Then |
| --- | --- | --- |
| AC-05.1 | Basic 40000 only | gross/net 40000. |
| AC-05.2 | HRA 20% of Basic 40000 | 8000\. |
| AC-05.3 | Basic 40000 + HRA 8000 + transport 2000 | gross 50000. |
| AC-05.4 | PF 12% of Basic 40000 | 4800\. |
| AC-05.5 | PF 12% of Gross 50000 | 6000\. |
| AC-05.6 | Gross 50000 minus deductions 4800 | net 45200. |
| AC-05.7 | Employer gratuity 1924 on gross 50000, no deductions | net 50000, CTC 51924. |
| AC-05.8 | Optional deduction absent | no deduction. |
| AC-05.9 | Deductions exceed gross | reject. |
| AC-05.10 | Deductions equal gross | net zero. |
| AC-05.11 | A USD component calculates to 2.005 before rounding | Round HALF_UP to USD 2.01 and use that amount in totals. |

## FR-06: Monthly Payroll and Proration

| ID | Given / When | Then |
| --- | --- | --- |
| AC-06.1 | Full calendar month | full monthly salary. |
| AC-06.2 | Join 16 April with USD 3,000.00 proratable Basic and no other components | 15 of 30 days. Gross, net and CTC are each USD 1,500.00. |
| AC-06.3 | Join last day | one eligible day (PD-01). |
| AC-06.4 | Join after period | no salary for period. |
| AC-06.5 | Leap February | 29 calendar days (PD-01). |
| AC-06.6 | A mid-month joiner has full monthly Basic of USD 4,000 and a 10% non-proratable earning | Pay the earning once at USD 400. |
| AC-06.7 | Percentage uses prorated Basic | no second proration. |
| AC-06.8 | Leave mid-month | eligible through last working date (PD-01/10). |
| AC-06.9 | January with payday 5 | 5 February. |
| AC-06.10 | December with payday 5 | 5 January next year. |
| AC-06.11 | Existing finalized record | prevent duplicate (PD-05). |
| AC-06.12 | Recalculate draft | update without duplicate (PD-05). |
| AC-06.13 | Direct edit finalized record | reject (PD-05). |
| AC-06.14 | HR submits a Basic revision from USD 3,000 to USD 6,000 effective 11 April, then submits it for 1 May | Reject the April revision. For full months of employment, use USD 3,000 for April and USD 6,000 for May. |
| AC-06.15 | Set payday to 28 when the resulting date is a weekend or holiday, then try day 29 | Keep the 28th and reject 29. |
| AC-06.16 | Reach the configured payday, then HR generates or retries generation for the same employee and month | Payday alone creates no record. Manual generation and retry leave a single record. |
| AC-06.17 | Finalize the same draft concurrently | Keep one finalized record with immutable amounts. |
| AC-06.18 | Full-month employee (30 eligible days) takes 2 unpaid leave days with proratable Basic USD 3,000 | `paidDays = 28`, Basic and proratable earnings scale by `28 / 30` (USD 2,800.00). |
| AC-06.19 | Employee takes 1.5 unpaid leave days in a 30-day month with proratable Basic USD 3,000 and non-proratable allowance USD 500 | `paidDays = 28.5`; Basic scales by `28.5 / 30` (USD 2,850.00), non-proratable allowance remains USD 500.00 (PD-03). |
| AC-06.20 | Mid-month joiner (15 eligible days out of 30) takes 3 unpaid leave days | `paidDays = 12`; proratable components scale by `12 / 30`. |
| AC-06.21 | Employee takes unpaid leave equal to all eligible days (`paidDays = 0`) | Generate/project a zero-salary record (`0.00` for all components including non-proratable components, gross, deductions, net, employer contributions and CTC). |
| AC-06.22 | Submit a leave date outside employment, a multi-day range with `0.5` portion, or `startDate > endDate` | Reject with validation error. |
| AC-06.23 | Record leave dates across a month (e.g. `2026-04-10` full day + `2026-04-15` half day) when a Draft exists, then try adding/removing a date after Finalized | Monthly total sums to `1.5`, Draft recalculates automatically, and finalized period rejects leave date changes (`409`). |
| AC-06.24 | Record a multi-day unpaid leave range spanning month-end (e.g. `2026-04-29` to `2026-05-02`) | Store individual leave date entries in April (`2` days) and May (`2` days) and update each month's total independently. |

## FR-07: Currency Management

| ID | Given / When | Then |
| --- | --- | --- |
| AC-07.1 | 85000 INR at 85 INR/USD | 1000 USD. |
| AC-07.2 | Zero or negative FX | reject. |
| AC-07.3 | Calculate a local salary without an applicable FX rate | Keep the local result available and surface unavailable conversion without producing an incorrect USD total. |
| AC-07.4 | FX changes | finalized history unchanged. |
| AC-07.5 | USD salary | identity conversion. |
| AC-07.6 | January payroll has rates effective 15 January, 31 January and 1 February | Select and preserve the 31 January rate. |

## FR-08: Salary Analytics

| ID | Given / When | Then |
| --- | --- | --- |
| AC-08.1 | USD salaries 1000, 2000, 3000 | total 6000. |
| AC-08.2 | Same dataset | average 2000. |
| AC-08.3 | USD salaries 1000, 2000, 3000, 4000 | median 2500. |
| AC-08.4 | Mixed currencies | normalize before aggregation. |
| AC-08.5 | Country filter | matching records only. |
| AC-08.6 | No finalized records match | Return zero for count and totals and null for average, minimum and maximum. |
| AC-08.7 | Component expenditure | aggregate applicable amounts. |
| AC-08.8 | An employee changes department after January payroll is finalized and has a February draft | January reports use the historical department and exclude the draft. |
| AC-08.9 | Request a report with no metric, then with net and CTC | Use gross by default and honor each explicit metric. |

## FR-09: Authentication

| ID | Given / When | Then |
| --- | --- | --- |
| AC-09.1 | Valid HR credentials | login. |
| AC-09.2 | Invalid credentials | deny. |
| AC-09.3 | Unauthenticated protected API | deny. |
| AC-09.4 | Logout | session invalid. |
| AC-09.5 | Expired session | protected access denied. |
| AC-09.6 | Anyone registers with a valid unique normalized email and a compliant password | Create an HR account, store only a password hash and return only account ID and email. Reject duplicate normalized emails. |
| AC-09.7 | Registration password has fewer than eight characters or lacks uppercase, lowercase, a digit or a symbol | Reject registration. |
| AC-09.8 | A login session reaches exactly eight hours of age | Reject protected access; prior requests do not extend expiry. |

## First TDD scenarios

| Priority | Acceptance criteria | Business rules | Test boundary |
| --- | --- | --- | --- |
| HR access | AC-09.1–AC-09.5 | BR-64, BR-65 | Node.js API integration, beginning with unauthenticated access |
| Employee directory | AC-01.2, AC-01.3, AC-01.6 | BR-01, BR-02 | PostgreSQL uniqueness and paginated search against synthetic data |
| Salary totals | FR-05 acceptance criteria | BR-34–BR-41 | Pure TypeScript unit tests with explicit amounts and currency |
| Assignment history | AC-03.4, AC-03.7, AC-03.9 | BR-25, BR-31, BR-33 | Persistence integration |
| Monthly salary | AC-06.1, AC-06.2, AC-06.7, AC-06.11 | BR-42, BR-45–BR-49, BR-51 | Deterministic date calculations and duplicate finalization |
| Consolidated reporting | AC-07.1, AC-08.4, AC-08.5 | BR-56, BR-58, BR-60, BR-63 | FX unit tests and a filtered reporting integration test |

For the first red test, request the employee list without an HR session and assert access is denied (AC-09.3).

## Verification workflow

Select one AC, link applicable BR identifiers, write a failing test, verify the failure, implement minimally, refactor and run regressions. Use integration tests for persistence and security. Record actual outcomes; see the [HR authentication verification](docs/features/hr-authentication.md) for executed checks on FR-09. Other scenarios remain acceptance criteria rather than claims of implementation.
