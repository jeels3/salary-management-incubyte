# FR-07: Currency & FX Rate Management

Status: `FR-07` backend currency management, effective-dated FX rates, pure decimal-safe USD conversion, PostgreSQL integration tests, OpenAPI contract, and React frontend (`/fx-rates`) with Playwright E2E coverage are implemented and verified locally.

## Scope and Traceability

Implements `FR-07` (`BR-55`–`BR-60`, `PD-07`, `PD-08`, `AC-07.1`–`AC-07.6`).

- Backend endpoints:
  - `GET /currencies?includeInactive=true|false`
  - `POST /currencies`
  - `PATCH /currencies/:code`
  - `GET /fx-rates?currencyCode=&asOf=`
  - `POST /fx-rates`
  - `GET /fx-rates/applicable?currencyCode=&asOf=`
  - `POST /fx-rates/convert`
- Rate convention: local units per USD (`USD = localAmount / ratePerUsd`), rounded `HALF_UP` at 2 decimals using exact `BigInt` rational division.
- `USD` always uses identity rate `1` and cannot be deactivated or given conflicting FX rates.
- Selects the latest rate effective on or before `asOf` (`<= periodEnd`) and returns `conversionAvailable: false` (`usdAmount: null`) when no rate is configured (`AC-07.3`, `BR-60`).
- Duplicate `(currencyCode, effectiveDate)` returns `409 FX_RATE_ALREADY_EXISTS` so historical rates remain immutable; finalized payroll snapshots store their own `applied_fx_rate` and `fx_rate_id`.
- Frontend UI (`/fx-rates`):
  - `frontend/src/features/fx/pages/FxRatesPage.tsx` provides protected sections for `Supported currencies` (create and activate/deactivate with `USD` protected), `Exchange rates` (record effective-dated `ratePerUsd` values and validate positive numbers / duplicates), and `USD conversion tester` (check effective lookup `<= asOf` and unavailable states).
  - Accessible from the primary workspace navigation (`FX Rates`) and the `/workspace` overview card.
