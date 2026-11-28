import { z } from "zod";
import { prisma } from "@autoapply/db";
import { audit, clientIp, route } from "@/lib/server";

const schema = z.object({
  minMatchScore: z.number().int().min(50).max(100),
  autoSubmit: z.boolean(),
  dailyCap: z.number().int().min(1).max(50), // hard ceiling protects users and employers from spam
  perCompanyCooldownDays: z.number().int().min(7).max(180),
  maxPerCompanyPer30d: z.number().int().min(1).max(5),
  paused: z.boolean(),
});

export const GET = route(async ({ userId }) => prisma.applyPolicy.upsert({ where: { userId }, create: { userId }, update: {} }));

export const PUT = route(async ({ userId, req }) => {
  const data = schema.parse(await req.json());
  const ip = clientIp(req);
  const ua = req.headers.get("user-agent") ?? undefined;
  const ops = [prisma.applyPolicy.upsert({ where: { userId }, create: { userId, ...data }, update: data })];
  // Turning on unattended submission is a consent event, recorded with version, IP and UA.
  const before = await prisma.applyPolicy.findUnique({ where: { userId } });
  if (before?.autoSubmit !== data.autoSubmit) {
    ops.push(prisma.consent.create({ data: { userId, type: "AUTO_SUBMIT", version: "2026-11-01", granted: data.autoSubmit, ip, userAgent: ua } }) as never);
  }
  const [policy] = await prisma.$transaction(ops);
  await audit(userId, "policy.updated", "ApplyPolicy", userId, data, ip);
  return policy;
});
