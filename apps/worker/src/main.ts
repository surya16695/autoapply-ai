import { Worker, type Processor } from "bullmq";
import { prisma } from "@autoapply/db";
import { env } from "./env.ts";
import { connection, enqueue, Q, queue, type QueueName } from "./queues.ts";
import { optimizeResume, parseResume } from "./jobs/resume.ts";
import { ingestBoard } from "./jobs/ingest.ts";
import { matchUser } from "./jobs/match.ts";
import { applyApi, applyBrowser } from "./jobs/apply.ts";
import { notify, sendSummaries } from "./jobs/notify.ts";
import { eraseDueUsers } from "./jobs/gdpr.ts";

/** Role → queues. In Kubernetes each role is its own Deployment so it scales independently. */
const ROLES: Record<string, [QueueName, Processor, number][]> = {
  ai: [
    [Q.parseResume, (j) => parseResume(j.data), 8],
    [Q.optimizeResume, (j) => optimizeResume(j.data), 4],
  ],
  ingest: [[Q.ingestJobs, (j) => ingestBoard(j.data), 10]],
  match: [[Q.matchUser, (j) => matchUser(j.data), 6]],
  apply: [
    [Q.applyBrowser, (j) => applyBrowser(j.data), env.browserConcurrency],
    [Q.applyApi, (j) => applyApi(j.data), 10],
  ],
  notify: [
    [Q.notify, (j) => notify(j.data), 20],
    [Q.summaries, async (j) => (j.name === "gdpr" ? eraseDueUsers() : j.name === "scheduler" ? schedule() : sendSummaries(j.data)), 1],
  ],
};

/** Every 15 min: re-match users whose searches are due and refresh stale boards. */
async function schedule() {
  const dueUsers = await prisma.savedSearch.findMany({
    where: { isActive: true, OR: [{ lastRunAt: null }, { lastRunAt: { lt: new Date(Date.now() - 4 * 3_600_000) } }] },
    select: { userId: true },
    distinct: ["userId"],
    take: 5000,
  });
  const bucket = Math.floor(Date.now() / 900_000);
  for (const { userId } of dueUsers) await enqueue(Q.matchUser, { userId }, `match:${userId}:${bucket}`);

  const companies = await prisma.company.findMany({ select: { atsBoards: true } });
  for (const c of companies) {
    for (const [source, board] of Object.entries(c.atsBoards as Record<string, string>)) {
      if (source === "greenhouse" || source === "lever") await enqueue(Q.ingestJobs, { source, board }, `ingest:${source}:${board}:${Math.floor(Date.now() / 3_600_000)}`);
    }
  }
  return { users: dueUsers.length };
}

async function main() {
  const roles = env.roles.includes("all") ? Object.keys(ROLES) : env.roles;
  const workers = roles.flatMap((r) => (ROLES[r] ?? []).map(([name, fn, concurrency]) => new Worker(name, fn, { connection, concurrency })));
  for (const w of workers) {
    w.on("failed", (job, err) => console.error(`[${w.name}] job ${job?.id} failed: ${err.message}`));
    w.on("completed", (job) => console.log(`[${w.name}] job ${job.id} done`));
  }

  if (roles.includes("notify")) {
    const q = queue(Q.summaries);
    await q.upsertJobScheduler("scheduler", { every: 15 * 60_000 }, { name: "scheduler" });
    await q.upsertJobScheduler("daily", { pattern: "0 8 * * *", tz: "Asia/Kolkata" }, { name: "summary", data: { period: "daily" } });
    await q.upsertJobScheduler("weekly", { pattern: "0 9 * * 1", tz: "Asia/Kolkata" }, { name: "summary", data: { period: "weekly" } });
    await q.upsertJobScheduler("gdpr", { pattern: "0 3 * * *" }, { name: "gdpr" });
  }

  console.log(`worker up: roles=${roles.join(",")} browserConcurrency=${env.browserConcurrency} dryRun=${env.dryRunApply}`);
  const shutdown = async () => {
    await Promise.all(workers.map((w) => w.close()));
    await connection.quit();
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
