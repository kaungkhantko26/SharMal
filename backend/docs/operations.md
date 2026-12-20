# Stabilization and deployment

No new product features are included in this change.

## Database connections
Production uses Neon in Singapore (`ap-southeast-1`). `DATABASE_URL` is the pooled endpoint (host contains `-pooler`). Migrations use `DIRECT_URL` if set, otherwise `DATABASE_URL_UNPOOLED`. Prisma reuses one client per warm function instance. Never commit either value.

The API runs in Vercel region `sin1` (Singapore), next to that database. `backend/vercel.json` sets `regions` to `sin1`, and `src/app.ts` exports the same region because the Express builder did not apply the `vercel.json` value on its own (deploys stayed in `iad1`). The frontend `vercel.json` uses `sin1` as well.

## Local development
`compose.yaml` exposes local PostgreSQL on `127.0.0.1:5432`; make sure `backend/.env` uses the same port for `DATABASE_URL`. Start the database with `docker compose up -d postgres`, then apply local migrations from `backend` with `npx prisma migrate deploy`. Running `npm run dev` from the repository root instead starts the app in local demo mode and does not require PostgreSQL; running the backend directly uses its configured database.

## Account recovery and profile photos
Set `RESEND_API_KEY`, `RESEND_FROM_EMAIL` (on a verified Resend domain), and the HTTPS `FRONTEND_URL` in the backend environment. Apply pending migrations with `npx prisma migrate deploy` before deploying the backend. Reset tokens are stored hashed, expire after 30 minutes, and successful resets revoke active sessions.

## Google sign-in
Create a Web application OAuth client ID in Google Cloud Console and configure the OAuth consent screen. Add the exact frontend origins under Authorized JavaScript origins (local: `http://127.0.0.1:5173` and `http://localhost:5173`; production: the deployed HTTPS origin). Set `GOOGLE_CLIENT_ID` in the backend environment; do not put credentials in frontend source or commit environment files. No client secret or redirect URI is used by this Google Identity Services ID-token flow.

The backend verifies ID-token signatures, audience, issuer, expiry, and verified email using `google-auth-library`. Google identities are stored by their stable subject in the `User.googleId` field. New Google accounts receive the ordinary `USER` role. Existing password accounts must authenticate first and then link a Google identity with the same verified email from Profile; linking preserves their password and any agent/admin role or approval state.

Deploy the `20261215030000_add_google_identity` Prisma migration before enabling Google sign-in. Configure `GOOGLE_CLIENT_ID` and the matching `FRONTEND_URL` in each backend environment, then test sign-in, account linking, and logout on the deployed frontend origin.

## UptimeRobot
After deployment, create an HTTPS monitor named Shar Mal API with URL https://shar-mal.vercel.app/api/health, method GET, expected HTTP 200 and keyword "ok", at a 5-minute interval. Attach the account owner's alert contact. Verify one successful check and alert delivery. Account access is needed; no monitor has been created by this patch.

## Acceptance checks
- GET /api/health returns 200 JSON and Cache-Control: no-store.
- Anonymous GET/POST /api/agents/me returns 401, never a numeric-ID validation error or cached personal response.
- Anonymous GET /api/agents and GET /api/agents/:id return approved profiles with `agentPhone: null`. Signed-in members, the agent, and admins receive the number.
- Anonymous GET /api/roommates returns 401 with no profile data.
- Authenticated members can browse/post/delete their own roommate posts; other members cannot delete them.
- Direct detail/photos/map/contact navigation requests /api/listings/:id without requesting all listings; missing IDs show not found.
- Existing listing detail route preserves sample visibility and contact-consent rules.
- Admin endpoints still require ADMIN role.

Run backend npm run build and npm test, plus frontend npm run build. Use Node 22 as required by backend/package.json. Deploy the repo's backend and frontend roots, then repeat checks against production.

GitHub Actions deploys with the Vercel CLI on push to `feature/backend-setup`. The projects are not Git-linked. The deploy job skips, and the workflow stays green, until these repository secrets are set:

