import { Router } from "express";
import { z } from "zod";
import { limitReports } from "../middlewares/rate-limit.middleware";
import prisma from "../config/prisma";

const router = Router();

const reportSchema = z.object({
  listingId: z.coerce.number().int().positive().max(2147483647),
  reason: z.enum(["RENTED", "WRONG_INFO", "SCAM", "OTHER"]),
  detail: z.string().trim().max(500).default(""),
});

// Anyone can report a listing, up to 5 times per 15 minutes from one address.
router.post("/", limitReports, async (req, res) => {
  const data = reportSchema.parse(req.body);
  const ip = req.ip ?? null;
  if (!(await prisma.listing.findFirst({
    where: { id: data.listingId, deletedAt: null },
    select: { id: true },
  }))) {
    return void res.status(404).json({ success: false, message: "Listing not found." });
  }
  await prisma.report.create({ data: { ...data, ip } });
  res.status(201).json({ success: true, data: null });
});

export default router;
