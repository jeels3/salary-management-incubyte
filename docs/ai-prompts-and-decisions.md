# AI Prompts, Engineering Instructions & Decision Log

This document records the AI instructions, representative prompts, architectural decisions, and human verification steps used to build the ACME Salary Management System.

## 1. AI Governance & Persistent Instructions

All AI-assisted implementation was governed by [AGENTS.md](../AGENTS.md), which established non-negotiable engineering guardrails before writing application code:

- **Technology & Boundaries**: Strict TypeScript, Fastify, React, PostgreSQL + Prisma (`@prisma/adapter-pg`), Vitest, Supertest, and Zod.
- **Clean Modular Architecture**: Pure domain layer (entities, `BigInt` decimal calculators, repository interfaces) separated from application orchestration, Prisma infrastructure, and thin HTTP route handlers, wired in one composition root (`backend/src/server.ts`).
- **TDD Workflow**: Trace every change to `FR`/`BR`/`AC` identifiers, verify a failing **RED** test, implement the minimal **GREEN** slice, **REFACTOR**, and run typecheck, unit, and integration suites.
- **Financial & Security Discipline**: Decimal-safe arithmetic (no binary floating point), immutable historical snapshots, parameterized SQL, hashed credentials, and zero hardcoded secrets.

---

## 2. Prompt & Decision Log by Development Phase

### Phase 1 — Product Framing & Specification Decomposition
- **Prompt Intent**: *"Before writing code, frame the 10,000-employee HR salary management problem into a one-page requirements document (`requirements.md`), explicit functional requirements (`specifications.md`), domain business rules (`business-rules.md`), and testable acceptance criteria (`acceptance-criteria.md`), listing deliberate exclusions and pending policy decisions."*
- **Human Review & Outcome**: Scoped out Excel import/export, bank transfers, live FX APIs, statutory tax engines, and multi-role RBAC so delivery stayed focused on core compensation workflows, proration, historical snapshots, and cross-country analytics.

### Phase 2 — Database Schema & HR Authentication (`FR-09`)
- **Prompt Intent**: *"Design the PostgreSQL Prisma schema for HR authentication (`hr_users`, `sessions`) and compensation tables, enforcing case-insensitive uniqueness, non-overlapping employment/structure date ranges, and decimal constraints at the database level. Drive `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, and `POST /auth/logout` via RED/GREEN TDD."*
- **Follow-Up Evolution**: *"Migrate session authentication to short-lived EdDSA (`Ed25519`) JWTs paired with rotating refresh tokens stored in PostgreSQL (`refresh_tokens`), preserving instant server-side revocation on logout."*
- **Verification**: Verified via unit tests (`tests/auth/*.test.ts`) and PostgreSQL integration tests (`tests/integration/authentication.test.ts`).

### Phase 3 — Pure Salary Engine & Compensation Masters (`FR-01`–`FR-05`, `FR-07`)
- **Prompt Intent**: *"Implement a pure, framework-free decimal-safe calculation engine (`DecimalFraction` using `BigInt`) supporting fixed and percentage components (`BASIC` and `GROSS` basis), currency-precision rounding, and non-negative net validation. Then implement `FR-01` employees, `FR-02` salary components, `FR-03` templates, `FR-04` effective-dated salary structures, and `FR-07` FX rates in incremental TDD slices."*
- **Human Review & Decisions**:
  - Enforced `BASIC`-only basis for percentage earnings to prevent circular `GROSS` dependencies.
  - Added PostgreSQL `pg_trgm` GIN indexes for 10,000-employee substring search and `btree_gist` exclusion constraints for date-range non-overlap.
  - Preserved snapshot copies on `salary_structure_components` so edits to master components/templates never mutate historical employee assignments.

### Phase 4 — Monthly Payroll, Unpaid Leave & Batched Execution (`FR-06`)
- **Prompt Intent**: *"Implement manual monthly payroll generation, component-level proration, joining/termination day eligibility, half-day unpaid leave entries (`0.5` increments), draft recalculation, and atomic finalization (`FINALIZED` immutability)."*
- **Performance Refinement Prompt**: *"Refactor batch payroll generation to stream eligible employee contexts in cursor-paginated batches with bounded concurrency (`PAYROLL_CONTEXT_BATCH_SIZE = 200`, `PAYROLL_PROCESSING_CONCURRENCY = 5`) so 10,000-employee runs remain safe under PostgreSQL connection limits."*
- **Verification**: Covered by `payroll-calculator.test.ts`, `payroll-service.test.ts`, `payroll-api.test.ts`, `payroll.test.ts`, and `payroll-batches.test.ts` (including concurrent finalize race condition tests).

