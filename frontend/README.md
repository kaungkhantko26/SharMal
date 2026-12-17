# Shar Mal frontend

Mobile-first web app built from the Figma file (React, TypeScript, Vite).

## Run locally

```bash
npm install --prefix backend
npm install --prefix frontend
npm run dev
```

Run `npm run dev` from the repository root. It starts both the backend and frontend,
waits for the backend health check, and opens the frontend at http://127.0.0.1:5173.
The local demo uses sample listings and does not require PostgreSQL or Docker.

Local demo accounts and uploaded profile photos are stored only in server memory
and are cleared when the backend restarts. Configure PostgreSQL for persistent
accounts, photos, and other database-backed features. The assistant also needs a valid `GEMINI_API_KEY` in
`backend/.env`; without it, listing browsing and account registration still work,
but assistant replies are unavailable. Press Ctrl+C to stop both servers.

Password-reset links use Resend. Set `RESEND_API_KEY` and
`RESEND_FROM_EMAIL` in `backend/.env`; the sender address must use a verified
Resend domain. In local demo mode without Resend configured, the reset link is
printed in the backend terminal. Apply the Prisma migrations to persist accounts
and profile photos in PostgreSQL.

Google sign-in uses Google Identity Services. Create a Web application OAuth
client ID in Google Cloud Console and add `http://127.0.0.1:5173` and
`http://localhost:5173` as authorized JavaScript origins for local development.
Set `GOOGLE_CLIENT_ID` in `backend/.env`; the backend returns this public client
ID to the browser and verifies each ID token before creating a Shar Mal session.
Existing password accounts can link Google from the signed-in profile page using
the same verified email address. Their password, role, and agent approval remain
unchanged.

For database-backed development, start the backend and frontend separately and
configure `backend/.env` with a reachable PostgreSQL `DATABASE_URL`. Vite forwards
`/api` to `http://127.0.0.1:5055` by default; `API_URL` can override that target.

For production, add the production frontend origin to the Google OAuth client,
set `GOOGLE_CLIENT_ID` and `FRONTEND_URL` in the backend deployment environment,
and deploy the pending Prisma migrations before enabling Google sign-in.

## Listing workspace

Upstream [PR #31](https://github.com/dinosovii/SharMal/pull/31) supplies the admin listing APIs. This fork connects them to `/admin/listings`, reachable from the admin dashboard. Only admins can open the workspace or call its APIs. It supports create/edit, availability and review dates, contact consent, HTTPS photo URLs, archive and restore. Contact details still require sign-in, and public collections omit phone numbers.

Unchanged photo fields preserve existing URLs. Replace outdated `/api/photos/...` links with real public HTTPS image URLs to repair missing photos. An empty changed photo field removes saved URLs. The workspace does not fabricate property images or upload files.

The homepage search links directly to township/budget results. Browse supports explicit price sorting, availability filters and result counts. Listing cards use consistent title and status slots so mixed availability labels keep their actions aligned.
