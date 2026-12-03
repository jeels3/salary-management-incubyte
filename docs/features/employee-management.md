# FR-01: Employee Management

Status: backend `FR-01` employee management endpoints, domain validation, Prisma persistence, and tests are implemented and verified locally. Current/historical salary structure retrieval on employee views will extend once `FR-03`/`FR-04` are implemented.

## Scope and Traceability

Implements `FR-01` (`BR-01`–`BR-07`, `BR-54`, `PD-10`, `AC-01.1`–`AC-01.8`, `AC-09.3`, `NFR-01`).

- HR can create, view, update, search by name/employee code, filter by country/department/employment type/status, sort, paginate, deactivate (with `lastWorkingDate`), and reactivate employees.
- All `/employees` endpoints require a valid HR Bearer session (`BR-64`, `AC-09.3`).
- Employment dates (`startDate`, `endDate`) live on `EmploymentPeriod`, preserving full employment history across termination and reactivation (`PD-10`, `AC-01.8`).
- Historical salary retrieval (`GET /employees/:id`) returns employee profile and employment periods now, and will be extended once `FR-03`/`FR-04` salary structures are implemented.

## Clean Architecture Layout (`backend/src/employees/`)

1. **Domain (`domain/`)**
   - `employee.types.ts`: Entities (`Employee`, `EmploymentPeriod`, `EmployeeWithPeriods`), DTO inputs, query/pagination types, and error codes.
   - `employee.errors.ts`: `EmployeeError` with explicit domain error codes.
   - `employee.validation.ts`: Pure normalization and validation functions (uppercase `employeeCode`, lowercase `email`, non-blank text checks, `YYYY-MM-DD` calendar date validation, date-order checks) independent of HTTP and Prisma.
   - `employee.repository.ts`: `EmployeeRepository` interface independent of Prisma/PostgreSQL.
2. **Application (`application/`)**
   - `employee.service.ts`: `EmployeeService` orchestrating create, list, get, update, deactivate, and reactivate use cases via constructor-injected `EmployeeRepository`.
3. **Infrastructure (`infrastructure/`)**
   - `prisma-employee.repository.ts`: `PrismaEmployeeRepository` implementing `EmployeeRepository` with PostgreSQL transactions, case-insensitive uniqueness mapping, indexed search/filtering, and invalidation of future `ACTIVE` salary structures on termination (`effectiveFrom > lastWorkingDate`).
4. **Presentation (`presentation/` + `src/http/error-handler.ts`)**
   - `employee.schemas.ts`: Zod strict request/query validation schemas.
   - `employee.routes.ts`: Thin Fastify route handlers delegating to `EmployeeService`.
   - `src/http/error-handler.ts`: Centralized error mapping shared across `auth` and `employees`.
5. **Composition (`employees.ts`, `app.ts`, `server.ts`)**
   - `createEmployeeService(database)` assembles repository and service; `buildApp` registers `/employees` routes behind the `onRequest` Bearer session check.

## HTTP Contract

All routes require `Authorization: Bearer <token>`.

| Method & Path | Success | Failures |
| --- | --- | --- |
| `GET /employees` | `200`, `{ "data": { "items": [...], "pagination": { "page", "pageSize", "total", "totalPages" } } }` | `400`, `401` |
| `POST /employees` | `201`, `{ "data": EmployeeWithPeriods }` | `400`, `401`, `409` |
| `GET /employees/:id` | `200`, `{ "data": EmployeeWithPeriods }` | `400`, `401`, `404` |
| `PATCH /employees/:id` | `200`, `{ "data": EmployeeWithPeriods }` | `400`, `401`, `404`, `409` |
| `POST /employees/:id/deactivate` | `200`, `{ "data": EmployeeWithPeriods }` | `400`, `401`, `404`, `409` |
| `POST /employees/:id/reactivate` | `200`, `{ "data": EmployeeWithPeriods }` | `400`, `401`, `404`, `409` |

### Date & Normalization Rules

- `employeeCode`: trimmed and uppercased (`BR-01`, case-insensitive uniqueness).
- `email`: trimmed and lowercased (`BR-02`, case-insensitive uniqueness).
- Dates (`joiningDate`, `lastWorkingDate`): strict `YYYY-MM-DD` calendar dates (`BR-04`, `BR-05`).
- Deactivation requires `lastWorkingDate >= activePeriod.startDate`, sets `Employee.status = INACTIVE`, closes the active `EmploymentPeriod.endDate`, and invalidates any `ACTIVE` `SalaryStructure` with `effectiveFrom > lastWorkingDate` (`PD-10`).
- Reactivation requires `Employee.status = INACTIVE` and `joiningDate > latestPeriod.endDate` (non-overlapping per `excl_employment_periods_no_overlap`), sets `Employee.status = ACTIVE`, and opens a new `EmploymentPeriod`.


## Verification on 2026-12-02

Commands run from `backend/`:
- `npm test`: 8 files, 41 tests passed (including `tests/employees/employee-service.test.ts` and `tests/employees/employee-api.test.ts`).
- `npm run typecheck`: passed (`tsc --project tsconfig.tests.json`).
- `npm run build`: passed (`prisma generate && tsc`).
- `npm run test:integration` with `TEST_DATABASE_URL`: 2 files, 5 tests passed (including `tests/integration/employees.test.ts`, verifying PostgreSQL persistence, case-insensitive unique indexes, search/filter/sort, future `SalaryStructure` invalidation on termination, reactivation period history, and `excl_employment_periods_no_overlap`).

Limitations: ESLint is not configured in `backend/`. Frontend employee screens (`frontend/src/features/employees/*`) are implemented and verified with Playwright E2E (`desktop` and `mobile`), ESLint, TypeScript, and Vite production build against the running local servers (`E2E_REUSE_SERVER=1`).
