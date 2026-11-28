function req(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined) throw new Error(`missing env ${name}`);
  return v;
}

export const env = {
  redisUrl: req("REDIS_URL", "redis://localhost:6379"),
  appUrl: req("APP_URL", "http://localhost:3000"),
  anthropicKey: process.env.ANTHROPIC_API_KEY,
  anthropicModel: req("ANTHROPIC_MODEL", "claude-sonnet-5-5"),
  openaiKey: process.env.OPENAI_API_KEY,
  embeddingProvider: req("EMBEDDING_PROVIDER", "hashing") as "hashing" | "openai" | "sentence-transformers",
  embeddingServiceUrl: req("EMBEDDING_SERVICE_URL", "http://localhost:8001"),
  sendgridKey: process.env.SENDGRID_API_KEY,
  emailFrom: req("EMAIL_FROM", "AutoApply AI <notifications@autoapply.ai>"),
  s3Bucket: req("S3_BUCKET", "autoapply-resumes-dev"),
  browserConcurrency: Number(process.env.BROWSER_CONCURRENCY ?? 4),
  dryRunApply: process.env.DRY_RUN_APPLY === "true", // fill forms but never click submit
  roles: (process.env.WORKER_ROLES ?? "all").split(","), // scale queues independently in k8s
};
