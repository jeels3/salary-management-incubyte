# ACME Salary Management System — Architecture, Trade-offs & Performance

## System Architecture

The application is structured as a **modular monolith** organized by business feature rather than technical layers at the root, keeping each feature cohesive while preserving strict clean-architecture boundaries.

```mermaid
flowchart LR
  UI["React SPA (Vite + TypeScript)"] -->|HTTPS / Cookie + Bearer JWT| API["Fastify Presentation Layer (Routes + Zod)"]
  API --> APP["Application Services (Use Cases & Orchestration)"]
  APP --> DOM["Pure Domain Layer (Entities, Rules, BigInt Calculators)"]
  APP --> REPO["Repository Interfaces"]
  REPO -.->|Implemented by| INFRA["Prisma + PostgreSQL Infrastructure"]
  INFRA --> DB[("PostgreSQL 17 (pg_trgm, btree_gist)")]
  SEED["Synthetic 10k Seeder (seedIfEmpty / db:seed)"] -->|Batched createMany| INFRA
```

### Feature Modules & Layer Responsibilities

| Layer | Responsibility | Examples in Codebase |
| :--- | :--- | :--- |
| **Presentation** | Thin HTTP handlers, Zod request validation, cookie/auth extraction, centralized error mapping | `backend/src/app.ts`, `backend/src/*/presentation/*.routes.ts`, `backend/src/auth/http/` |
| **Application** | Workflow orchestration, DTO mapping, batching, dependency injection via repository interfaces | `backend/src/*/application/*.service.ts`, `backend/src/auth/services/` |
| **Domain** | Pure TypeScript entities, validation rules, `BigInt` rational decimal math, salary/payroll calculators | `backend/src/salary-calculation/domain/`, `backend/src/payroll/domain/`, `backend/src/salary-structures/domain/` |
| **Infrastructure** | Prisma repositories, parameterized SQL aggregations, PostgreSQL adapter connection pool | `backend/src/*/infrastructure/prisma-*.repository.ts`, `backend/src/db.ts` |
| **Composition Root** | Environment validation, dependency wiring, optional first-run auto-seeding | `backend/src/server.ts`, `backend/src/*/*.ts` factory modules |

- **Frontend (`frontend/src/`)**: Feature-sliced React SPA (`auth`, `employees`, `salary-components`, `salary-templates`, `salary-structures`, `fx`, `payroll`, `analytics`) backed by a shared typed API client (`frontend/src/shared/api/api-client.ts`) and Zod response/form schemas.

---

## Key Architectural Decisions & Trade-Offs

| Decision | Chosen Approach | Alternative Rejected | Rationale & Trade-Off |
| :--- | :--- | :--- | :--- |
| **Service Topology** | Modular monolith in one Fastify process | Microservices per domain | Fits single-day delivery and transactional integrity across employees, structures, and payroll without distributed sagas. |
| **Monetary Arithmetic** | Pure `BigInt` rational `DecimalFraction` (`numerator / denominator`) with explicit half-up rounding | IEEE-754 `number` floats or adding external math libraries | Eliminates binary floating-point rounding drift and keeps domain logic dependency-free and deterministic. |
| **Snapshot Immutability** | Copy template/master values into `salary_structure_components` and `payroll_record_components` + employee snapshots on `payroll_records` | Joining live component/employee tables at report time | Guarantees historical reproducibility when masters, FX rates, or employee departments change later; trades slightly more storage for audit accuracy. |
| **Date-Range Integrity** | PostgreSQL `EXCLUDE USING gist` (`excl_employment_periods_no_overlap`, `excl_salary_structures_no_overlap`) and `CHECK` constraints | Application-only overlap checks | Enforces non-overlapping employment periods and active salary revisions at the database level even under concurrent requests. |
| **Analytics Aggregation** | Parameterized PostgreSQL `$queryRaw` queries (`COUNT`, `SUM`, `AVG`, `PERCENTILE_CONT`, `WIDTH_BUCKET`) | Fetching 10,000+ payroll rows into Node.js memory | Meets sub-2s analytics response times for 10,000+ records in one database round-trip; requires careful SQL parameterization. |
| **Auth Session Design** | EdDSA (`Ed25519`) JWT access tokens + rotating refresh tokens persisted in PostgreSQL `sessions` / `refresh_tokens` | Stateless long-lived JWTs only | Keeps revocation and logout enforceable server-side while supporting fast stateless-style access token verification. |
| **Seeding Strategy** | Idempotent batched TypeScript seeder (`seedDatabase` / `seedIfEmpty`) triggered via `db:seed` or first-boot `AUTO_SEED=true` | Embedding 10,000 rows in a SQL migration | Keeps Prisma migrations purely schema-focused, leaves transaction-rolled-back integration tests isolated, and auto-populates fresh clones on startup. |

---

## Performance Considerations for 10,000 Employees

1. **Substring Search (`pg_trgm`)**:
   - `employees.full_name` and `employees.employee_code` are indexed with GIN trigram indexes (`idx_employees_full_name_trgm`, `idx_employees_code_trgm`) alongside composite B-tree indexes (`[status, country, department, employmentType]`) for fast paginated directory filtering.
2. **Queued Payroll Generation (Redis + BullMQ Worker Pool & Bulk Writes)**:
   - `POST /payroll/generate` creates a durable `payroll_runs` row (`QUEUED`) and enqueues a planning job onto BullMQ (`payroll-generation`). A coordinator job chunks eligible employee IDs into 200-employee batches, and a BullMQ worker pool processes batches concurrently (`PAYROLL_WORKER_CONCURRENCY`) using the atomic `buildPayrollUpsert` PostgreSQL transaction. Each completed batch atomically updates run counters and appends `PayrollRunSkippedEntry` details into `payroll_runs.skipped` (`JSONB`).
3. **Database-Side Analytics**:
   - `PrismaAnalyticsRepository` computes headcount, totals, averages, medians, min/max, 5-band distributions, monthly trends, and component/country/department breakdowns directly in PostgreSQL over indexed `FINALIZED` snapshots.
