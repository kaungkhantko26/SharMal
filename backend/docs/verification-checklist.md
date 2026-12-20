# Backend improvement verification checklist

Verified on 20 December 2026 (UTC), starting from merge commit `06f9ffe`.
Scope: the uploaded Backend Assessment Report's checklist only. Signup limits, Turnstile and email verification are excluded at the user's request. Original source files and Git history are preserved; no production migration, deployment or cleanup was performed.

## Implemented and locally verified

- [x] Bound public `/api/listings` requests without pagination to 100 rows. Explicit pages default to 24 and allow at most 50 rows.
- [x] Add server-side text search (`q`) and rent sorting (`sort=low|high`), alongside township, type, status and budget filters.
- [x] Make Explore and township screens request one page and load more on demand; abort replaced searches, debounce typing, reset pages on filter changes and expose retries.
- [x] Preserve build-time listing content and make the SEO inventory exporter follow explicit pages.
- [x] Cap agents in `/api/admin/overview` at 25; provide `/api/admin/agents?page=&limit=` and frontend page navigation.
- [x] Paginate roommate posts with load-more controls; `/api/roommates/me` keeps an older own post accessible.
- [x] Serialize public listing fields explicitly, including nested township/photo fields. Exclude internal/future database columns and preserve sign-in plus consent for contact details.
- [x] Put agent approval, rejection and restoration in a transaction using the same User row lock as agent edits.
- [x] Use atomic PostgreSQL request counters for the report endpoint. Ten concurrent requests admit exactly five; invalid attempts also consume quota.
- [x] Record listing creation/edit/delete/restore, agent decisions and report resolution in a separate `AdminAudit` table in the mutation transaction. Audit persistence failure rolls back the mutation.
- [x] Protect paginated `/api/admin/audit` with the ADMIN role. Audit rows contain actor ID, action, target, timestamp and IP; no phones, images, tokens or snapshots.
- [x] Add database readiness at `/api/health/ready`: 200 for a successful query, 503 for a failed dependency, no internal errors disclosed. Existing `/api/health` stays liveness-only.
- [x] Extend cleanup to expired reset tokens and security events older than 30 days, alongside expired sessions and rate limits. Preserve AdminAudit history.
- [x] Add authenticated `/api/internal/cleanup` and daily 03:00 UTC Vercel Cron configuration. Unconfigured, absent and wrong credentials are rejected; successful authenticated execution is integration-tested.
- [x] Remove event-retention deletion from the admin overview request.
- [x] Add expiry indexes for Session, PasswordResetToken and RateLimit, plus audit lookup indexes, in additive migration `20261221090000_backend_readiness`.
- [x] Apply all 21 migrations to isolated PostgreSQL 16; confirm migration status is up to date and Prisma schema diff is empty.
- [x] Run 20 unit/API tests and all three local PostgreSQL integration tests, including concurrent moderation and audit rollback.
- [x] Build backend and frontend; run SEO validation. Frontend prerender uses the local demo API for verification.
- [x] Run headless Chromium checks for initial page size, explicit next page, server search/sort, page reset, township filtering and absence of browser errors.
- [x] Run a 100-request listing smoke benchmark at concurrency 10 against 120 synthetic local listings. Zero failures; recorded timings are in the revised assessment. This is not a production capacity guarantee.
- [x] Perform a local `pg_dump` / `pg_restore --exit-on-error` drill into a second database; verify 21 restored migrations. This is not a Neon production backup test.
- [x] Run fresh full and production-only dependency audits. See the report for unresolved tooling findings.
- [x] Expand CI to run all `tests/*.integration.ts` against its PostgreSQL service.

## Production verification still required

These boxes deliberately remain open. Local passing tests are not evidence that a production setting exists or works.

| Check | Action and required evidence | Suggested owner |
| --- | --- | --- |
| Deploy and migrations | Review the PR, deploy to staging first, run `npm run deploy:db` with the intended direct database connection, retain migration status and release SHA. Repeat via the approved production release process. | Maintainer |
| Database region/pooling | Confirm Vercel compute is actually in Singapore, Neon is in ap-southeast-1, runtime uses a pooled URL and migrations use the direct URL. Record provider screenshots/diagnostics without secrets. | Infrastructure owner |
| Google sign-in/linking | Configure the correct client ID and allowed origins; verify a new Google account and linking an existing password account. Confirm logout and expired-session privacy. | Maintainer/QA |
| Reset email | Verify Resend sender/domain and FRONTEND_URL; receive a real reset email, consume it once, confirm reuse/expiry rejection and old-session invalidation. | Maintainer/QA |
| Scheduled cleanup | Set a random CRON_SECRET of at least 32 characters as a backend secret. Confirm the next 03:00 UTC job returns 200 and expired records are removed while current sessions and audit history remain. Record the execution log. | Infrastructure owner |
| Monitoring | Configure an external monitor for `/api/health/ready`, an alert destination and an incident test. Monitor dependency failures separately from liveness. | Infrastructure owner |
| Backup and recovery | Verify Neon retention and export policy. Restore a production-equivalent backup into an isolated database; compare schema and representative counts; record recovery time and acceptable data loss. | Database owner |
| Dependencies | Resolve the four high-severity tooling entries through a separately tested Prisma/toolchain upgrade; audit again and rerun migrations, builds and integration tests. | Maintainer |
| Production load | Run an authorized staging load test with representative inventory, connection limits and traffic. Define latency/error/cost budgets before evaluating the result. | Maintainer/QA |
| Audit retention | Adopt a retention policy and least-privilege database access. The application has no audit deletion endpoint; records are not tamper-proof against database administrators. | Maintainer |

## Reproduce the local checks

Use an isolated local PostgreSQL database. Integration tests reject non-local database hosts and create/delete only their own fixture data. Never point the commands below at production.

```sh
# In backend, with DATABASE_URL set to the isolated local database:
npm run deploy:db
npm run build
npm test
npm run test:integration
npx prisma migrate status
npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --script
npm audit
npm audit --omit=dev

# In frontend; run the backend in local demo mode on 5055 for prerendering:
SEO_API_URL=http://127.0.0.1:5055 npm run build
node scripts/check-seo.mjs

# From the repository root, with the frontend dev server on 5173:
# Requires Python Playwright and an installed Chromium browser.
python frontend/tests/pagination-smoke.py
```

## Remaining design limits

- Home/township summary, nearby/compare and some administrative views still deliberately aggregate multiple bounded pages. Explore and township results no longer do this. Further work should move counts and comparison/nearby queries to dedicated endpoints.
- Pagination still uses offsets; large offsets and simultaneous inventory changes can make paging costly or shift rows between pages. Stable ID tie-breakers reduce ambiguous ordering but do not provide snapshot consistency.
- The listing CDN policy still permits stale content: 30 seconds fresh cache plus a 60-second stale-while-revalidate window. No immediate CDN purge was added.
- The assistant considers the newest 100 eligible listings; it is not a complete-inventory recommendation system.
- Agent/profile images remain small data URLs in PostgreSQL. Object storage and a separate agent table are deferred design changes.
- Centralizing every route into services, account/device management and email verification are not included in this checklist implementation.
