import type { JobPosting, SubmissionMode } from "@autoapply/core";

export interface ConnectorCapabilities {
  /** Can list jobs through an official/public channel. */
  search: boolean;
  /** How applications are submitted. Determined by the platform's terms, not technical feasibility. */
  submission: SubmissionMode;
  /** User must connect an account (OAuth / employer key) before use. */
  requiresConnection: boolean;
  /** Citation for the terms that set `submission`; shown in Settings → Connections. */
  termsNote: string;
}

export interface ListJobsParams {
  /** Board/tenant identifier, e.g. Greenhouse board token "stripe", Lever site "netflix". */
  board?: string;
  query?: string;
  location?: string;
  limit?: number;
}

export interface ApplicationPayload {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  resume: { filename: string; contentType: string; base64: string };
  coverLetter?: string;
  linkedinUrl?: string;
  answers: Record<string, string>;
}

export interface SubmitResult {
  ok: boolean;
  externalRef?: string;
  error?: string;
  retryable?: boolean;
}

export interface JobConnector {
  readonly kind: string;
  readonly displayName: string;
  readonly capabilities: ConnectorCapabilities;
  listJobs(params: ListJobsParams): Promise<JobPosting[]>;
  /** Only implemented for `api_submit` connectors. `credentials` are decrypted just-in-time. */
  submit?(job: JobPosting, payload: ApplicationPayload, credentials: Record<string, string>): Promise<SubmitResult>;
  /** URL the user is sent to for assisted / handoff modes. */
  applyUrl(job: JobPosting): string;
}

export type Fetch = typeof fetch;
