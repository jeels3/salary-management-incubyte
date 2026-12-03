# HR registration and login

Status: the backend registration, login, session expiry, logout and protected-access flow is implemented and verified locally. React UI and deployment remain pending.

## Scope and traceability

The user requested HR registration and login after authorizing implementation with Fastify and Prisma, then explicitly requested completion of the backend flow. Authentication follows FR-09, BR-64 through BR-69 and AC-09.1 through AC-09.8. Public HR registration is an approved addition in this conversation.

Registration creates an HR account without exposing the password or password hash. Login verifies credentials and establishes a session. Protected endpoints require a valid, unexpired session. Logout invalidates the session. Employee self-service and advanced roles remain excluded.

## Existing implementation

The initial repository contained a registration service, a Prisma registration repository, a password hashing and verification module, registration and hashing tests, and HrUser and Session Prisma models. The first slice added login credential verification. The completed backend now has Fastify routes, Zod validation, a production password policy, session orchestration, Prisma login/session repositories, server bootstrap wiring and default protection for non-public routes.

The registration service normalizes email, rejects invalid input and duplicate accounts, accepts an injected password policy, stores a password hash and returns only account ID and email. Bootstrap supplies the approved production password policy; the older service unit-test length predicate remains an isolated dependency fixture. Integration tests verify the actual production wiring.

## Flow and boundaries

1. Registration validates credentials, applies the approved enrollment and password policies, hashes the password and saves the account through a repository.
2. Login looks up the account, verifies its password and rejects unknown accounts and incorrect passwords with the same invalid-credentials error. Successful credential verification returns only the public account to session orchestration.
3. Session orchestration creates a session using an explicit clock and configured lifetime. Persistence stores a token hash and expiry; password hashes and session token hashes are never returned to clients.
4. Protected endpoints validate session expiry and reject unauthenticated access. Logout invalidates the session.

Application services depend on repository and password-verification contracts. Prisma stays in infrastructure, Fastify and Zod stay at the HTTP boundary, and dependencies are assembled in bootstrap.

HTTP paths, request and response schemas, status codes and session transport must be recorded before implementing the routes. Credential-verification unit tests do not establish HTTP or database correctness.

## Approved decisions

- Anyone can register an HR account.
- Passwords must have at least eight characters, including uppercase, lowercase, a number and a symbol.
- Sessions last eight hours (fixed absolute lifetime, no sliding renewal).
- Authentication uses 15-minute EdDSA (`Ed25519`) JWT access tokens paired with rotating opaque refresh tokens and immediate session-family revocation on logout or token reuse.

These decisions were supplied by the user during implementation. The JWT + rotating refresh transport replaces the earlier opaque-only bearer design.

## Backend HTTP contract

Send JSON credentials as `{ "email": "hr@example.test", "password": "HrPass1!" }`. Email is trimmed and lowercased; passwords are preserved exactly. Unknown fields and non-string credentials are rejected. Registration does not automatically log in.

| Method and path | Access | Success | Failures |
| --- | --- | --- | --- |
| POST /auth/register | Public | 201, `{ "data": { "id": "uuid", "email": "hr@example.test" } }` | 400 invalid input or password policy; 409 duplicate email |
| POST /auth/login | Public | 200, `{ "data": { "account": { "id": "uuid", "email": "hr@example.test" }, "token": "jwt", "refreshToken": "opaque-token", "accessExpiresAt": "ISO-8601", "expiresAt": "ISO-8601" } }` | 400 malformed request; 401 invalid credentials |
| POST /auth/refresh | Public (refresh cookie or body) | 200, `{ "data": { "account": { "id": "uuid", "email": "hr@example.test" }, "token": "jwt", "refreshToken": "opaque-token", "accessExpiresAt": "ISO-8601", "expiresAt": "ISO-8601" } }` | 400 malformed request; 401 missing, invalid, expired, reused or revoked refresh token |
| GET /auth/me | Bearer/cookie JWT session | 200, `{ "data": { "id": "uuid", "email": "hr@example.test" } }` | 401 missing, invalid, expired or revoked session |
| GET /auth/session | Bearer/cookie JWT session | 200, `{ "data": { "account": { "id": "uuid", "email": "hr@example.test" }, "expiresAt": "ISO-8601" } }` | 401 missing, invalid, expired or revoked session |
| POST /auth/logout | Bearer/cookie JWT session or refresh cookie/body | 204, empty body; current session family revoked | 401 missing, invalid, expired or revoked session |
| GET /health | Public | 200, existing health response | No database information returned |

Errors use `{ "error": { "code": "ERROR_CODE", "message": "Public error message" } }`. Unexpected errors return 500 with a generic message. Authentication responses use `Cache-Control: no-store`. Protected responses include no password hash or refresh token hash. Invalid login uses the same error for an unknown email and incorrect password.

