-- CreateIndex
CREATE INDEX "Listing_status_idx" ON "Listing"("status");

-- CreateIndex
CREATE INDEX "Listing_isSample_idx" ON "Listing"("isSample");

-- CreateIndex
CREATE INDEX "User_agentApproved_idx" ON "User"("agentApproved");

-- CreateIndex
CREATE INDEX "RoommatePost_createdAt_idx" ON "RoommatePost"("createdAt");

-- CreateIndex
CREATE INDEX "Report_resolvedAt_idx" ON "Report"("resolvedAt");

-- CreateIndex
CREATE INDEX "Report_ip_createdAt_idx" ON "Report"("ip", "createdAt");
