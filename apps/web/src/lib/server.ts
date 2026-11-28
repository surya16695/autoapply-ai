import "server-only";
import { Queue } from "bullmq";
import IORedis from "ioredis";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { auth } from "@/auth";
import { prisma } from "@autoapply/db";
import { rateLimit } from "./rate-limit";

const connection = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", { maxRetriesPerRequest: null, lazyConnect: true });
const queues = new Map<string, Queue>();
export function enqueue(name: string, data: object, jobId: string) {
  let q = queues.get(name);
  if (!q) queues.set(name, (q = new Queue(name, { connection })));
  return q.add(name, data, { jobId, attempts: 3, backoff: { type: "exponential", delay: 10_000 } });
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Authenticated route wrapper: session, RBAC, per-user rate limit, uniform errors. */
export function route<T>(
  handler: (ctx: { userId: string; role: string; tenantId: string; req: Request; params: Record<string, string> }) => Promise<T>,
  opts: { roles?: string[]; limit?: number } = {},
) {
  return async (req: Request, { params }: { params?: Promise<Record<string, string>> } = {}) => {
    try {
      const session = await auth();
      if (!session?.user?.id) throw new HttpError(401, "unauthenticated");
      if (opts.roles && !opts.roles.includes(session.user.role)) throw new HttpError(403, "forbidden");
      if (!(await rateLimit(`api:${session.user.id}`, opts.limit ?? 120, 60))) throw new HttpError(429, "rate limited");
      const result = await handler({ userId: session.user.id, role: session.user.role, tenantId: session.user.tenantId, req, params: (await params) ?? {} });
      return result instanceof Response ? result : NextResponse.json(result ?? { ok: true });
    } catch (e) {
      if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
      if (e instanceof ZodError) return NextResponse.json({ error: "validation", issues: e.issues }, { status: 422 });
      console.error(e);
      return NextResponse.json({ error: "internal" }, { status: 500 });
    }
  };
}

export function audit(userId: string, action: string, targetType?: string, targetId?: string, metadata: object = {}, ip?: string) {
  return prisma.auditLog.create({ data: { userId, actor: `user:${userId}`, action, targetType, targetId, metadata, ip } });
}

export function clientIp(req: Request) {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
}