- `VERCEL_TOKEN` — frontend deployment token
- `VERCEL_BACKEND_TOKEN` — backend deployment token
- `VERCEL_ORG_ID` — Vercel team ID
- `VERCEL_PROJECT_ID` — backend project ID
- `VERCEL_FRONTEND_PROJECT_ID` — frontend project ID

The backend step runs in `backend/` and the frontend step runs in `frontend/`, backend first.

## Database backup and recovery
With Docker running, execute from the backend directory:

- Backup: `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\backup.ps1`
- Restore: `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\restore.ps1 -BackupFile ".\backups\<backup-file>.dump"`

Replace `<backup-file>` with the actual filename. Backups are stored in `backend/backups` and excluded from Git. Restore recreates only `sharmal_restore_test`. All 10 tables were recovered and checked record counts matched.

Production Neon backups, secure storage and retention are pending.

## Auth cleanup
Run `npm run cleanup` from the backend directory to remove expired sessions and rate-limit records. Active records and existing rate limits remain unchanged. Scheduled execution is pending.

## Listing soft delete
- DELETE `/api/admin/listings/:id` — hide a listing.
- POST `/api/admin/listings/:id/restore` — restore a listing.
- GET `/api/admin/listings/deleted` — view deleted listings.
Admin only. Photos and reports are preserved. Deleted listings are excluded from public APIs and active listing counts.

## Roommate phone privacy
Phone numbers are hidden from other members by default. Owners can see their own number and enable sharing through `phoneConsent`. Roommate posts still require sign-in.

## Agent phone privacy
Approved agent profiles stay public. `GET /api/agents` never returns phone numbers. `GET /api/agents/:id` hides the number from anonymous callers and returns it to signed-in members. The agent always receives their own number from `GET /api/agents/me`. Listing contact numbers require both sign-in and `contactConsent`. Public listing collections never return phone numbers.

## Agent reapproval
- Changing an approved agent's phone number or photo requires admin reapproval. The new values are saved immediately and `agentApproved` becomes false, so the profile leaves the public list until review. Description and service area changes do not do this.
- The previous phone and photo are copied to `previousAgentPhone` and `previousAgentPhoto` for that review only. Apply migration `20261216091500_add_agent_review_snapshot` before deploying this API.
- Approve accepts the saved phone and photo and clears the snapshot. Rejecting an update restores the previous phone and photo and approves that earlier profile again. Rejecting a first application leaves the agent unapproved.
- Pending agents are hidden from public agent listings and profiles.
- Run the local database integration test with `npx tsx --test tests/agent-reapproval.integration.ts` after `npx prisma migrate deploy`.

## Admin listing management
- GET `/api/admin/listings` — view active listings.
- POST `/api/admin/listings` — create a real listing.
- PATCH `/api/admin/listings/:id` — edit an active listing.

Admin only. Changing the contact phone resets consent unless explicitly provided again. Reviewed listings require `lastCheckedAt`. Photos accept HTTPS URLs; omitted photos remain unchanged. Deleted listings must be restored before editing.

Run the local database integration test with `npx tsx --test tests/admin-listing.integration.ts`.

## Database indexing
Listing sorting and photo lookups use dedicated indexes. A local benchmark with 30,000 simulated listings and 90,000 photos reduced paginated listing query time from 8.766 ms to 0.030 ms and photo query time from 8.593 ms to 0.030 ms.

Apply migration `20261220120000_add_query_indexes` with `npm run deploy:db` before relying on the newer filters. It adds:

- `Listing.status` and `Listing.isSample`
- `User.agentApproved`
- `RoommatePost.createdAt`
- `Report.resolvedAt` and `Report(ip, createdAt)`

These indexes are additive and do not rewrite existing rows.

