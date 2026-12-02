# AI Agent Instructions

## Context and authority

This repository is an Incubyte assessment for ACME. The original assessment governs delivery expectations; the approved product scope is in `requirements.md`. Read the relevant functional specification, business rules and acceptance criteria before working. Later approved decisions supersede older drafts. If documents conflict, stop and ask; do not silently choose. Pending decisions in the specifications are not approved requirements.

## Current phase

Implementation is authorized within the approved assessment scope. Follow the TDD workflow below for each behaviour. Inspect the existing backend before making changes; do not recreate existing setup or invent implementation status. Deployment and destructive database operations still require approval.

## Technology and architecture

-   Use strict TypeScript on Node.js, Fastify for the backend, React.js for the UI and PostgreSQL with Prisma ORM and its PostgreSQL adapter for persistence.
-   Use Vitest for unit tests, Supertest for API tests and Zod for request validation. These are development standards, not claims that all tools are installed or configured.
-   Use a lightweight modular clean architecture and a modular monolith organized by business feature. Do not introduce microservices or excessive scaffolding.
-   Keep entities, value objects where necessary, business rules, repository interfaces and domain errors in the domain layer.
-   Keep use cases, application services, DTOs and workflow orchestration in the application layer.
-   Keep Prisma-backed repositories, database queries and external integrations in infrastructure.
-   Keep Fastify route handlers, routes, request validation and HTTP responses in presentation. Keep handlers thin and responsible only for HTTP concerns.
-   Wire dependencies and initialize the application and database in one bootstrap composition root.

## Repository pattern and dependency injection

-   Access application data through repositories. Application services must not execute SQL or access Prisma directly.
-   Define repository interfaces independently of Prisma and PostgreSQL; implement them in infrastructure.
-   Use constructor-based dependency injection and create dependencies in one composition root. Do not instantiate repositories in application services.
-   Use manual dependency injection; add a DI framework only when justified.

## Engineering principles

-   Use names that describe the domain concept and intent for variables, functions, methods, types, interfaces, and errors.
-   Do not add comments to application code or tests. Express intent through clear naming, small functions, and focused tests. Document decisions in Markdown.
-   Keep code readable and cohesive. Give each module a clear responsibility and apply SOLID principles where they improve clarity or testability.
-   Use TypeScript generics when an operation already serves multiple concrete types and the generic preserves type safety. Keep single-use logic concrete.
-   Prefer simple, readable TypeScript, explicit domain concepts and small cohesive modules.
-   Use strict typing; avoid `any`, speculative abstractions and unnecessary dependencies.
-   Keep financial calculations independent of HTTP, database and UI concerns.
-   Use decimal-safe money arithmetic, explicit currencies and deterministic date inputs. Never assume binary floating point is safe for monetary calculations.
-   Preserve historical salary snapshots; template and master changes must not mutate existing assignments.
-   Validate inputs and enforce database constraints and transactions where needed.
-   Apply SOLID where useful: keep responsibilities focused, extend behaviour without unnecessary changes, honor interface contracts, prefer small interfaces and depend on abstractions at infrastructure boundaries.
-   Use async/await, avoid deep nesting and duplicated business logic, and use consistent error handling.
-   Follow DRY, KISS and YAGNI. Avoid magic numbers, unexplained constants and generic base classes without demonstrated common behaviour.
-   Separate salary calculation policies from orchestration. Handle date boundaries explicitly and respect approved proration, revision, joining-date and last-working-date policies.
-   Use dedicated calculators or strategies only when they provide actual value.

## Database and API standards

-   Use Prisma for database access and Prisma migrations for schema changes. Parameterize necessary raw SQL; never interpolate untrusted values.
-   Enforce primary keys, foreign keys and uniqueness, and use transactions for atomic operations.
-   Reuse the Prisma client and its PostgreSQL adapter connection pool. Avoid N+1 queries and add appropriate indexes.
-   Keep database configuration in environment variables; never hardcode credentials.
-   Use RESTful conventions, Zod request validation, consistent response structures and appropriate HTTP status codes.
-   Centralize error handling. Do not expose stack traces or sensitive database errors.

## TDD workflow

1.  Read the relevant FR, BR and AC identifiers. Clarify ambiguity before implementation.
2.  Select one small behaviour and state the expected outcome.
3.  RED: write one meaningful failing test, run it and verify failure is for the expected reason.
4.  GREEN: implement the minimum behaviour and run the test and relevant regression suite.
5.  REFACTOR: improve structure without changing behaviour; rerun tests.
6.  Report actual commands, outcomes, changed files and remaining risks. Request review before proceeding if instructed.

Do not generate all tests and all implementation in one large batch. Do not weaken assertions, skip tests or alter requirements to hide failures. Never claim a test ran if it did not.

## Testing standards

Use deterministic fixtures and explicit clocks; avoid live FX, real employee data, external network dependencies and unnecessary mocks in domain tests. Test observable behaviour, boundaries and failures. Test application services independently with mocked repository dependencies where needed. Use integration tests for actual Prisma-backed PostgreSQL repository behaviour, constraints and transactions; API tests for endpoints, authorization, validation and HTTP responses; UI and end-to-end tests for critical workflows. Prioritize business rules and salary calculations, and do not write meaningless tests to increase coverage or skip essential database integration tests for the deadline.

## Agent working rules

-   Before each feature, read the assessment requirements and relevant FR, BR and AC identifiers, inspect the project, identify affected modules, explain the intended implementation briefly and identify test scenarios.
-   Modify only relevant files, preserve existing functionality, and avoid unrelated rewrites, unnecessary files and duplicated features. Do not silently change approved business decisions.
-   After implementation, run relevant unit and integration tests, TypeScript type checking and ESLint. If a check is unavailable or unconfigured, report that limitation explicitly instead of claiming success.
-   Fix failures caused by the changes and report actual commands, outcomes, modified files, unresolved assumptions and known limitations.

## Delivery priorities

Work within the assessment's one-day delivery constraint. Prioritize mandatory requirements, salary correctness, database integrity, essential tests and working APIs. Keep architecture, error handling, documentation and refactoring practical. Avoid advanced abstractions, additional infrastructure, unrequested optimization and out-of-scope features. Choose the simplest maintainable solution that satisfies the approved requirements; time pressure does not waive correctness or essential verification.

## Security and data

Protect salary APIs from the first exposed feature. Hash passwords, keep secrets out of Git, avoid logging compensation or credentials, use synthetic seed data, and validate authorization on the server. Do not deploy or perform destructive database operations without approval.

## Git and AI evidence

Keep changes small and reviewable; preserve user changes. Suggest meaningful commit messages; commit only when authorized. Never rewrite history or fabricate commits. Record significant prompts, decisions, alternatives and human verification. Update docs when approved behaviour changes.

## Definition of done

A feature has traceable requirements, passing meaningful tests, reviewed implementation, relevant error handling, no known unresolved rule affecting it, updated documentation and a concise report of verification and limitations.

Business logic is independent of HTTP and persistence, database operations use repositories, dependencies are injected, input validation is implemented and TypeScript compilation succeeds. Verify that no unrelated functionality is broken and no unapproved business assumptions have been introduced.
