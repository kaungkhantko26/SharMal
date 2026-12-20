-- DropIndex
DROP INDEX "Listing_deletedAt_idx";

-- CreateIndex
CREATE INDEX "Listing_deletedAt_createdAt_id_idx" ON "Listing"("deletedAt", "createdAt", "id");

-- CreateIndex
CREATE INDEX "Photo_listingId_idx" ON "Photo"("listingId");
