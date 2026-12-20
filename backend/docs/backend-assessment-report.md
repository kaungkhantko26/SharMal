# Shar Mal - Backend Assessment Report

## Revised after implementation and local verification

**Verification date:** 20 December 2026 (UTC)

**Starting revision:** `06f9ffe` - resolved PR #3 merge

**Implementation branch:** `codex/backend-readiness-improvements`

**Scope:** the uploaded assessment's verification checklist. Account-creation protections are excluded, as requested.

The backend remains a single Express/TypeScript application with Prisma and Neon PostgreSQL. This revision closes the main code-level gaps identified in the assessment: unbounded public listing reads, moderation races, non-atomic report limits, broad public serialization, missing administrative audit history, database readiness and incomplete cleanup.

**Assessment:** the code has stronger consistency, privacy boundaries and operational tooling, with passing local verification. It is ready for maintainer review and staging validation. Production readiness is not yet established: hosting settings, actual migrations, Google, email delivery, monitoring, recovery and scheduled execution still need live evidence. Four high-severity dependency audit entries also remain unresolved.

| Verified improvement | Evidence |
| --- | --- |
| Bounded reads and server search | Public legacy reads cap at 100; explicit pages cap at 50; browser checks verify on-demand results |
| Transactional moderation and auditing | Real PostgreSQL edit/approval/restoration races and audit rollback checks |
| Shared report quota | Ten concurrent requests produce five accepted reports and five 429 responses |
| Readiness and cleanup | Dependency success/failure tests, rejected credentials, authenticated execution |
| Regression coverage | 20 unit/API tests, three integration tests, backend/frontend builds and SEO checks |
| Local recovery drill | PostgreSQL dump restored into a separate local database; all 21 migrations present |

The original assessment and pre-existing Git history were preserved. No production data was migrated, cleaned up or deleted, and no production deployment was performed.

<!-- pagebreak -->

## 1. Architecture and code organization

Request flow: **frontend -> Express routes -> validation/access checks -> services and Prisma -> PostgreSQL**. Services also call Google identity verification, Resend email delivery and Gemini recommendations.

The application keeps routes, validators, middleware, services and database configuration separate. This is suitable for the current product and does not need microservices. Moderation is now extracted into an agent-review service; audit writes share a small transaction-aware helper. Some admin and roommate queries remain in routes. A complete service-layer refactor is deferred, rather than mixed into correctness fixes.

## 2. Database design

| Entity group | Responsibility |
| --- | --- |
| User, Session, PasswordResetToken | Identity, sessions, account recovery and agent profile fields |
| Township, Listing, Photo | Rental inventory, coverage, pricing, status and image references |
| RoommatePost, Report | Member roommate posts and visitor listing reports |
| RateLimit, Event | Shared counters and short-lived security/server events |
| AdminAudit - new | Separate history of administrative mutations |

Migration `20261221090000_backend_readiness` adds AdminAudit, timestamp/actor lookup indexes and expiry indexes on Session, PasswordResetToken and RateLimit. Existing records and tables remain intact. All 21 migrations applied successfully on isolated PostgreSQL 16, migration status was up to date and the schema comparison was empty.

Audit actor IDs deliberately have no cascading User relation, so deleting an account does not erase the historical actor identifier. Audit records exclude phone numbers, images and tokens. A formal retention policy and least-privilege database access remain required.

Profile and agent images still use small JPEG data URLs in PostgreSQL. Object storage and a separate agent profile table remain sensible future changes if image volume or agent features expand. No query-plan or production capacity claim follows from adding indexes alone.

<!-- pagebreak -->

## 3. Authentication and account management

The existing system supports email/password registration, Google sign-in, explicit account linking, logout, profile photos and password recovery through Resend. Sessions last 30 days. Recovery links expire after 30 minutes, are single-use and invalidate prior sessions when consumed. Ordinary authenticated lookups avoid loading photo columns.

This work does not add email verification, Turnstile, signup-specific quotas or a user-facing device/session manager. Those items are explicitly outside the selected scope. Live Google configuration and actual reset-email delivery remain unverified.

## 4. Authorization and privacy

