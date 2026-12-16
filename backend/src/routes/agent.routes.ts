import { Request, Router } from "express";
import { z } from "zod";
import prisma from "../config/prisma";
import { getUser } from "../services/auth.service";

const router = Router();

const profileSchema = z.object({
  agentPhone: z.string().trim().regex(/^\+?[0-9 -]{6,20}$/),
  agentArea: z.string().trim().min(1).max(60),
  agentAbout: z.string().trim().min(10).max(500),
  // Left out means "keep the current photo"; null removes it. Only JPEG data is accepted.
  agentPhoto: z.string().max(100_000).regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/).nullable().optional(),
});

const profile = { id: true, name: true, agentPhone: true, agentArea: true, agentAbout: true, agentPhoto: true, agentApproved: true, createdAt: true } as const;

const currentUser = (req: Request) => getUser(req.headers.authorization?.replace(/^Bearer /, "") ?? "");

// Only agents an admin has approved are listed.
router.get("/", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const agents = await prisma.user.findMany({
    where: { agentApproved: true, agentPhone: { not: null } },
    select: { ...profile, agentPhone: false },
    orderBy: { name: "asc" },
  });
  res.status(200).json({ success: true, data: agents.map(agent => ({ ...agent, agentPhone: null })) });
});

router.all("/me", (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});
router.get("/me", async (req, res) => {
  const user = await currentUser(req);
  if (!user) return void res.status(401).json({ success: false, message: "Sign in first." });
  const agent = await prisma.user.findUnique({ where: { id: user.id }, select: profile });
  res.status(200).json({ success: true, data: agent });
});

// Approved profile information is public; contact numbers require a valid session.
// Before approval, only the agent and admins can see the profile.
router.get("/:id", async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const id = z.coerce.number().int().positive().max(2147483647).parse(req.params.id);
  const user = await currentUser(req);
  const agent = await prisma.user.findFirst({ where: { id, agentPhone: { not: null } }, select: profile });
  if (!agent || (!agent.agentApproved && user?.id !== id && user?.role !== "ADMIN")) {
    return void res.status(404).json({ success: false, message: "Agent not found." });
  }
  res.status(200).json({ success: true, data: { ...agent, agentPhone: user ? agent.agentPhone : "", mine: user?.id === id } });
});

// Apply to become an agent, or update your agent profile. Approval is still up to an admin.
router.post("/me", async (req, res) => {
  const user = await currentUser(req);
  if (!user) return void res.status(401).json({ success: false, message: "Sign in first." });

  const data = profileSchema.parse(req.body);

  // Phone or photo changes require admin reapproval.
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
    await tx.user.updateMany({
      where: {
        id: user.id,
        agentApproved: true,
        OR: [
          { agentPhone: null },
          { agentPhone: { not: data.agentPhone } },
          ...(data.agentPhoto === undefined
            ? []
            : data.agentPhoto === null
              ? [{ agentPhoto: { not: null } }]
              : [
                  { agentPhoto: null },
                  { agentPhoto: { not: data.agentPhoto } },
                ]),
        ],
      },
      data: { agentApproved: false },
    });

    await tx.user.update({
      where: { id: user.id },
      data,
    });
  });

  res.status(200).json({ success: true, data: { id: user.id } });
});

export default router;
