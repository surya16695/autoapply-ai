import { adapterFor, humanPaceMs, limiterKeys, LIMITS, resolveTarget, type CandidateProfile } from "@autoapply/automation";
import { SeleniumPort, withDriver } from "@autoapply/automation/selenium";
import { createRegistry } from "@autoapply/connectors";
import { decryptField } from "@autoapply/db/crypto";
import { prisma } from "@autoapply/db";
import type { ParsedResume } from "@autoapply/core";
import { env } from "../env.ts";
import { connection, enqueue, Q } from "../queues.ts";
import { putObject, toTempFile, getObject } from "../storage.ts";
import { audit } from "../audit.ts";
import { llmCoverLetter } from "../llm.ts";
import { rm } from "node:fs/promises";
import { dirname } from "node:path";

async function loadContext(applicationId: string) {
  const app = await prisma.application.findUniqueOrThrow({
    where: { id: applicationId },
    include: { job: { include: { company: true } }, resume: true, user: { include: { profile: true, consents: true, tenant: true } } },
  });
  const parsed = app.resume.parsed as unknown as ParsedResume;
  const [first, ...rest] = (app.user.name ?? parsed.name ?? "").split(" ");
  const p = app.user.profile;
  const latest = (t: string) => app.user.consents.filter((c) => c.type === t).sort((a, b) => +b.createdAt - +a.createdAt)[0]?.granted ?? false;
  const profile: CandidateProfile = {
    firstName: first,
    lastName: rest.join(" "),
    email: app.user.email,
    phone: p?.phone ? decryptField(p.phone) : parsed.phone,
    location: p?.location ?? undefined,
    currentCompany: parsed.experience[0]?.company,
    currentTitle: parsed.experience[0]?.title,
    linkedinUrl: p?.linkedinUrl ?? undefined,
    githubUrl: p?.githubUrl ?? undefined,
    portfolioUrl: p?.portfolioUrl ?? undefined,
    yearsExperience: parsed.totalYearsExperience,
    workAuthorization: p?.workAuthorization ?? undefined,
    noticePeriodDays: p?.noticePeriodDays ?? undefined,
    screeningAnswers: (p?.screeningAnswers as Record<string, string>) ?? {},
    sensitiveConsent: latest("SENSITIVE_ANSWERS"),
  };
  return { app, parsed, profile };
}

/** Acquire a slot in a Redis sliding window; returns false when the budget is exhausted. */
async function takeToken(key: string, limit: number, windowSec: number): Promise<boolean> {
  const n = await connection.incr(key);
  if (n === 1) await connection.expire(key, windowSec);
  return n <= limit;
}

/**
 * apply.browser — one Selenium session per application on the Grid. BullMQ concurrency
 * (BROWSER_CONCURRENCY) × replicas gives parallelism; Redis budgets keep us polite per ATS
 * host and per employer board. Outcomes:
 *   submitted   → APPLIED + confirmation email
 *   needs_user  → NEEDS_USER + "finish your application" email (captcha / login / unknown Q)
 *   failed      → retried by BullMQ (3x, exponential backoff), then FAILED
 */
