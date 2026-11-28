import { prisma } from "@autoapply/db";
import type { ParsedResume } from "@autoapply/core";
import { route } from "@/lib/server";

/**
 * AI-assisted search suggestions: derived from the parsed resume (titles, top skills) and
 * adjacent titles. Deterministic and instant; an LLM "expand" can be layered on later.
 */
const ADJACENT: Record<string, string[]> = {
  "software engineer": ["Backend Engineer", "Full Stack Developer", "Platform Engineer"],
  "full stack": ["Frontend Engineer", "Software Engineer", "Product Engineer"],
  "data scientist": ["Machine Learning Engineer", "Data Analyst", "Applied Scientist"],
  "product manager": ["Product Owner", "Technical Product Manager", "Growth PM"],
};

export const GET = route(async ({ userId, req }) => {
  const q = new URL(req.url).searchParams.get("q")?.toLowerCase() ?? "";
  const resume = await prisma.resume.findFirst({ where: { userId, kind: "ORIGINAL", status: "PARSED" }, orderBy: { createdAt: "desc" } });
  const parsed = resume?.parsed as ParsedResume | undefined;
  const out = new Set<string>();
  for (const t of parsed?.jobTitles ?? []) out.add(t);
  for (const [k, v] of Object.entries(ADJACENT)) if ((parsed?.jobTitles ?? []).some((t) => t.toLowerCase().includes(k)) || q.includes(k)) v.forEach((x) => out.add(x));
  for (const s of (parsed?.skills ?? []).slice(0, 3)) out.add(`${s} developer`);
  const recent = await prisma.recentSearch.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 5, distinct: ["query"] });
  return {
    suggestions: [...out].filter((s) => !q || s.toLowerCase().includes(q) || q.length < 2).slice(0, 8),
    recent: recent.map((r) => r.query),
  };
});
