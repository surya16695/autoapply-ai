import type { JobPosting } from "@autoapply/core";
import { extractSkills } from "@autoapply/core";
import { httpJson, inferWorkMode, stripHtml } from "./http.ts";
import type { ApplicationPayload, Fetch, JobConnector, ListJobsParams, SubmitResult } from "./types.ts";

interface GhJob {
  id: number;
  title: string;
  absolute_url: string;
  updated_at: string;
  location?: { name?: string };
  content?: string;
  company_name?: string;
}

/**
 * Greenhouse Job Board API (https://developers.greenhouse.io/job-board.html).
 * - GET endpoints are public → job discovery per board token.
 * - POST /applications requires the EMPLOYER's Job Board API key (Basic auth) and must be
 *   proxied server-side. We only use it when an employer has authorised us (B2B channel);
 *   otherwise applications go through assisted mode on the hosted form.
 */
export class GreenhouseConnector implements JobConnector {
  readonly kind = "greenhouse";
  readonly displayName = "Greenhouse job boards";
  readonly capabilities = {
    search: true,
    submission: "browser_submit" as const,
    requiresConnection: false,
    termsNote: "Public Job Board API for listings; hosted application form filled by Selenium. API POST only with an employer key.",
  };
  private fetchImpl: Fetch;
  constructor(fetchImpl: Fetch = fetch) {
    this.fetchImpl = fetchImpl;
  }

  async listJobs({ board, query, limit = 500 }: ListJobsParams): Promise<JobPosting[]> {
    if (!board) throw new Error("greenhouse.listJobs requires a board token");
    const data = await httpJson<{ jobs: GhJob[] }>(
      `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board)}/jobs?content=true`,
      {},
      { fetchImpl: this.fetchImpl },
    );
    const q = query?.toLowerCase();
    return data.jobs
      .filter((j) => !q || j.title.toLowerCase().includes(q))
      .slice(0, limit)
      .map((j) => {
        const description = stripHtml(j.content ?? "");
        const location = j.location?.name;
        return {
          id: `greenhouse:${board}:${j.id}`,
          source: this.kind,
          externalId: `${board}:${j.id}`,
          url: j.absolute_url,
          title: j.title,
          company: j.company_name ?? board,
          location,
          workMode: inferWorkMode(`${location ?? ""} ${description.slice(0, 600)}`),
          description,
          requiredSkills: extractSkills(description),
          postedAt: j.updated_at,
        } satisfies JobPosting;
      });
  }

  applyUrl(job: JobPosting): string {
    return job.url;
  }

  /** Employer-authorised submission. credentials.apiKey = employer Job Board API key. */
  async submit(job: JobPosting, p: ApplicationPayload, credentials: Record<string, string>): Promise<SubmitResult> {
    if (!credentials.apiKey) return { ok: false, error: "employer API key not configured", retryable: false };
    const [board, id] = job.externalId.split(":");
    const body = {
      first_name: p.firstName,
      last_name: p.lastName,
      email: p.email,
      phone: p.phone,
      resume_content: p.resume.base64,
      resume_content_filename: p.resume.filename,
      cover_letter_text: p.coverLetter,
      ...p.answers,
    };
    try {
      const res = await httpJson<{ success?: string; id?: number }>(
        `https://boards-api.greenhouse.io/v1/boards/${board}/jobs/${id}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Basic ${Buffer.from(`${credentials.apiKey}:`).toString("base64")}`,
          },
          body: JSON.stringify(body),
        },
        { fetchImpl: this.fetchImpl, retries: 1 },
      );
      return { ok: true, externalRef: res.id ? String(res.id) : undefined };
    } catch (e) {
      return { ok: false, error: (e as Error).message, retryable: (e as { status?: number }).status === 429 };
    }
  }
}
