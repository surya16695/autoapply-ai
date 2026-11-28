import { prisma } from "@autoapply/db";
import { audit, clientIp, route } from "@/lib/server";

/** GDPR Art. 15/20 — export everything we hold about the user as JSON. */
export const GET = route(
  async ({ userId, req }) => {
    const data = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true, email: true, name: true, createdAt: true, timezone: true, plan: true,
        profile: true, consents: true, searches: true, applyPolicy: true,
        resumes: { select: { id: true, label: true, kind: true, parsed: true, atsScore: true, createdAt: true } },
        applications: { include: { job: { select: { title: true, url: true, company: { select: { name: true } } } }, events: true } },
        connections: { select: { kind: true, mode: true, status: true, connectedAt: true } },
        notifications: { select: { template: true, sentAt: true } },
      },
    });
    await audit(userId, "user.data_exported", undefined, undefined, {}, clientIp(req));
    return new Response(JSON.stringify(data, null, 2), {
      headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="autoapply-export-${userId}.json"` },
    });
  },
  { limit: 5 },
);

/** GDPR Art. 17 — request erasure. Immediate deactivation; hard delete by worker after 30 days. */
export const DELETE = route(async ({ userId, req }) => {
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { deletedAt: new Date() } }),
    prisma.applyPolicy.updateMany({ where: { userId }, data: { paused: true } }),
    prisma.savedSearch.updateMany({ where: { userId }, data: { isActive: false } }),
    prisma.platformConnection.updateMany({ where: { userId }, data: { status: "revoked", revokedAt: new Date(), encryptedCredentials: null } }),
    prisma.session.deleteMany({ where: { userId } }),
  ]);
  await audit(userId, "user.erasure_requested", undefined, undefined, {}, clientIp(req));
  return { ok: true, hardDeleteAfterDays: 30 };
});
