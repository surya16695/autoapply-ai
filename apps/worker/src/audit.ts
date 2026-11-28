import { prisma } from "@autoapply/db";

export function audit(e: { userId?: string; actor: string; action: string; targetType?: string; targetId?: string; metadata?: Record<string, unknown> }) {
  return prisma.auditLog.create({ data: { ...e, metadata: (e.metadata ?? {}) as object } });
}
