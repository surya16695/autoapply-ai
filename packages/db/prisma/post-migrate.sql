-- Indexes Prisma cannot express. Applied by `pnpm --filter @autoapply/db run post-migrate`.

-- Approximate nearest-neighbour search on job embeddings (cosine).
CREATE INDEX IF NOT EXISTS job_embedding_hnsw ON "Job" USING hnsw (embedding vector_cosine_ops) WITH (m = 16, ef_construction = 64);
CREATE INDEX IF NOT EXISTS resume_embedding_hnsw ON "Resume" USING hnsw (embedding vector_cosine_ops);

-- Only one default resume per user.
CREATE UNIQUE INDEX IF NOT EXISTS resume_one_default ON "Resume" ("userId") WHERE "isDefault";

-- Open jobs only — the hot path for matching.
CREATE INDEX IF NOT EXISTS job_open_recent ON "Job" ("postedAt" DESC) WHERE "closedAt" IS NULL;

-- Audit log is append-only for the application role.
REVOKE UPDATE, DELETE ON "AuditLog" FROM autoapply_app;
