import { canonicalUrl, jobEmbeddingText, jobFingerprint, normalize, type JobPosting } from "@autoapply/core";
import { createRegistry } from "@autoapply/connectors";
import { prisma, setEmbedding, type ConnectorKind } from "@autoapply/db";
import { createEmbedder } from "../embedder.ts";

const registry = createRegistry();
const embedder = createEmbedder();

/**
 * jobs.ingest — pull one employer board from a sanctioned public API (Greenhouse / Lever).
 * Boards to crawl come from Company.atsBoards, seeded from a curated list and grown as users
 * paste job links (the resolver discovers new board tokens).
 * Upserts by (source, externalId); jobs missing from the latest pull are closed.
 */
export async function ingestBoard({ source, board }: { source: "greenhouse" | "lever"; board: string }) {
  const connector = registry.get(source)!;
  const jobs = await connector.listJobs({ board });
  const seen = new Set<string>();
  const toEmbed: { id: string; job: JobPosting }[] = [];

  for (const j of jobs) {
    seen.add(j.externalId);
    const company = await prisma.company.upsert({
      where: { normalized: normalize(j.company) },
      create: { name: j.company, normalized: normalize(j.company), atsBoards: { [source]: board } },
      update: {},
    });
    const kind = source.toUpperCase() as ConnectorKind;
    const existing = await prisma.job.findUnique({ where: { source_externalId: { source: kind, externalId: j.externalId } } });
    const data = {
      url: j.url,
      canonicalUrl: canonicalUrl(j.url),
      fingerprint: jobFingerprint(j),
      title: j.title,
      companyId: company.id,
      location: j.location,
      workMode: j.workMode ? (j.workMode.toUpperCase() as "REMOTE" | "HYBRID" | "ONSITE") : null,
      salaryMin: j.salaryMin,
      salaryMax: j.salaryMax,
      currency: j.currency,
      description: j.description,
      requiredSkills: j.requiredSkills ?? [],
      postedAt: j.postedAt ? new Date(j.postedAt) : null,
      lastSeenAt: new Date(),
      closedAt: null,
    };
    const row = existing
      ? await prisma.job.update({ where: { id: existing.id }, data })
      : await prisma.job.create({ data: { ...data, source: kind, externalId: j.externalId } });
    if (!existing || existing.description !== j.description) toEmbed.push({ id: row.id, job: j });
  }

  // Close jobs no longer listed on this board.
  await prisma.job.updateMany({
    where: { source: source.toUpperCase() as ConnectorKind, externalId: { startsWith: `${board}:`, notIn: [...seen] }, closedAt: null },
    data: { closedAt: new Date() },
  });

  for (let i = 0; i < toEmbed.length; i += 64) {
    const batch = toEmbed.slice(i, i + 64);
    const vecs = await embedder.embed(batch.map((b) => jobEmbeddingText(b.job)));
    await Promise.all(batch.map((b, k) => setEmbedding("Job", b.id, embedder.model, vecs[k])));
  }
  return { board, listed: jobs.length, embedded: toEmbed.length };
}