export async function applyBrowser({ applicationId }: { applicationId: string }) {
  const { app, parsed, profile } = await loadContext(applicationId);
  if (app.status === "APPLIED") return { already: true };
  const target = resolveTarget(app.job.url, { greenhouseBoard: (app.job.company.atsBoards as Record<string, string>)?.greenhouse });
  if (target.type !== "ats" || target.mode !== "browser_submit") {
    await prisma.application.update({ where: { id: app.id }, data: { status: "READY", mode: target.mode === "handoff" ? "HANDOFF" : "ASSISTED" } });
    return { rerouted: target.mode };
  }

  const keys = limiterKeys(target.ats, target.board, app.userId);
  const hostOk = await takeToken(`${keys.host}:${Math.floor(Date.now() / 60_000)}`, LIMITS.perAtsHostPerMinute[target.ats] ?? 5, 60);
  const boardOk = await takeToken(`${keys.board}:${Math.floor(Date.now() / 3_600_000)}`, LIMITS.perEmployerBoardPerHour, 3600);
  if (!hostOk || !boardOk) {
    await enqueue(Q.applyBrowser, { applicationId }, `apply:${applicationId}:retry:${Date.now()}`, { delay: 60_000 + Math.random() * 120_000 });
    return { deferred: true };
  }

  if (!app.coverLetter && env.anthropicKey) {
    const { letter } = await llmCoverLetter(parsed.summary ?? parsed.jobTitles.join(", "), { title: app.job.title, company: app.job.company.name, description: app.job.description }).catch(() => ({ letter: "" }));
    if (letter) {
      app.coverLetter = letter;
      await prisma.application.update({ where: { id: app.id }, data: { coverLetter: letter } });
    }
  }
  profile.coverLetter = app.coverLetter ?? undefined;

  await prisma.application.update({ where: { id: app.id }, data: { status: "SUBMITTING" } });
  const original = app.resume.parentId ? await prisma.resume.findUniqueOrThrow({ where: { id: app.resume.parentId } }) : app.resume;
  // Upload the user's original formatted file (PDF/DOCX); ATS text version is for scoring.
  const resumePath = await toTempFile(original.s3Key, `${profile.firstName}_${profile.lastName}_Resume.${original.mimeType === "application/pdf" ? "pdf" : "docx"}`);

  try {
    const outcome = await withDriver((driver) => adapterFor(target.ats).apply(new SeleniumPort(driver), target.applyUrl, profile, { resumePath }, { dryRun: env.dryRunApply, paceMs: () => humanPaceMs() }));
    if (outcome.screenshotPng) await putObject(`evidence/${app.userId}/${app.id}.png`, Buffer.from(outcome.screenshotPng, "base64"), "image/png");

    if (outcome.status === "submitted") {
      await prisma.application.update({ where: { id: app.id }, data: { status: "APPLIED", submittedAt: new Date(), lastStatusAt: new Date(), events: { create: { status: "APPLIED", source: "system", note: outcome.confirmationText?.slice(0, 300) } } } });
      await audit({ userId: app.userId, actor: "system:apply-browser", action: "application.submitted", targetType: "Application", targetId: app.id, metadata: { ats: target.ats, fields: outcome.filledFields.length } });
      await enqueue(Q.notify, { template: "application_submitted", applicationId: app.id }, `notify:submitted:${app.id}`);
    } else if (outcome.status === "needs_user") {
      await prisma.application.update({ where: { id: app.id }, data: { status: "NEEDS_USER", failureReason: outcome.reasons.join("; "), events: { create: { status: "NEEDS_USER", source: "system", note: outcome.reasons.join("; ") } } } });
      await enqueue(Q.notify, { template: "application_needs_you", applicationId: app.id, reasons: outcome.reasons }, `notify:needs:${app.id}`);
    } else {
      await prisma.application.update({ where: { id: app.id }, data: { status: "QUEUED", failureReason: outcome.reasons.join("; ") } });
      throw new Error(`apply failed: ${outcome.reasons.join("; ")}`); // BullMQ retry
    }
    return { status: outcome.status };
  } finally {
    await rm(dirname(resumePath), { recursive: true, force: true });
  }
}

/** apply.api — employer-authorised ATS key (tenant EmployerIntegration). */
export async function applyApi({ applicationId }: { applicationId: string }) {
  const { app, profile } = await loadContext(applicationId);
  const source = app.job.source.toLowerCase();
  const board = app.job.externalId.split(":")[0];
  const integration = await prisma.employerIntegration.findUnique({ where: { tenantId_ats_board: { tenantId: app.user.tenantId, ats: app.job.source, board } } });
  const connector = createRegistry().get(source);
  if (!integration || !connector?.submit) {
    await enqueue(Q.applyBrowser, { applicationId }, `apply:${applicationId}:browser`);
    return { fallback: "browser" };
  }
  const original = app.resume.parentId ? await prisma.resume.findUniqueOrThrow({ where: { id: app.resume.parentId } }) : app.resume;
  const res = await connector.submit(
    { id: app.job.id, source, externalId: app.job.externalId, url: app.job.url, title: app.job.title, company: app.job.company.name, description: app.job.description },
    {
      firstName: profile.firstName,
      lastName: profile.lastName,
      email: profile.email,
      phone: profile.phone,
      linkedinUrl: profile.linkedinUrl,
      coverLetter: app.coverLetter ?? undefined,
      resume: { filename: "resume.pdf", contentType: original.mimeType, base64: (await getObject(original.s3Key)).toString("base64") },
      answers: {},
    },
    { apiKey: decryptField(integration.encryptedKey) },
  );
  if (!res.ok) {
    if (res.retryable) throw new Error(res.error);
    await prisma.application.update({ where: { id: app.id }, data: { status: "FAILED", failureReason: res.error } });
    return { ok: false };
  }
  await prisma.application.update({ where: { id: app.id }, data: { status: "APPLIED", submittedAt: new Date(), externalRef: res.externalRef, events: { create: { status: "APPLIED", source: "ats_api" } } } });
  await audit({ userId: app.userId, actor: "system:apply-api", action: "application.submitted", targetType: "Application", targetId: app.id, metadata: { ats: source } });
  await enqueue(Q.notify, { template: "application_submitted", applicationId: app.id }, `notify:submitted:${app.id}`);
  return { ok: true };
}
