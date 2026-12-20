-- Public inventory excludes deleted and sample rows and sorts newest first.
-- Partial indexes stay small and avoid indexing private/sample inventory.
CREATE INDEX "Listing_public_createdAt_idx" ON "Listing" ("createdAt" DESC)
WHERE "deletedAt" IS NULL AND "isSample" = false;
CREATE INDEX "Listing_public_township_createdAt_idx" ON "Listing" ("townshipId", "createdAt" DESC)
WHERE "deletedAt" IS NULL AND "isSample" = false;
-- Prisma's insensitive equality uses ILIKE. These small lookup tables are
-- intentionally left alone until query plans justify a trigram index.
