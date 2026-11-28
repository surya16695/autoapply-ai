import { decide, DEFAULT_POLICY, jobFingerprint, scoreMatch, type JobPosting, type ParsedResume, type SearchPreferences } from "@autoapply/core";
import { resolveTarget } from "@autoapply/automation";
import { nearestJobs, prisma, Prisma } from "@autoapply/db";
import { createEmbedder } from "../embedder.ts";
import { enqueue, Q } from "../queues.ts";
import { audit } from "../audit.ts";
import { customAlphabet } from "nanoid";

const publicId = customAlphabet("23456789ABCDEFGHJKLMNPQRSTUVWXYZ", 6);
const embedder = createEmbedder();

function vectorOf(raw: unknown): number[] {
  return typeof raw === "string" ? JSON.parse(raw) : (raw as number[]);
}

/**
 * match.user — Stage 1: ANN retrieval (pgvector, top 300 by cosine) → Stage 2: hybrid
 * re-score in core.scoreMatch → Stage 3: policy decision → Stage 4: create Application rows
 * and enqueue the right apply queue. Idempotent: Application.idempotencyKey is unique.
 */
export async function matchUser({ userId }: { userId: string }) {
  const [user, atsResume, originalResume, searches, policyRow] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { consents: true } }),
    prisma.resume.findFirst({ where: { userId, kind: "ATS_OPTIMIZED", status: "PARSED" }, orderBy: { createdAt: "desc" } }),
    prisma.resume.findFirst({ where: { userId, kind: "ORIGINAL", status: "PARSED" }, orderBy: { createdAt: "desc" } }),
    prisma.savedSearch.findMany({ where: { userId, isActive: true } }),
    prisma.applyPolicy.findUnique({ where: { userId } }),
  ]);
  // Embeddings live on the original (parsed) resume; the ATS version is what gets "used".
  const resume = originalResume;
  const resumeUsed = atsResume ?? originalResume;
  if (!resume?.parsed || !searches.length || policyRow?.paused) return { skipped: true };

  const latest = (t: string) => user.consents.filter((c) => c.type === t).sort((a, b) => +b.createdAt - +a.createdAt)[0]?.granted ?? false;
  if (!latest("AI_PROCESSING")) return { skipped: "no AI processing consent" };
  const policy = { ...DEFAULT_POLICY, ...(policyRow ?? {}), autoSubmit: (policyRow?.autoSubmit ?? false) && latest("AUTO_SUBMIT") };

  const parsed = resume.parsed as unknown as ParsedResume;
  const candidates = await nearestJobs(resume.id, 300);
  const jobs = await prisma.job.findMany({ where: { id: { in: candidates.map((c) => c.id) } }, include: { company: true } });
  const embeddingRows = await prisma.$queryRaw<{ id: string; v: string }[]>`SELECT id, embedding::text AS v FROM "Job" WHERE id = ANY(${jobs.map((j) => j.id)})`;
  const jobVecs = new Map(embeddingRows.map((r) => [r.id, vectorOf(r.v)]));
  const [resumeVecRow] = await prisma.$queryRaw<{ v: string }[]>`SELECT embedding::text AS v FROM "Resume" WHERE id = ${resume.id}`;
  const resumeVec = vectorOf(resumeVecRow.v);

  const since = new Date(Date.now() - 30 * 86_400_000);
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const past = await prisma.application.findMany({ where: { userId, createdAt: { gte: since } }, include: { job: { include: { company: true } } } });
  const history = {
    fingerprints: new Set((await prisma.application.findMany({ where: { userId }, select: { fingerprint: true } })).map((a) => a.fingerprint)),
    submittedToday: past.filter((a) => a.submittedAt && a.submittedAt >= startOfDay).length,
    companyApplications: past.map((a) => ({ company: a.job.company.name, appliedAt: a.createdAt })),
  };

  let queued = 0;
  for (const s of searches) {
    const prefs: SearchPreferences = {
      keywords: s.keywords,
      titles: s.titles,
      locations: s.locations,
      workModes: s.workModes.map((m) => m.toLowerCase() as SearchPreferences["workModes"][number]),
      salaryMin: s.salaryMin ?? undefined,
      salaryMax: s.salaryMax ?? undefined,
      experienceLevels: s.experienceLevels.map((l) => l.toLowerCase() as SearchPreferences["experienceLevels"][number]),
      excludedCompanies: s.excludedCompanies,
    };
    for (const j of jobs) {
      const vec = jobVecs.get(j.id);
      if (!vec) continue;
      const posting: JobPosting = {
        id: j.id,
        source: j.source.toLowerCase(),
        externalId: j.externalId,
        url: j.url,
        title: j.title,
        company: j.company.name,
        location: j.location ?? undefined,
        workMode: j.workMode?.toLowerCase() as JobPosting["workMode"],
        salaryMin: j.salaryMin ?? undefined,
        salaryMax: j.salaryMax ?? undefined,
        description: j.description,
        requiredSkills: j.requiredSkills,
      };
      const m = scoreMatch({ resume: parsed, resumeVector: resumeVec, job: posting, jobVector: vec, prefs, calibration: embedder.calibration });
      const target = resolveTarget(j.url, { greenhouseBoard: (j.company.atsBoards as Record<string, string>)?.greenhouse });
      const d = decide(posting, m, target.mode, policy, history);

      const breakdown = m.breakdown as unknown as Prisma.InputJsonObject;
      await prisma.jobMatch.upsert({
        where: { userId_jobId: { userId, jobId: j.id } },
        create: { userId, jobId: j.id, resumeId: resume.id, score: m.score, breakdown, matchedSkills: m.matchedSkills, missingSkills: m.missingSkills, eligible: m.eligible, decision: d.action, decisionReasons: d.reasons },
        update: { score: m.score, breakdown, decision: d.action, decisionReasons: d.reasons },
      });
      if (d.action === "skip") continue;

      const fingerprint = jobFingerprint(posting);
      const app = await prisma.application
        .create({
          data: {
            publicId: `AA-${publicId()}`,
            userId,
            jobId: j.id,
            resumeId: resumeUsed!.id,
            mode: (d.action === "submit" ? d.mode : target.mode).toUpperCase() as "BROWSER_SUBMIT",
            status: d.action === "submit" ? "QUEUED" : "READY",
            matchScore: m.score,
            fingerprint,
            idempotencyKey: `${userId}:${fingerprint}`,
          },
        })
        .catch((e: { code?: string }) => (e.code === "P2002" ? null : Promise.reject(e))); // duplicate → skip
      if (!app) continue;
      history.fingerprints.add(fingerprint);
      queued++;
      await audit({ userId, actor: "system:match", action: `application.${d.action}`, targetType: "Application", targetId: app.id, metadata: { score: m.score, reasons: d.reasons, mode: app.mode } });

      if (d.action === "submit") {
        history.submittedToday++;
        const q = d.mode === "api_submit" ? Q.applyApi : Q.applyBrowser;
        await enqueue(q, { applicationId: app.id }, `apply:${app.id}`);
      } else {
        await enqueue(Q.notify, { template: "application_ready", applicationId: app.id }, `notify:ready:${app.id}`);
      }
    }
  }
  await prisma.savedSearch.updateMany({ where: { userId, isActive: true }, data: { lastRunAt: new Date() } });
  return { candidates: jobs.length, queued };
}
