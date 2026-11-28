"use server";
import { hash } from "@node-rs/argon2";
import { headers } from "next/headers";
import { z } from "zod";
import { prisma } from "@autoapply/db";
import { currentTenant } from "@/lib/tenant";
import { rateLimit } from "@/lib/rate-limit";

const POLICY_VERSION = "2026-11-01";
const schema = z.object({
  name: z.string().min(1).max(120),
  email: z.string().email().max(254),
  password: z.string().min(12, "Password must be at least 12 characters").max(200),
  consent: z.literal("on", { errorMap: () => ({ message: "Please accept the terms to continue" }) }),
});

export async function registerUser(form: FormData) {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0] ?? "unknown";
  if (!(await rateLimit(`signup:${ip}`, 5, 3600))) throw new Error("signup:Too many attempts, try again later");
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) throw new Error(`signup:${parsed.error.issues[0].message}`);
  const tenant = await currentTenant();
  const exists = await prisma.user.findUnique({ where: { tenantId_email: { tenantId: tenant.id, email: parsed.data.email } } });
  if (exists) throw new Error("signup:An account with this email already exists");

  const passwordHash = await hash(parsed.data.password, { memoryCost: 19456, timeCost: 2, parallelism: 1 }); // OWASP argon2id
  const ua = h.get("user-agent") ?? undefined;
  await prisma.user.create({
    data: {
      tenantId: tenant.id,
      name: parsed.data.name,
      email: parsed.data.email,
      passwordHash,
      applyPolicy: { create: {} },
      consents: {
        create: (["TERMS", "PRIVACY", "AI_PROCESSING"] as const).map((type) => ({ type, version: POLICY_VERSION, granted: true, ip, userAgent: ua })),
      },
    },
  });
}
