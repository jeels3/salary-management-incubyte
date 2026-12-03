# ACME Salary Management System

**Status:** Backend HR registration, login, session expiry, logout and protected API access are implemented. Compensation features and the React UI are pending.

## Overview

ACME manages compensation for approximately 10,000 employees across multiple countries using Excel. This assessment aims to centralize salary management and enable HR to answer questions about how the organization pays people.

## Scope

Employee management, configurable salary components, reusable templates, employee overrides, effective-dated salary history, monthly salary calculation and proration, manual payroll generation with a configurable payday, fixed exchange rates, compensation analytics and HR authentication.

## Technology

The backend uses Node.js, strict TypeScript, Fastify, Prisma and PostgreSQL, with Zod validation and Vitest/Supertest tests. The frontend will use React.js. Keep salary calculations in TypeScript modules independent of HTTP, React and persistence.

## Documentation

| File | Purpose |
| --- | --- |
| [Interview task](Interview-Task.docx) | Assessment brief and submission instructions |
| [AGENTS.md](AGENTS.md) | Engineering and TDD instructions |
| [Requirements](requirements.md) | One-page product scope |
| [Specifications](specifications.md) | Functional requirements and approved payroll decisions |
| [Business rules](business-rules.md) | Domain constraints |
| [Acceptance criteria](acceptance-criteria.md) | Observable behaviors and test priorities |
| [HR authentication](docs/features/hr-authentication.md) | Registration, password and session decisions and verification |
| [Architecture and trade-offs](docs/architecture.md) | System diagram, layer boundaries, trade-offs and 10k-employee scaling |
| [Authentication API contract](backend/openapi.json) | OpenAPI request, response and bearer-session contract |

## Test-driven development

1. Pick one observable behavior and record its FR, BR and AC references. Resolve any pending decision that affects it.
2. **Red.** Write one failing test and run it. Verify that the failure demonstrates the missing behavior.
3. **Green.** Implement the smallest change that satisfies the test. Rerun it and the relevant regression suite.
4. **Refactor.** Improve the structure while preserving behavior. Rerun the relevant tests and integrate the working slice.
5. Record the commands and outcomes. Make small, meaningful commits when authorized. For significant AI assistance, capture the prompt, decision, and human verification.

Use deterministic domain unit tests for salary and date rules, Node.js API and PostgreSQL integration tests for authorization and persistence, and a React.js end-to-end check of the HR workflow.

## Setup, tests and deployment

Start PostgreSQL from the repository root, then install and start the backend. Use Node.js 22.12+, 24 or 26+ (Vitest does not declare Node 25 support) and Docker Compose.

```powershell
docker compose up -d --wait db
Set-Location backend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm ci
npm run db:setup
npm run build
npm run dev
```

`npm run db:setup` applies Prisma migrations (`db:migrate`) and runs the deterministic 10,000-employee synthetic seeder (`db:seed`). On server startup (`npm run dev` or `npm start`), `AUTO_SEED=true` (the default) also automatically seeds the database if the `employees` table is empty.

The API listens on http://127.0.0.1:3000. Request `GET /health` to check the API process. PostgreSQL listens on `127.0.0.1:55432`. The initial Prisma migration creates `hr_users` and `sessions`. Use the example database credentials only for local development.

Anyone can register through `POST /auth/register` with JSON email and password. Passwords require at least eight characters with uppercase, lowercase, a number and a symbol. Then call `POST /auth/login` with the same credentials. It returns `data.token` and `data.expiresAt`. Use `Authorization: Bearer <token>` for `GET /auth/me`, `POST /auth/logout` and future protected APIs. Sessions expire after eight hours and logout revokes the current token. Registration does not automatically log in. Use HTTPS in production and keep tokens out of URLs and logs.

Run checks from `backend`:

```powershell
npm test
npm run typecheck
npm run build
$env:TEST_DATABASE_URL = 'postgresql://acme:acme_local_dev@127.0.0.1:55432/acme_salary'
npm run test:integration
```

Integration tests require the migrated local database. They use synthetic records inside transactions and roll those transactions back. ESLint is not configured. No deployment or UI end-to-end verification is included in this backend slice.

## Assessment deliverables

One-page requirements, working backend and UI, relational database, seed script for 10,000 employees, deployed application, video demo, meaningful deterministic unit tests, incremental Git history and supporting engineering artifacts. Use AI intentionally and review its output.

## 24-hour delivery plan

| Hours | Checkpoint |
| --- | --- |
| 0–2 | Confirm the first slice and its acceptance criteria, review architecture, and confirm the Git repository and deployment path. |
| 2–7 | Drive HR access and employee listing through TDD. Load 10,000 synthetic employees and verify the first deployed slice once authorized. |
| 7–14 | Build salary assignment, calculation and history in small TDD cycles. |
| 14–19 | Complete the reporting workflow and verify it with seeded data. Rehearse the deployed HR workflow. |
| 19–24 | Run final tests and a clean setup check, fix defects, record the video, and prepare the repository link for the original email. |

These checkpoints prioritize the demo workflow. Review any proposed scope reductions before implementing affected behavior. Confirm release gaps as soon as they threaten the deadline.