### Phase 5 — USD-Normalized Analytics (`FR-08`)
- **Prompt Intent**: *"Build `GET /analytics/salary` over `FINALIZED` payroll snapshots to report headcount, gross/net/CTC totals in USD and local currencies, average, median, min/max, 5-band USD distributions, monthly trends, and breakdowns by country, department, and component."*
- **Human Review & Decisions**:
  - Aggregated directly in PostgreSQL via parameterized `$queryRaw` queries rather than loading 10,000+ rows into Node.js.
  - Grouped by historical payroll snapshot attributes (`countrySnapshot`, `departmentSnapshot`, `employmentTypeSnapshot`) rather than mutable live employee records so past reports remain accurate after transfers.

### Phase 6 — React UI & UX Polish
- **Prompt Intent**: *"Build the feature-sliced React SPA covering HR login/registration, paginated employee directory, employee salary history & next-salary breakdown, component/template/FX management, monthly payroll runs, and compensation analytics. Optimize layout density with modals and centralized typed API client."*
- **Verification**: Refined via Playwright E2E workflows and layout/callback performance passes.

### Phase 7 — Deterministic 10,000-Employee Seeder & Auto-Bootstrap
- **Prompt Intent**: *"Create a deterministic, idempotent seeder for 10,000 synthetic employees and all related tables (currencies, FX rates, components, templates, employment periods, salary structures with revisions, unpaid leave, and 2 months of finalized payroll computed via domain calculators), plus automatic first-boot seeding (`seedIfEmpty`) when cloning on a new machine."*
- **Human Review & Fixes Caught During Testing**:
  - Replaced `crypto.createHash` UUID generation with an injective integer-based RFC 4122 UUID encoder after noticing unit-test generation overhead, cutting 10,000-employee dataset generation time to ~1.9s.
  - Fixed a date-order edge case where late-October synthetic joiners overlapped with synthetic termination dates, caught immediately by PostgreSQL's `chk_employment_periods_dates` constraint during the first real `npm run db:seed` execution.
  - Tuned `createMany` batch sizes (`1000` for wide `payroll_records`) to stay comfortably below PostgreSQL's 65,535 bind-parameter limit and gated startup auto-seeding with a PostgreSQL advisory lock.

### Phase 8 — Monthly Employee Salary Slip & PDF Export (`FR-06`)
- **Prompt Intent**: *"Generate an employee's salary slip for a specific month if the employee was paid that month, display it in the UI, and support downloading it as a PDF."*
- **Human Review & Decisions**:
  - Confirmed that "paid on that month" maps to an existing `FINALIZED` `PayrollRecord` for `(employeeId, periodYear, periodMonth)`, derived on demand without any Prisma schema changes.
  - Chose server-side `pdfkit` PDF rendering (`PdfkitSalarySlipRenderer` behind a domain `SalarySlipPdfRenderer` interface) streamed with `Content-Type: application/pdf` and `Content-Disposition: attachment` rather than browser print dialogs, ensuring deterministic formatting and verifiable binary PDF downloads in Supertest and Playwright.
- **Verification**: Covered by `salary-slip.test.ts`, `salary-slip-api.test.ts`, PostgreSQL snapshot integration in `payroll.test.ts`, and Playwright `tests/e2e/salary-slip.spec.ts` (`desktop` & `mobile`).

---

## 3. Verification Summary

After the final implementation changes:
- **TypeScript (`npm run typecheck`) & Build (`npm run build`)**: Passed (backend and frontend).
- **Unit & API Tests (`npm test`)**: 27 test files, 116 tests passed.
- **PostgreSQL Integration Tests (`npm run test:integration`)**: 10 test files, 20 tests passed against `acme_salary`.
- **Frontend Lint & E2E**: `npm run lint` passed; `tests/e2e/salary-slip.spec.ts` (`2 passed`, desktop & mobile) and `tests/e2e/employees.spec.ts` (`2 passed`, desktop & mobile) passed.
- **Idempotent Seeding (`npm run db:seed`)**: Previously verified 10,000 synthetic employees + related compensation and payroll records inserted cleanly, and second execution skipped idempotently.
