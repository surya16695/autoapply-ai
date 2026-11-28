import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({ log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"] });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

export * from "@prisma/client";

/** Store a pgvector embedding (Prisma has no native vector type). */
export async function setEmbedding(table: "Job" | "Resume", id: string, model: string, vector: number[]) {
  const literal = `[${vector.join(",")}]`;
  if (table === "Job") {
    await prisma.$executeRaw`UPDATE "Job" SET embedding = ${literal}::vector, "embeddingModel" = ${model} WHERE id = ${id}`;
  } else {
    await prisma.$executeRaw`UPDATE "Resume" SET embedding = ${literal}::vector, "embeddingModel" = ${model} WHERE id = ${id}`;
  }
}

/** k-NN candidate retrieval: open jobs closest to a resume embedding. */
export async function nearestJobs(resumeId: string, limit = 200): Promise<{ id: string; similarity: number }[]> {
  return prisma.$queryRaw<{ id: string; similarity: number }[]>`
    SELECT j.id, 1 - (j.embedding <=> r.embedding) AS similarity
    FROM "Job" j, "Resume" r
    WHERE r.id = ${resumeId} AND j."closedAt" IS NULL AND j.embedding IS NOT NULL
      AND j."embeddingModel" = r."embeddingModel"
    ORDER BY j.embedding <=> r.embedding
    LIMIT ${limit}`;
}
