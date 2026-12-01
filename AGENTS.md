# AI Agent Instructions

## Context and authority

This repository is an Incubyte assessment for ACME. The original assessment governs delivery expectations; the approved product scope is in `requirements.md`. Read the relevant functional specification, business rules and acceptance criteria before working. Later approved decisions supersede older drafts. If documents conflict, stop and ask; do not silently choose. Pending decisions in the specifications are not approved requirements.

## Current phase

Planning only. Do not initialize application code, dependencies, migrations or infrastructure until explicitly authorized. Do not invent implementation status.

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

## TDD workflow

1.  Read the relevant FR, BR and AC identifiers. Clarify ambiguity before implementation.
2.  Select one small behaviour and state the expected outcome.
3.  RED: write one meaningful failing test, run it and verify failure is for the expected reason.
4.  GREEN: implement the minimum behaviour and run the test and relevant regression suite.
5.  REFACTOR: improve structure without changing behaviour; rerun tests.
6.  Report actual commands, outcomes, changed files and remaining risks. Request review before proceeding if instructed.

Do not generate all tests and all implementation in one large batch. Do not weaken assertions, skip tests or alter requirements to hide failures. Never claim a test ran if it did not.

## Testing standards

Use deterministic fixtures and explicit clocks; avoid live FX, real employee data, external network dependencies and unnecessary mocks in domain tests. Test observable behaviour, boundaries and failures. Use integration tests for PostgreSQL constraints, transactions and API access; UI and end-to-end tests for critical workflows. Choose tools after architecture approval.

## Security and data

Protect salary APIs from the first exposed feature. Hash passwords, keep secrets out of Git, avoid logging compensation or credentials, use synthetic seed data, and validate authorization on the server. Do not deploy or perform destructive database operations without approval.

## Git and AI evidence

Keep changes small and reviewable; preserve user changes. Suggest meaningful commit messages; commit only when authorized. Never rewrite history or fabricate commits. Record significant prompts, decisions, alternatives and human verification. Update docs when approved behaviour changes.

## Definition of done

A feature has traceable requirements, passing meaningful tests, reviewed implementation, relevant error handling, no known unresolved rule affecting it, updated documentation and a concise report of verification and limitations.
