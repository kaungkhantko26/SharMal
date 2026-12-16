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

- `VERCEL_TOKEN` — token that can deploy to the team
- `VERCEL_ORG_ID` — team id (`team_…`)
- `VERCEL_PROJECT_ID` — backend project id (`shar-mal-api`)
- `VERCEL_FRONTEND_PROJECT_ID` — frontend project id (`shar-mal`)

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
Approved agent profiles stay public. `GET /api/agents` and `GET /api/agents/:id` return `agentPhone: null` to anonymous callers. A signed-in member, the agent, and an admin receive the number. The agent always receives their own number from `GET /api/agents/me`. Listing contact numbers are separate and still follow `contactConsent`.

## Agent reapproval
- Changing an approved agent's phone number or photo requires admin reapproval. The new values are saved immediately and `agentApproved` becomes false, so the profile leaves the public list until review. Description and service area changes do not do this.
- The previous phone and photo are copied to `previousAgentPhone` and `previousAgentPhoto` for that review only. Apply migration `20261216091500_add_agent_review_snapshot` before deploying this API.
- Approve accepts the saved phone and photo and clears the snapshot. Rejecting an update restores the previous phone and photo and approves that earlier profile again. Rejecting a first application leaves the agent unapproved.
- Pending agents are hidden from public agent listings and profiles.
- Run the local database integration test with `npx tsx --test tests/agent-reapproval.integration.ts` after `npx prisma migrate deploy`.