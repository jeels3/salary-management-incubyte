# Frontend instructions

The user approved removing frontend unit and component tests. Use Playwright browser tests for critical frontend workflows rather than adding Vitest, Testing Library or jsdom. Continue incremental test-first development using browser tests for behaviour changes. Run frontend type checking, ESLint and the production build for relevant changes.

This decision applies only to the frontend. Preserve backend unit, API and PostgreSQL integration tests and their tooling.
