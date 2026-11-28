import { z } from "zod";
import { prisma } from "@autoapply/db";
import { enqueue, route } from "@/lib/server";

const schema = z.object({
  name: z.string().min(1).max(80),
  query: z.string().max(200).default(""),
  keywords: z.array(z.string().max(60)).max(20).default([]),
  titles: z.array(z.string().max(80)).max(10).default([]),
  locations: z.array(z.string().max(80)).max(10).default([]),
  workModes: z.array(z.enum(["REMOTE", "HYBRID", "ONSITE"])).default([]),
  salaryMin: z.number().int().positive().optional(),
  salaryMax: z.number().int().positive().optional(),
  currency: z.string().length(3).default("INR"),
  experienceLevels: z.array(z.enum(["INTERN", "ENTRY", "MID", "SENIOR", "LEAD", "EXECUTIVE"])).default([]),
  excludedCompanies: z.array(z.string().max(80)).max(50).default([]),
});

export const GET = route(async ({ userId }) => prisma.savedSearch.findMany({ where: { userId }, orderBy: { createdAt: "desc" } }));

export const POST = route(async ({ userId, req }) => {
  const data = schema.parse(await req.json());
  if ((await prisma.savedSearch.count({ where: { userId } })) >= 10) return Response.json({ error: "max 10 saved searches" }, { status: 409 });
  const s = await prisma.savedSearch.create({ data: { ...data, userId } });
  await prisma.recentSearch.create({ data: { userId, query: data.query || data.titles.join(", ") } });
  await enqueue("match.user", { userId }, `match:${userId}:${Date.now()}`);
  return s;
});
