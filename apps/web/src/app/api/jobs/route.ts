import { prisma } from "@autoapply/db";
import { route } from "@/lib/server";

/** Job search: matches for this user (already scored) plus a text filter. ES powers this at scale. */
export const GET = route(async ({ userId, req }) => {
  const sp = new URL(req.url).searchParams;
  const q = sp.get("q")?.trim();
  const remote = sp.get("remote") === "1";
  const matches = await prisma.jobMatch.findMany({
    where: {
      userId,
      eligible: true,
      job: {
        closedAt: null,
        ...(remote ? { workMode: "REMOTE" } : {}),
        ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" } }, { description: { contains: q, mode: "insensitive" } }, { company: { name: { contains: q, mode: "insensitive" } } }] } : {}),
      },
    },
    include: { job: { include: { company: true } } },
    orderBy: { score: "desc" },
    take: 50,
  });
  if (q) await prisma.recentSearch.create({ data: { userId, query: q } });
  return matches.map((m) => ({
    jobId: m.jobId,
    title: m.job.title,
    company: m.job.company.name,
    location: m.job.location,
    workMode: m.job.workMode,
    score: m.score,
    matchedSkills: m.matchedSkills,
    missingSkills: m.missingSkills,
    decision: m.decision,
    url: m.job.url,
  }));
});
