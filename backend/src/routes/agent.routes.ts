import { Request, Router } from "express";
import { z } from "zod";
import prisma from "../config/prisma";
import { getUser } from "../services/auth.service";
import {
  paginatedBody,
  paginationQuerySchema,
  readPagination,
} from "../utils/pagination";

const router = Router();

const profileSchema = z.object({
  agentPhone: z.string().trim().regex(/^\+?[0-9 -]{6,20}$/),
  agentArea: z.string().trim().min(1).max(60),
  agentAbout: z.string().trim().min(10).max(500),
  // Left out means "keep the current photo"; null removes it. Only JPEG data is accepted.
  agentPhoto: z.string().max(100_000).regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/).nullable().optional(),
});

const profile = { id: true, name: true, agentPhone: true, agentArea: true, agentAbout: true, agentPhoto: true, agentApproved: true, createdAt: true } as const;
const reviewSelect = { previousAgentPhone: true, previousAgentPhoto: true } as const;

const currentUser = (req: Request) => getUser(req.headers.authorization?.replace(/^Bearer /, "") ?? "");

// Snapshots stay on the admin review response. Everyone else only learns that a review is open.
function withReview<T extends { agentApproved: boolean; previousAgentPhone: string | null; previousAgentPhoto: string | null }>(
  agent: T,
  includeSnapshot: boolean,
) {
  const { previousAgentPhone, previousAgentPhoto, ...rest } = agent;
  const pendingReapproval = previousAgentPhone !== null || previousAgentPhoto !== null;
  return {
    ...rest,
    pendingReapproval,
    ...(includeSnapshot ? { previousAgentPhone, previousAgentPhoto } : {}),
  };
}

// Phone numbers are for signed-in members, the agent, and admins. Anonymous callers still get the profile.
function withPhone<T extends { agentPhone: string | null }>(
  agent: T,
  viewer: { id: number; role: string } | null,
) {
  if (viewer) return agent;
  return { ...agent, agentPhone: null };
}

// Only agents an admin has approved are listed.
router.get("/", async (req, res) => {
  res.set("Cache-Control", "no-store");
  res.set("Vary", "Authorization");
  const pagination = readPagination(paginationQuerySchema.parse(req.query));
  const agents = await prisma.user.findMany({
    where: { agentApproved: true, agentPhone: { not: null } },
    select: { ...profile, agentPhone: false },
    orderBy: { name: "asc" },
    skip: pagination.skip,
    take: pagination.take,
  });
  res.status(200).json(paginatedBody(agents.map((agent) => ({ ...agent, agentPhone: null })), pagination));
});

router.all("/me", (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});
router.get("/me", async (req, res) => {
  const user = await currentUser(req);
  if (!user) return void res.status(401).json({ success: false, message: "Sign in first." });
  const agent = await prisma.user.findUnique({ where: { id: user.id }, select: { ...profile, ...reviewSelect } });
  res.status(200).json({ success: true, data: agent && withReview(agent, false) });
});

// Approved profile information is public; contact numbers require a valid session.
// Before approval, only the agent and admins can see the profile.
router.get("/:id", async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const id = z.coerce.number().int().positive().max(2147483647).parse(req.params.id);
  const user = await currentUser(req);
  const agent = await prisma.user.findFirst({ where: { id, agentPhone: { not: null } }, select: { ...profile, ...reviewSelect } });
  if (!agent || (!agent.agentApproved && user?.id !== id && user?.role !== "ADMIN")) {
    return void res.status(404).json({ success: false, message: "Agent not found." });
  }
  res.set("Vary", "Authorization");
  res.status(200).json({
    success: true,
    data: { ...withPhone(withReview(agent, user?.role === "ADMIN"), user), mine: user?.id === id },
  });
});

// Apply to become an agent, or update your agent profile. Approval is still up to an admin.
router.post("/me", async (req, res) => {
  const user = await currentUser(req);
  if (!user) return void res.status(401).json({ success: false, message: "Sign in first." });

  const data = profileSchema.parse(req.body);

  // Phone or photo changes on an approved profile require admin reapproval.
  // New values are stored immediately. The last approved phone and photo are kept for review.
  const updated = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
    const current = await tx.user.findUnique({
      where: { id: user.id },
      select: { agentApproved: true, agentPhone: true, agentPhoto: true },
    });
    if (!current) return false;

    const phoneChanged = current.agentPhone !== data.agentPhone;
    const photoChanged = data.agentPhoto !== undefined && current.agentPhoto !== data.agentPhoto;
    const identityChanged = phoneChanged || photoChanged;
    const startReview = current.agentApproved && identityChanged;

    await tx.user.update({
      where: { id: user.id },
      data: {
        ...data,
        ...(startReview
          ? {
              agentApproved: false,
              previousAgentPhone: current.agentPhone,
              previousAgentPhoto: current.agentPhoto,
            }
          : current.agentApproved
            ? { previousAgentPhone: null, previousAgentPhoto: null }
            : {}),
      },
    });
    return true;
  });
  if (!updated) return void res.status(404).json({ success: false, message: "Account not found." });

  res.status(200).json({ success: true, data: { id: user.id } });
});

export default router;
