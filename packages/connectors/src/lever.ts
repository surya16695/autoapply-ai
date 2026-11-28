import type { JobPosting } from "@autoapply/core";
import { extractSkills } from "@autoapply/core";
import { httpJson, inferWorkMode } from "./http.ts";
import type { ApplicationPayload, Fetch, JobConnector, ListJobsParams, SubmitResult } from "./types.ts";

interface LeverPosting {
  id: string;
  text: string;
  hostedUrl: string;
  applyUrl: string;
  createdAt: number;
  workplaceType?: "remote" | "hybrid" | "on-site" | "unspecified";
  categories?: { location?: string; commitment?: string; team?: string };
  descriptionPlain?: string;
  lists?: { text: string; content: string }[];
  additionalPlain?: string;
  salaryRange?: { min?: number; max?: number; currency?: string };
}

/**
 * Lever Postings API (github.com/lever/postings-api).
 * - GET /v0/postings/{site}?mode=json is public.
 * - POST /v0/postings/{site}/{id}?key=... requires a key issued by the employer.
 *   ~2 req/s; 429 on excess → backoff in httpJson.
 */
export class LeverConnector implements JobConnector {
  readonly kind = "lever";
  readonly displayName = "Lever job boards";
  readonly capabilities = {
    search: true,
    submission: "browser_submit" as const,
    requiresConnection: false,
    termsNote: "Public Postings API for listings; hosted apply form filled by Selenium. API apply only with an employer key.",
  };
  private fetchImpl: Fetch;
  constructor(fetchImpl: Fetch = fetch) {
    this.fetchImpl = fetchImpl;
  }

  async listJobs({ board, query, limit = 500 }: ListJobsParams): Promise<JobPosting[]> {
    if (!board) throw new Error("lever.listJobs requires a site name");
    const postings = await httpJson<LeverPosting[]>(
      `https://api.lever.co/v0/postings/${encodeURIComponent(board)}?mode=json`,
      {},
      { fetchImpl: this.fetchImpl },
    );
    const q = query?.toLowerCase();
    return postings
      .filter((p) => !q || p.text.toLowerCase().includes(q))
      .slice(0, limit)
      .map((p) => {
        const description = [p.descriptionPlain, ...(p.lists ?? []).map((l) => `${l.text}\n${l.content.replace(/<[^>]+>/g, " ")}`), p.additionalPlain]
          .filter(Boolean)
          .join("\n");
        const wt = p.workplaceType === "on-site" ? "onsite" : p.workplaceType === "unspecified" ? undefined : p.workplaceType;
        return {
          id: `lever:${board}:${p.id}`,
          source: this.kind,
          externalId: `${board}:${p.id}`,
          url: p.hostedUrl,
          title: p.text,
          company: board,
          location: p.categories?.location,
          workMode: wt ?? inferWorkMode(`${p.categories?.location ?? ""} ${description.slice(0, 600)}`),
          salaryMin: p.salaryRange?.min,
          salaryMax: p.salaryRange?.max,
          currency: p.salaryRange?.currency,
          description,
          requiredSkills: extractSkills(description),
          postedAt: new Date(p.createdAt).toISOString(),
        } satisfies JobPosting;
      });
  }

  applyUrl(job: JobPosting): string {
    return `${job.url.replace(/\/$/, "")}/apply`;
  }

  async submit(job: JobPosting, p: ApplicationPayload, credentials: Record<string, string>): Promise<SubmitResult> {
    if (!credentials.apiKey) return { ok: false, error: "employer API key not configured", retryable: false };
    const [site, id] = job.externalId.split(":");
    const form = new FormData();
    form.set("name", `${p.firstName} ${p.lastName}`);
    form.set("email", p.email);
    if (p.phone) form.set("phone", p.phone);
    if (p.coverLetter) form.set("comments", p.coverLetter);
    if (p.linkedinUrl) form.set("urls[LinkedIn]", p.linkedinUrl);
    form.set("resume", new Blob([Buffer.from(p.resume.base64, "base64")], { type: p.resume.contentType }), p.resume.filename);
    try {
      const res = await httpJson<{ ok: boolean; applicationId?: string }>(
        `https://api.lever.co/v0/postings/${site}/${id}?key=${encodeURIComponent(credentials.apiKey)}`,
        { method: "POST", body: form },
        { fetchImpl: this.fetchImpl, retries: 1 },
      );
      return { ok: res.ok, externalRef: res.applicationId };
    } catch (e) {
      return { ok: false, error: (e as Error).message, retryable: (e as { status?: number }).status === 429 };
    }
  }
}
