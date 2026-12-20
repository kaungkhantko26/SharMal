import prisma from "../config/prisma";
import { recordAudit, type AuditActor } from "./audit.service";

export async function reviewAgent(id: number, approved: boolean, revert: boolean, actor: AuditActor) {
  return prisma.$transaction(async tx => {
    // Agent profile edits take this same lock before reading identity/snapshot fields.
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${id} FOR UPDATE`;
    const agent = await tx.user.findUnique({
      where: { id },
      select: { agentPhone: true, previousAgentPhone: true, previousAgentPhoto: true },
    });
    if (!agent?.agentPhone) return false;
    const restore = !approved && revert &&
      (agent.previousAgentPhone !== null || agent.previousAgentPhoto !== null);
    await tx.user.update({
      where: { id },
      data: restore ? {
        ...(agent.previousAgentPhone !== null ? { agentPhone: agent.previousAgentPhone } : {}),
        agentPhoto: agent.previousAgentPhoto,
        agentApproved: true,
        previousAgentPhone: null,
        previousAgentPhoto: null,
      } : {
        agentApproved: approved,
        ...(approved ? { previousAgentPhone: null, previousAgentPhoto: null } : {}),
      },
    });
    await recordAudit(tx, actor, restore ? "AGENT_RESTORE" : approved ? "AGENT_APPROVE" : "AGENT_REJECT", "User", id);
    return true;
  });
}