ADMIN role checks protect administration and the new paginated audit endpoint. Public listing collections exclude contact numbers. Listing detail requires a valid session plus listing consent before returning a number. Public agent collections exclude phone numbers; approved agent detail contacts require sign-in. Roommate posts require authentication and use owner/consent rules for phones.

The listing serializer now names allowed fields explicitly, including nested township and photo fields. Future internal database columns cannot silently appear in public JSON through an object spread. Tests include synthetic private fields and verify that those fields are omitted. Existing privacy tests continue to pass. Private and personalized endpoints remain no-store.

## 5. Listing and agent workflows

Listing creation, updates and photo replacement remain transactional. Changing the contact number resets consent unless renewed explicitly. Reviewed listings require a checked date. Soft deletion and restoration remain available.

Agent approval, rejection and restoration now acquire the same User row lock as agent identity edits, then read and update inside one transaction. Real PostgreSQL tests exercise ten edit/approval races and ten edit/restoration races and check valid serialized outcomes.

Listing mutations, agent decisions and report resolution write AdminAudit inside their mutation transaction. A failed audit write rolls back the corresponding change. The record captures actor, action, target, IP and timestamp; it is an action history, not a full before/after snapshot or a tamper-proof ledger. Earlier actions cannot be reconstructed retroactively.

<!-- pagebreak -->

## 6. Performance and scaling

| Endpoint or consumer | Revised behavior |
| --- | --- |
| Public listings without page/limit | Original response shape, capped at 100 rows |
| Explicit listing pages | Default 24, maximum 50, one extra row used to calculate hasMore |
| Explore and township results | Server text search, filters and rent sorting; 24 results initially; explicit load more |
| Admin overview | Agent subset capped at 25; separate paginated agent review endpoint |
| Roommate board | Paginated results and load more; own older post available through /api/roommates/me |
| SEO export | Follows explicit pages rather than assuming an unbounded response |

Search typing is debounced; replaced requests are aborted; changed queries reset pagination; failed queries can be retried. Static rendering retains first-page listing content. Home/count, nearby/compare and some admin views still aggregate bounded pages. They should move to dedicated aggregate or targeted endpoints as inventory grows.

Pagination still uses offsets. Deep pages can cost more, and changing inventory can shift rows between requests. ID tie-breakers improve ordering but do not provide snapshot consistency. Cursor pagination and representative query-plan analysis remain follow-up work.

Public listings and township responses retain a short CDN policy: 30 seconds fresh plus 60 seconds stale-while-revalidate. No immediate purge mechanism was added, so administrative changes can take time to disappear from cached feeds. Listing detail stays uncached.

## 7. Abuse protection and the AI assistant

Report submission now uses the existing atomic shared PostgreSQL counter mechanism instead of a separate count-then-insert sequence. Five attempts are admitted per address per 15-minute window; invalid requests also consume quota. Ten parallel integration requests produced exactly five reports and five rejections.

Authentication and assistant counters remain shared across API instances. The assistant is read-only, receives selected public listing data, validates recommended IDs and applies output filtering. Its model considers at most the newest 100 eligible listings. External model availability and answer quality remain dependencies; filtering does not guarantee correctness or complete inventory coverage. Redis and read replicas remain deferred until measurements justify them.

<!-- pagebreak -->

## 8. Operations, dependencies and recovery

**Health:** `/api/health` remains inexpensive liveness. `/api/health/ready` checks PostgreSQL in a bounded transaction and returns 503 for failure without exposing database details. A successful local test does not establish an external monitoring service or alert destination.

**Cleanup:** expired sessions, reset tokens and rate limits are removed; security Events older than 30 days are pruned. Event retention no longer depends on opening the admin overview. AdminAudit is retained separately and excluded from automatic cleanup.

**Scheduling:** Vercel configuration declares a daily 03:00 UTC GET to `/api/internal/cleanup`. The route requires a backend CRON_SECRET of at least 32 characters and an exact bearer credential; query-string secrets are not accepted. Unconfigured, missing and wrong credentials are rejected. Authenticated execution was verified locally. The secret and actual production job execution still need configuration/verification after deployment.

