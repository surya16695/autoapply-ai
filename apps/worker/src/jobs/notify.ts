import { applicationNeedsYou, applicationSubmitted, ConsoleSender, DEFAULT_BRAND, SendGridSender, summary, type Brand, type EmailSender } from "@autoapply/email";
import { skillGapReport, type MatchResult } from "@autoapply/core";
import { prisma } from "@autoapply/db";
import { env } from "../env.ts";

const sender: EmailSender = env.sendgridKey ? new SendGridSender(env.sendgridKey) : new ConsoleSender();

function brandFor(tenant: { name: string; branding: unknown }): Brand {
  const b = (tenant.branding ?? {}) as Partial<Brand>;
  return { ...DEFAULT_BRAND, appUrl: env.appUrl, ...b, productName: b.productName ?? tenant.name };
}

/** Notification rows give idempotency (dedupeKey unique) and an audit trail of what was sent. */
async function deliver(userId: string, template: string, dedupeKey: string, payload: object, render: () => { subject: string; html: string; text: string }, to: string, from: string) {
  const row = await prisma.notification.upsert({ where: { dedupeKey }, create: { userId, template, dedupeKey, payload }, update: {} });
  if (row.status === "sent") return;
  try {
    const out = await sender.send({ ...render(), to, from, dedupeKey, categories: [template] });
    await prisma.notification.update({ where: { id: row.id }, data: { status: "sent", sentAt: new Date(), providerMessageId: out.id } });
  } catch (e) {
    await prisma.notification.update({ where: { id: row.id }, data: { status: "failed" } });
    throw e;
  }
}

export async function notify(data: { template: string; applicationId: string; reasons?: string[] }) {
  const app = await prisma.application.findUniqueOrThrow({
    where: { id: data.applicationId },
    include: { job: { include: { company: true } }, resume: true, user: { include: { tenant: true } } },
  });
  const brand = brandFor(app.user.tenant);
  const from = app.user.tenant.emailFrom ?? env.emailFrom;
  const d = {
    applicationId: app.publicId,
    jobTitle: app.job.title,
    company: app.job.company.name,
    location: app.job.location ?? undefined,
    appliedAt: app.submittedAt ?? new Date(),
    applicationUrl: app.job.url,
    platform: app.job.source.charAt(0) + app.job.source.slice(1).toLowerCase(),
    matchScore: app.matchScore,
    resumeLabel: app.resume.label,
  };
  const render =
    data.template === "application_submitted"
      ? () => applicationSubmitted(d, brand, app.user.timezone)
      : () => applicationNeedsYou({ ...d, reasons: data.reasons ?? ["Ready for your review — submit on the employer's site"] }, brand);
  await deliver(app.userId, data.template, `${data.template}:${app.id}`, d, render, app.user.email, from);
}

/** notify.summaries — repeatable job; fans out per user at their local morning. */
export async function sendSummaries({ period }: { period: "daily" | "weekly" }) {
  const days = period === "daily" ? 1 : 7;
  const since = new Date(Date.now() - days * 86_400_000);
  const users = await prisma.user.findMany({
    where: { deletedAt: null, applications: { some: { updatedAt: { gte: since } } } },
    include: { tenant: true },
  });
  const dateKey = new Date().toISOString().slice(0, 10);
  for (const u of users) {
    const apps = await prisma.application.findMany({ where: { userId: u.id, updatedAt: { gte: since } }, include: { job: { include: { company: true } } }, orderBy: { matchScore: "desc" } });
    const matches = await prisma.jobMatch.findMany({ where: { userId: u.id, createdAt: { gte: since } } });
    const gaps = skillGapReport(matches.map((m) => ({ eligible: m.eligible, missingSkills: m.missingSkills }) as MatchResult), 5).map((g) => g.skill);
    const data = {
      period,
      rangeLabel: `${since.toDateString()} – ${new Date().toDateString()}`,
      submitted: apps.filter((a) => a.status === "APPLIED" || (a.submittedAt && a.submittedAt >= since)).length,
      needsYou: apps.filter((a) => a.status === "NEEDS_USER" || a.status === "READY").length,
      interviews: apps.filter((a) => a.status === "INTERVIEW").length,
      rejected: apps.filter((a) => a.status === "REJECTED").length,
      topMatches: apps.map((a) => ({ jobTitle: a.job.title, company: a.job.company.name, score: a.matchScore, status: a.status.replace("_", " ").toLowerCase() })),
      skillGaps: gaps,
    };
    await deliver(u.id, `${period}_summary`, `${period}_summary:${u.id}:${dateKey}`, data, () => summary(data, brandFor(u.tenant)), u.email, u.tenant.emailFrom ?? env.emailFrom);
  }
  return { users: users.length };
}
