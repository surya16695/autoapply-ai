import type { JobPosting } from "@autoapply/core";
import type { JobConnector } from "./types.ts";

/**
 * Platforms whose terms prohibit third-party automation of the apply flow (late-2026 review,
 * see docs/research/platform-automation-rules-2026.md). We never store passwords or session
 * cookies for these and never drive their UI. Supported experience:
 *  - jobs reach us through sanctioned channels only (partner feeds, official MCP job-search
 *    servers where licensed, or the employer's own ATS board when the same job is cross-posted);
 *  - the user gets a "Ready to apply" card: tailored resume, cover letter, pre-written answers,
 *    and a deep link. They submit on the platform themselves; we track it.
 */
function handoff(kind: string, displayName: string, termsNote: string): JobConnector {
  return {
    kind,
    displayName,
    capabilities: { search: false, submission: "handoff", requiresConnection: false, termsNote },
    async listJobs() {
      return [];
    },
    applyUrl: (job: JobPosting) => job.url,
  };
}

export const linkedin = handoff("linkedin", "LinkedIn", "User Agreement §8.2 prohibits bots and automation add-ons; Apply Connect is ATS-partner only.");
export const indeed = handoff("indeed", "Indeed", "Terms §A.3.5 (Sept 2026) prohibit automating Indeed Apply outside Indeed's official vendors.");
export const glassdoor = handoff("glassdoor", "Glassdoor", "Merged into Indeed (July 2026); Indeed terms apply.");
export const ziprecruiter = handoff("ziprecruiter", "ZipRecruiter", "Terms prohibit bots; Partner API is job-posting only.");
export const monster = handoff("monster", "Monster", "Terms prohibit automated access; feeds require a BOLD partner agreement.");
export const naukri = handoff("naukri", "Naukri", "Terms prohibit automated access and credential sharing; 50 applies/day cap.");
export const wellfound = handoff("wellfound", "Wellfound", "Terms prohibit automated load beyond human use; DataDome bot protection.");

/**
 * Workday: no public candidate API; each employer tenant (myworkdayjobs.com) has its own
 * candidate account. Assisted mode: the extension pre-fills the tenant's form in the user's
 * browser from the profile; the user logs in, reviews and submits. CAPTCHAs are never solved
 * by us.
 */
export const workday: JobConnector = {
  kind: "workday",
  displayName: "Workday career sites",
  capabilities: {
    search: false,
    submission: "assisted",
    requiresConnection: false,
    termsNote: "No public candidate API; per-employer accounts. Browser-assisted fill, user submits.",
  },
  async listJobs() {
    return [];
  },
  applyUrl: (job) => job.url,
};
