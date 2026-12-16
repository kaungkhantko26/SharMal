# Public discovery and performance

`npm run build` builds the React client and a temporary server-rendering bundle,
then renders the real public screens to HTML. The browser mounts the same app and
fetches live data. The homepage is public; onboarding remains at /welcome and /language.

The build reads the production public API (override with SEO_API_URL). Failed API
requests fail the build rather than publish fictitious inventory. Sample and
deleted listings are excluded from generated listing pages and the sitemap.
Public pages have unique titles, descriptions, canonical URLs, social cards,
and WebPage/WebSite JSON-LD. Search parameters and account, admin, roommate,
comparison, map and contact flows are noindex. robots.txt is crawl guidance,
not access control; existing API authorization still protects private data.

robots.txt permits general crawlers, including search and AI discovery bots.
llms.txt is an experimental discovery aid, not a promise of inclusion or ranking.
No private roommate or account data is exported. Rebuild after listing changes:
static HTML and sitemap reflect the last successful build; the interactive app
and listing metadata fetch current data. Static snapshots are not live SSR.

Vercel serves rendered files and caches immutable fingerprinted assets. Existing
image caching, lazy map loading, compressed artwork and avatar compression are
retained. Pictures decode asynchronously. Listing APIs remain no-store to keep
status/deletion changes immediate in the interactive app. Township reads already
use shared CDN caching. Public inventory partial indexes support newest-first
and township reads without adding a new database service.

Read replicas, CQRS and a second CDN were not provisioned: they require measured
database bottlenecks and infrastructure configuration. Vercel already provides
an edge CDN. Replication can introduce stale availability and contact data.

## Checks

Run the frontend build, `node scripts/check-seo.mjs`, backend build and tests.
After deploying, check /, /explore, /help, /robots.txt, /sitemap.xml, /llms.txt,
a real listing and /signin. Public HTML should contain the page text and matching
canonical URL without JavaScript. Private flows should receive the noindex shell.
Register sitemap.xml in Google Search Console and Bing Webmaster Tools using an
owner account; domain verification and indexing are separate from deployment.
