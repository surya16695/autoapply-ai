import { Queue, type JobsOptions } from "bullmq";
import IORedis from "ioredis";
import { env } from "./env.ts";

export const connection = new IORedis(env.redisUrl, { maxRetriesPerRequest: null });

export const Q = {
  parseResume: "resume.parse",
  optimizeResume: "resume.optimize",
  ingestJobs: "jobs.ingest",
  embedJobs: "jobs.embed",
  matchUser: "match.user",
  applyBrowser: "apply.browser",
  applyApi: "apply.api",
  notify: "notify.email",
  summaries: "notify.summaries",
  gdpr: "gdpr.erasure",
} as const;

export type QueueName = (typeof Q)[keyof typeof Q];

const defaults: JobsOptions = {
  attempts: 3,
  backoff: { type: "exponential", delay: 10_000 },
  removeOnComplete: { age: 86_400, count: 10_000 },
  removeOnFail: { age: 7 * 86_400 },
};

const cache = new Map<string, Queue>();
export function queue(name: QueueName): Queue {
  let q = cache.get(name);
  if (!q) {
    q = new Queue(name, { connection, defaultJobOptions: defaults });
    cache.set(name, q);
  }
  return q;
}

/** Enqueue with a deterministic jobId so the same logical job is never queued twice. */
export function enqueue<T extends object>(name: QueueName, data: T, jobId: string, opts: JobsOptions = {}) {
  return queue(name).add(name, data, { jobId, ...opts });
}