**Dependency audit:** full `npm audit` and `npm audit --omit=dev` both report four high-severity entries, with zero critical entries. The chain is Prisma -> @prisma/config -> effect / deepmerge-ts. The reported issues concern regex processing and recursive object merging. The suggested fix upgrades Prisma to 7.10.1, a major change. No forced upgrade or override was applied. The finding is unresolved and requires a compatibility-tested toolchain update; it is not dismissed as development-only because both audit modes report it.

**Recovery:** a PostgreSQL 16 dump was restored with `pg_restore --exit-on-error` into a separate local database, where 21 completed migrations were confirmed. This validates a local procedure only. Neon retention, production backup completeness, recovery time and acceptable data loss remain unverified.

**Release safety:** test in staging, apply the additive migration before serving the new API, configure secrets, then verify readiness and cron execution. Do not reverse the migration by dropping audit history as an application rollback. Keep the new table/indexes while diagnosing a failed release.

<!-- pagebreak -->

## 9. Testing and measured evidence

| Check | Result and scope |
| --- | --- |
| Unit/API suite | 20 passed, zero failures; mocked dependency cases and privacy regressions |
| PostgreSQL integration suite | Three passed: listing lifecycle; agent reapproval; readiness/concurrency/audit |
| Concurrent moderation | Ten edit/approval and ten edit/restoration races checked against real PostgreSQL |
| Report quota | Five 201 and five 429 responses for ten concurrent attempts |
| Audit integrity | Listing actions recorded; role-protected reads; failed persistence rolls back mutation |
| Database setup | 21 migrations applied, status up to date, empty Prisma schema diff |
| Backend build | Prisma generation and TypeScript compilation passed |
| Frontend build and SEO | Passed using the local demo API for prerendering |
| Browser smoke | Headless Chromium: one initial page, load more, search/sort, query reset and township filter |
| Local recovery | Dump/restore succeeded into a separate PostgreSQL database |
| Dependency checks | Completed; four high-severity entries remain in both modes |

### Local listing smoke benchmark

The latest run used **120 synthetic listings, 100 HTTP requests and concurrency 10**, against the local Express application and isolated PostgreSQL. There were **zero failures**. Median end-to-end request time was **39 ms**, p95 **70 ms** and maximum **71 ms**.

These figures include HTTP response consumption in the local test. They exclude Vercel cold starts, WAN latency, CDN behavior, real image payload distributions, Neon production limits and external providers. They must not be used as a supported user-count estimate or production SLA.

CI now runs all PostgreSQL integration files after migrations. The CI definition has been updated; remote CI success must be checked on the review commit. Reproduction commands and detailed evidence requirements are in `backend/docs/verification-checklist.md`.

<!-- pagebreak -->

## Verification checklist and release decision

### Completed locally

- [x] Bound public reads and add server-side search/sorting.
- [x] Load Explore/township results on demand; paginate agent and roommate views.
- [x] Make rejection/restoration transactional with agent edits.
- [x] Enforce atomic report quotas across instances.
- [x] Allowlist public listing fields and preserve contact privacy.
- [x] Persist administrative action history in the mutation transaction.
- [x] Separate database readiness from API liveness.
- [x] Complete cleanup, add expiry indexes and configure authenticated scheduling.
- [x] Apply local migrations; run integration, concurrency and smoke-load tests.
- [x] Perform a local recovery drill and fresh dependency audits.

### Production evidence still needed

- [ ] Reviewed release SHA, staging deployment and applied production migrations.
- [ ] Actual Vercel/Neon region and pooled-runtime/direct-migration connections.
- [ ] Real Google registration, account linking and logout flows.
- [ ] Real Resend delivery, reset-link consumption and old-session invalidation.
- [ ] CRON_SECRET configuration and a successful scheduled execution log.
- [ ] External readiness monitoring, alert routing and an incident test.
- [ ] Neon backup policy and an isolated production-equivalent restoration drill.
- [ ] Resolution of dependency findings through a tested upgrade.
- [ ] Representative staging load test with defined latency/error/cost budgets.
- [ ] Audit retention policy and least-privilege database access.

### Recommended next action

Review the implementation and its checklist, run the release in staging, and collect the open production evidence before declaring the backend production ready. Preserve the existing privacy tests and require migration/integration checks for future backend changes.

The source PDF is preserved. This revised report records completed implementation and its actual verification limits; an unchecked production item is not represented as completed.
