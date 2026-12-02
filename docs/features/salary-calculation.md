# FR-05: Pure Salary Calculation Engine

Status: implemented and verified locally with deterministic TypeScript unit tests.

## Scope and Traceability

Implements `FR-05` (`BR-10`–`BR-17`, `BR-29`, `BR-34`–`BR-41`, `PD-08`, `PD-11`, `AC-05.1`–`AC-05.11`).

- Pure TypeScript domain module under `backend/src/salary-calculation/domain/` with zero HTTP, database, or clock dependencies.
- Uses exact `BigInt` rational decimal arithmetic (`DecimalFraction` in `decimal.ts`) to preserve intermediate precision before rounding each component `HALF_UP` at `currencyPrecision` (`0..4`).
- Totals (`gross`, `deductions`, `net`, `employerContributions`, `ctc`) are summed from already-rounded components (`PD-08`, `BR-41`).
- Enforces `BASIC` presence as a strictly positive fixed earning, allows non-negative percentages with no arbitrary upper cap (`PD-11`), rejects `GROSS`-based percentage earnings (`BR-13`), rejects negative values (`BR-11`), rejects duplicate component codes (`BR-29`), rejects deductions exceeding Gross (`BR-37`), and allows zero Net (`BR-38`).

## Verification on 2026-12-02

Commands run from `backend/`:
- `npm test`: 10 files, 51 tests passed (including 2 tests in `tests/salary-calculation/decimal.test.ts` and 8 tests in `tests/salary-calculation/salary-calculator.test.ts`).
- `npm run typecheck`: passed (`tsc --project tsconfig.tests.json`).
- `npm run build`: passed (`prisma generate && tsc`).
- `git diff --check`: passed.

Limitations: ESLint is not configured in `backend/`.
