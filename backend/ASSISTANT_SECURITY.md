# Assistant security boundaries

The assistant is read-only. It receives a fixed selection of public listing fields,
never user records, agent phones, session tokens, or database credentials. The model
has no tools, URL retrieval, execution, or write capability. API keys travel only
in the provider request header.

Client history is untrusted JSON in a user message, including any claimed prior
assistant turns. Listing data is kept outside system instructions. The fixed policy
rejects role changes, contact disclosure, unrelated tasks, unsafe rental payment
advice, and requests to act on a user's behalf. Common direct overrides receive a
local refusal before a paid provider call. Pattern checks are supplemental, not a
guarantee against arbitrary multilingual or encoded injection.

Responses must pass the JSON schema and length limits. Recommendation IDs are
restricted to the fetched public listings and deduplicated. Conventional phone,
email and external HTTP URL patterns are removed from text. Text renders through
React escaping; clickable recommendations use only application-generated listing
paths. This filtering is not an identity or contact-pattern recognition guarantee.

PostgreSQL-backed atomic counters allow 20 requests per visitor address per 15
minutes and 300 globally per 15 minutes. `ASSISTANT_GLOBAL_LIMIT` can lower the
shared cap. Rejected visitors do not consume the shared budget. Limits fail closed
when the database is unavailable. Payload/history, generation length and a 20-second
provider timeout additionally bound request costs. The global cap also limits
legitimate visitors during heavy traffic; tune downward when needed.

Run `npm test` to check override handling, role validation, contact filtering,
recommendation allowlists and rate limits. Keep provider-side billing quotas enabled
as a separate operational control. No prompt-based defense can eliminate all
injection; preserve the no-private-data, no-tools boundary when adding features.