## Production performance
- Dec 18: All 25 sequential API requests returned HTTP 200, averaging 369 ms.
- Pagination reduced the tested response size from 4,303 to 1,528 bytes.
- Township caching achieved 4 hits in 5 requests.
- Results reflect a small production test, not maximum system capacity.

## Listing pagination
- GET `/api/listings?page=1&limit=24` supports optional pagination and existing filters.
- Default page: 1; default limit: 24; maximum page: 10000; maximum limit: 50.
- `count` is the number of returned listings. `pagination.hasMore` indicates another page is available.
- Requests without pagination parameters retain their response shape and are now capped at 100 rows. Use explicit pages to retrieve more.
- Explore and township result screens request filtered pages of 24, using `q` and `sort=low|high` when needed. Other aggregate consumers and the SEO exporter follow explicit pages. The assistant independently selects at most 100 eligible rows.

## Other list caps
- GET `/api/agents`, GET `/api/admin/listings`, and GET `/api/admin/listings/deleted` accept the same optional `page` and `limit`.
- Requests without pagination parameters keep `{ success, data }` and return at most 100 rows.
- Paginated requests return `count` and `pagination.hasMore`. The public agent list and admin deleted-listing view follow those pages.

## Session lookup
Authenticated requests load session identity and role without `profilePhoto`, `agentPhoto`, or `previousAgentPhoto`. `GET /api/auth/me` still returns the profile photo and the same agent approval state. Agent profile views and admin review still load the photo columns they display.

## API caching
- Township responses use CDN caching for 30 seconds, with a 60-second background revalidation window.
- Public `GET /api/listings` uses the same policy: `Cache-Control: public, max-age=0, s-maxage=30, stale-while-revalidate=60`. The feed is the same for every caller, never includes contact numbers, and does not include auth- or admin-only fields.
- `GET /api/listings/:id` stays `no-store` so a hide, restore, or edit is visible immediately.
- `GET /api/agents` and `GET /api/agents/:id` stay `no-store` / `private` so guest phone hiding remains intact.
- Other API responses default to `no-store` to preserve freshness and privacy.

## Future scaling
Redis caching and Neon read replicas are documented in `backend/docs/architecture.md`. They stay deferred while Singapore Vercel functions, pooled Neon, indexes, pagination, and short CDN caching cover the current load.

## Demo readiness — December 18, 2026

- All 13 automated tests and both local database integration tests passed.
- Production performance and API smoke checks passed.
- Local authentication, session persistence, logout and protected access were verified through the frontend.
- Backend listing management, pagination and privacy controls are implemented.

### Known limitations
- Production backup, monitoring and scheduled cleanup remain unverified.
- Live Google authentication has not been manually verified.
- Prisma dependency vulnerabilities remain pending a tested upgrade.
- FAQ implementation and agent permission wording require PRD alignment.

## Readiness release checklist

Use [verification-checklist.md](verification-checklist.md) for verified local evidence and outstanding production steps. Apply migration `20261221090000_backend_readiness` before using the new API. It adds AdminAudit and expiry indexes without removing existing data.

- GET `/api/health/ready` returns 503 when the database query fails; `/api/health` remains liveness-only.
- GET `/api/internal/cleanup` requires `Authorization: Bearer CRON_SECRET`, with a configured secret at least 32 characters long. The backend Vercel config schedules it daily at 03:00 UTC. Confirm actual scheduling and execution after deployment.
- Cleanup removes expired sessions, reset tokens and rate limits, plus security Events older than 30 days. It never automatically deletes AdminAudit rows. An audit retention policy is still required.
- GET `/api/admin/audit?page=1&limit=24` provides role-protected mutation history. It records future actions only and does not reconstruct earlier history.
- GET `/api/admin/agents?page=1&limit=24` pages through moderation records. The overview agent list is capped at 25.
- GET `/api/roommates?page=1&limit=24` pages through roommate posts. GET `/api/roommates/me` returns the viewer's own post even if older than the first page.
- Report quotas count attempts, including invalid payloads, to bound write traffic consistently across instances.