Use `Authorization: Bearer <jwt>` or the `acme_access` `HttpOnly` cookie (`SameSite=Lax; Path=/; Max-Age=900`, plus `Secure` over HTTPS / production) for protected requests. `POST /auth/login` and `POST /auth/refresh` set both `acme_access` and `acme_refresh` (`HttpOnly; SameSite=Lax; Path=/; Max-Age=28800`) cookies alongside the JSON response. Access tokens are EdDSA (`Ed25519`) JWTs carrying `sub`, `email`, `sid`, `jti`, `iss`, `aud`, `iat`, and `exp` (15 minutes, capped at the 8-hour session expiry). Refresh tokens are 32 random bytes encoded as base64url; only their SHA-256 hash is persisted in PostgreSQL. Reusing a previously rotated refresh token revokes the entire session family (`sid`), immediately invalidating all access JWTs and refresh tokens for that login. Logout revokes only the presented session family and clears both cookies (`Max-Age=0`). Tokens must not appear in URLs or logs.

All routes except the exact public routes above require authentication by default, including future salary APIs. An authenticated request for an unimplemented route still returns 404. This work implements the backend flow; the repository has no React application yet.

## Incremental Vitest scenarios

| Behaviour | Traceability | Boundary |
| --- | --- | --- |
| Reject an unknown HR email without returning an account | AC-09.2 | Login service |
| Accept a correct password and return only ID and email | AC-09.1, BR-65 | Login service |
| Reject an incorrect password with the same error as an unknown email | AC-09.2 | Login service |
| Validate registration, reject duplicates and persist only a password hash | User-requested registration, BR-65, BR-66 | Existing service tests, then PostgreSQL integration |
| Reject unauthenticated requests to protected employee endpoints | AC-09.3, BR-64 | API integration |
| Create, expire and invalidate sessions using an explicit clock | AC-09.1, AC-09.4, AC-09.5 | Service and persistence integration |
| Complete registration and login through the UI | FR-09 | End-to-end |

Write and run one failing test, implement the smallest behaviour, then refactor and run regressions before selecting the next scenario. No human review or full-flow verification is claimed.

## Initial credential-verification slice on 2026-12-02

Commands below ran from `backend`.

- `npm ci --no-audit --no-fund`: installed the locked dependencies after the sandbox cache restriction required an approved download. No dependency versions were changed.
- `npm test -- tests/auth/login.test.ts`: the initial run could not start a worker inside the sandbox. The approved rerun failed because the login service module did not exist; no assertions executed on that run. After adding the service, the unknown-account test passed.
- The valid-password test then failed because the service rejected valid credentials. Its implementation made both tests pass.
- The incorrect-password test then failed because the service returned an account when password verification returned false. Its implementation now rejects those credentials.
- `npm test`: all 13 tests in three files passed, including the existing registration and password-hashing tests and three new login tests.
- `npm run build`: Prisma client generation and TypeScript compilation passed after an approved rerun allowed the Prisma engine download. No migration was applied.
- `git diff --check`: passed.
- `postman status`: could not start because a managed Private Cloud manifest could not be read. No Postman workspace was initialized or changed; Vitest verification did not depend on Postman.

At that initial stage, HTTP/database wiring and the approved password/session policies were still pending. The subsequent implementation and verification are recorded below.

## Completed backend verification on 2026-12-02

Each new behaviour was added incrementally: production password policy, token-hash persistence and eight-hour lifetime, expiry rejection, unauthenticated employee access, public registration, request-error mapping, login session creation, authenticated profile access, logout revocation and consistent not-found responses. Expected failures were observed before implementation. Newly introduced modules initially failed at import; those runs did not execute assertions. Existing service behaviours and additional error boundaries were then verified as regressions.

- Installed Zod, Supertest and Supertest types, updating `package.json` and the lockfile. No existing package version declarations were upgraded.
- `docker compose up -d --wait db`: started local PostgreSQL 17.
- `npm run db:migrate` with the documented local development URL: applied the existing authentication-table migration. No destructive migration was introduced.
- `npm test`: 31 tests passed across six files. API tests send HTTP requests through Supertest and use deterministic in-memory repository fixtures; they cover registration, login, expiry, current-account access, logout, error handling and default route protection. Existing registration and real password-hashing tests also pass.
- `npm run test:integration` with `TEST_DATABASE_URL` set to local PostgreSQL: three tests passed. These exercise the production Fastify/Prisma/password-hashing/session wiring, token-hash storage, expiry/logout, duplicate inserts and the session foreign key. Each test rolls back its synthetic fixtures. Duplicate writes are issued concurrently on one transaction connection; this does not claim separate-transaction contention/load testing.
- `npm run typecheck`: application code, tests and Vitest configuration passed strict TypeScript checking.
- `npm run build`: Prisma generation and production TypeScript compilation passed.
- `git diff --check`: passed.
- The OpenAPI contract is in [backend/openapi.json](../../backend/openapi.json); it is maintained with this document and the API tests. No generated Postman collection or workspace publication is claimed.

Limitations: Vitest does not declare support for the currently installed Node 25.9.0, although these runs passed. ESLint is not configured. React UI, browser end-to-end tests and deployment were not part of this backend implementation. The existing Prisma 7.8.0 dependency tree reports eight npm advisories (five high, three moderate), including Prisma CLI/configuration dependencies; these were recorded rather than forcing an unrelated Prisma version upgrade. No production security audit or human review is claimed.
