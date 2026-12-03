# ACME Salary Management System --- Product Requirements

**Version:** 1.2 \| **Persona:** HR Manager \| **Status:** Scope and payroll policies approved.

## Goal and problem

ACME manages salary information for approximately 10,000 employees across multiple countries in Excel. Build a centralized web application that simplifies compensation management and helps HR answer questions about how the organization pays people.

## Scope

-   Manage, search, filter and deactivate employees.
-   Configure dynamic earnings, deductions and employer contributions as fixed amounts or percentages of Basic or Gross where valid.
-   Reuse salary templates and customize employee assignments; preserve salary revisions that take effect on the first of a month.
-   Calculate monthly gross salary, deductions, net salary and simplified CTC, including partial-month salary, component-level proration and unpaid leave day deductions.
-   Generate payroll manually for the previous calendar month, record a configurable payday and retain immutable finalized records.
-   Preserve local currencies and HR-configured exchange rates for consolidated USD reporting.
-   Provide compensation totals, averages, medians, ranges, distributions and breakdowns by country, department and component.
-   Protect HR access with basic authentication.

## Quality and delivery

Support 10,000 employees, accurate decimal-safe calculations, historical reproducibility, secure access, relational integrity and maintainable code. Use a TypeScript Node.js backend, a React.js UI and PostgreSQL. Deliver a deployed application, synthetic seed script for 10,000 employees, meaningful fast deterministic tests, incremental commits, supporting design/AI artifacts and a video demo.

## Deliberate exclusions

Excel import/export (focus on core workflows); bank transfers (avoid external payment integration); statutory tax/PF/gratuity engines (HR configures applicable components); full attendance, paid-leave balance, recruitment and performance management (only HR-entered monthly unpaid leave days for payroll deduction are in scope); advanced RBAC and employee self-service (one persona); live FX (avoid external dependency); custom formula scripting and bulk revisions (limit complexity).

## Success

HR can manage different compensation structures, reuse templates, calculate monthly salary accurately, inspect history and analyze cross-country compensation. Approved payroll policies are recorded in [specifications.md](specifications.md). Backend HR authentication is implemented; compensation features and the React UI remain pending.
