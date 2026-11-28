import { createHash } from "node:crypto";
import type { JobPosting, MatchResult } from "./types.ts";
import { normalize } from "./text.ts";

/**
 * Apply-policy engine: the single place that decides what happens to a matched job.
 * Every decision is returned with machine-readable reasons and written to the audit log.
 *
 * Submission modes per connector (see docs/10-auto-application-engine.md):
 *   - "api_submit"     sanctioned server-side submission (employer-authorised ATS key,
 *                      signed partner program). Only mode that may submit unattended.
 *   - "browser_submit" Selenium worker opens the employer's own public application form
 *                      (Greenhouse / Lever / Ashby / SmartRecruiters hosted pages), fills it
 *                      from the candidate profile and submits. Stops and escalates to the
 *                      user on CAPTCHA, login walls or unanswerable required questions.
 *   - "assisted"       form needs the candidate's own account on the employer tenant
 *                      (Workday): worker pre-fills what it can, user logs in and submits.
 *   - "handoff"        platforms whose terms forbid third-party automation (LinkedIn,
 *                      Indeed/Glassdoor, Naukri, Wellfound, ZipRecruiter, Monster): we deep
 *                      link to the posting with the tailored resume + answers ready to paste.
 */
export type SubmissionMode = "api_submit" | "browser_submit" | "assisted" | "handoff";

/** Modes that may submit without a human click (still require the user's AUTO_SUBMIT consent). */
export const UNATTENDED_MODES: SubmissionMode[] = ["api_submit", "browser_submit"];

export type Decision =
  | { action: "submit"; mode: "api_submit" | "browser_submit"; reasons: string[] }
  | { action: "queue_for_review"; mode: SubmissionMode; reasons: string[] }
  | { action: "skip"; reasons: string[] };

export interface ApplyPolicy {
  minMatchScore: number; // e.g. 80
  autoSubmit: boolean; // user opted in to unattended submission where sanctioned
  dailyCap: number; // hard cap on submissions/day (anti-spam)
  perCompanyCooldownDays: number; // don't re-apply to the same company within N days
  maxPerCompanyPer30d: number;
}

export const DEFAULT_POLICY: ApplyPolicy = {
  minMatchScore: 80,
  autoSubmit: false,
  dailyCap: 25,
  perCompanyCooldownDays: 30,
  maxPerCompanyPer30d: 3,
};

export interface ApplyHistory {
  fingerprints: Set<string>; // previously applied/queued fingerprints
  submittedToday: number;
  companyApplications: { company: string; appliedAt: Date }[];
}

/** Stable fingerprint for duplicate detection across sources (same job cross-posted). */
export function jobFingerprint(job: Pick<JobPosting, "company" | "title" | "location">): string {
  const key = [job.company, job.title.replace(/\(.*?\)|\b(sr|jr)\.?\b/gi, ""), job.location ?? ""]
    .map((s) => normalize(s).replace(/\b(inc|llc|ltd|pvt|private|limited|corp|co)\b\.?/g, "").replace(/\s+/g, " ").trim())
    .join("|");
  return createHash("sha256").update(key).digest("hex").slice(0, 32);
}

export function canonicalUrl(url: string): string {
  try {
    const u = new URL(url);
    for (const p of [...u.searchParams.keys()]) if (/^(utm_|gh_src|source|ref|trk|lever-source)/i.test(p)) u.searchParams.delete(p);
    u.hash = "";
    return u.toString().replace(/\/$/, "");
  } catch {
    return url;
  }
}

export function decide(
  job: JobPosting,
  match: MatchResult,
  connectorMode: SubmissionMode,
  policy: ApplyPolicy,
  history: ApplyHistory,
  now: Date = new Date(),
): Decision {
  const reasons: string[] = [];
  if (!match.eligible) return { action: "skip", reasons: match.hardFilterFailures };
  if (match.score < policy.minMatchScore) {
    return { action: "skip", reasons: [`match ${match.score} < threshold ${policy.minMatchScore}`] };
  }
  if (history.fingerprints.has(jobFingerprint(job))) return { action: "skip", reasons: ["duplicate: already applied or queued"] };

  const company = normalize(job.company);
  const recent = history.companyApplications.filter((a) => normalize(a.company) === company);
  const dayMs = 86_400_000;
  const within = (days: number) => recent.filter((a) => now.getTime() - a.appliedAt.getTime() < days * dayMs).length;
  if (within(policy.perCompanyCooldownDays) > 0 && within(30) >= policy.maxPerCompanyPer30d) {
    return { action: "skip", reasons: [`company cap: ${within(30)} applications to ${job.company} in 30 days`] };
  }
  if (history.submittedToday >= policy.dailyCap) {
    return { action: "queue_for_review", mode: connectorMode, reasons: [`daily cap ${policy.dailyCap} reached`] };
  }

  reasons.push(`match ${match.score} ≥ ${policy.minMatchScore}`);
  if ((connectorMode === "api_submit" || connectorMode === "browser_submit") && policy.autoSubmit) {
    return { action: "submit", mode: connectorMode, reasons };
  }
  if (UNATTENDED_MODES.includes(connectorMode)) reasons.push("auto-submit disabled by user");
  else reasons.push(`connector requires ${connectorMode} mode`);
  return { action: "queue_for_review", mode: connectorMode, reasons };
}
