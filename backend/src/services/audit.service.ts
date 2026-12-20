import type { Prisma } from "@prisma/client";

export type AuditActor = { actorId: number; ip?: string };

// Written in the same transaction as the mutation. No phone numbers, photos or tokens.
export async function recordAudit(
  tx: Prisma.TransactionClient,
  actor: AuditActor,
  action: string,
  targetType: string,
  targetId: number,
) {
  await tx.adminAudit.create({ data: { ...actor, action, targetType, targetId } });
}
