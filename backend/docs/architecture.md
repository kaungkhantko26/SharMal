# Shar Mal architecture

```mermaid
flowchart LR
  Visitor[Visitor] --> Web["React frontend<br/>Vercel: shar-mal"]
  Member["Signed-in member, agent or admin"] --> Web
  Web -->|"/api rewrite"| API["Express API<br/>Vercel: shar-mal-api, Singapore"]
  API --> Auth["Login and sessions<br/>email/password and Google"]
  API --> Listings["Listings<br/>search, filters and detail"]
  API --> Agents["Agents<br/>approved profiles are public"]
  API --> Roommates["Roommates<br/>sign-in required"]
  API --> Admin["Admin<br/>ADMIN role: security and logs"]
  Auth --> Prisma[Prisma]
  Listings --> Prisma
  Agents --> Prisma
  Roommates --> Prisma
  Admin --> Prisma
  Prisma -->|pooled connection| DB[("Neon PostgreSQL<br/>ap-southeast-1")]
  Migrations["Prisma migrations"] -->|direct connection| DB
  Web -->|map tiles| Maps["OpenFreeMap"]
  GitHub["GitHub Actions<br/>build, test and deploy"] --> Web
  GitHub --> API
  API -.-> Cloudinary["Cloudinary<br/>not integrated yet"]
  Monitor["UptimeRobot<br/>not set up yet"] -.->|"GET /api/health"| API
  DB -.-> Backup["Database backups<br/>pending verification"]
```

- **Authentication:** email/password and Google Sign-In. Google requires a configured client ID. Session lookup selects identity and role fields only; profile and agent photo columns are loaded when an endpoint actually returns them.
- **Database:** Neon PostgreSQL. Runtime uses the intended pooled endpoint (`DATABASE_URL`); migrations prefer `DIRECT_URL` or `DATABASE_URL_UNPOOLED`. Production settings require verification.
- **Photos:** frontend image files or stored URLs. Cloudinary is not integrated yet. Profile and agent photos are stored as small JPEG data URLs.
- **CI/CD:** GitHub Actions builds and tests both applications. Production deployment requires verification.
- **Health:** `/api/health` checks liveness; `/api/health/ready` checks the database with a bounded transaction. External monitoring remains pending.
- **Backups:** backup and restoration procedures are pending verification.

## Current performance controls

These are the live controls at the current Vercel Singapore + Neon pooled Postgres scale:

- Listing, photo, status, sample, agent-approval, roommate, and report indexes keep filtered reads cheap. See `backend/docs/operations.md`.
- `GET /api/listings` supports `page`/`limit` (default 24, max 50). Explore and township results use server-side filtering/sorting and explicit load-more pages. Some home, count, nearby and comparison callers still aggregate bounded pages; see the verification checklist.
- Unpaginated `GET /api/agents`, `GET /api/admin/listings`, and `GET /api/admin/listings/deleted` keep the original `{ data }` shape and stop at 100 rows. Callers that send `page` or `limit` receive pagination metadata.
- Public `GET /api/listings` and `GET /api/townships` use a short CDN cache. Agent, auth, roommate, admin, and listing-detail responses stay `no-store` or `private` so guest phone hiding and account data stay intact.
- Authenticated requests no longer load `profilePhoto`, `agentPhoto`, or `previousAgentPhoto` unless the response needs them (`/api/auth/me`, profile photo updates, agent views, admin review).

## Future scaling options

Redis caching and database read replicas are planned options. They are deferred because the API and Neon database already sit in Singapore, runtime queries use the pooled endpoint, and the current listing volume is served by indexes, pagination, slim session lookups, and short CDN caching. Adding either service now would introduce another network hop, extra credentials, cache invalidation, and replica lag without a measured bottleneck.

### Redis caching

Adopt Redis when repeated public reads remain expensive after CDN caching, or when several API instances need a shared cache for the same computed payload.

Use it for public, non-personalized data such as township coverage or a short-lived listing page. Keep auth, agent phone numbers, roommate posts, and admin responses out of Redis. Key entries by the full query string, set a short TTL that matches the CDN window, and delete or version keys when an admin creates, edits, hides, or restores a listing.

A practical path is Vercel Marketplace Redis or another Singapore-region Redis, read through the API after the CDN miss, with the existing `Cache-Control` policy left in place.

### Database read replicas

Adopt a Neon read replica when read traffic or reporting queries contend with writes on the primary, and when a few seconds of replication lag is acceptable.

Send public listing, township, and approved-agent reads to the replica. Keep writes, session lookup, admin mutations, reports, and anything that must see the latest phone, consent, or approval state on the primary. Prisma would need a second client or a read-replica URL; migrations stay on the direct primary connection.

Until those conditions appear, keep one pooled primary in `ap-southeast-1` and measure query time, payload size, and cache hit rate before adding replicas.

## Readiness improvements

See [verification checklist](verification-checklist.md) and [revised assessment](backend-assessment-report.md).

Agent edits and moderation share a row lock. Admin mutations and their AdminAudit entries commit together. The public listing serializer explicitly allows fields. Report request quotas use atomic shared counters. Daily cleanup is configured through an authenticated Vercel Cron route, and must be verified after CRON_SECRET is configured in the deployed backend. Production settings and backup recovery are not inferred from local tests.
