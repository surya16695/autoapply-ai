"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/auth";
import { prisma } from "@autoapply/db";

async function owned(applicationId: string) {
  const userId = (await auth())?.user.id;
  if (!userId) throw new Error("unauthenticated");
  const a = await prisma.application.findFirst({ where: { id: applicationId, userId } });
  if (!a) throw new Error("not found");
  return { a, userId };
}

export async function markSubmitted(applicationId: string) {
  const { a, userId } = await owned(applicationId);
  await prisma.application.update({ where: { id: a.id }, data: { status: "APPLIED", submittedAt: new Date(), events: { create: { status: "APPLIED", source: "user" } } } });
  await prisma.auditLog.create({ data: { userId, actor: `user:${userId}`, action: "application.marked_submitted", targetType: "Application", targetId: a.id } });
  revalidatePath(`/applications/${a.publicId}`);
}

const statusSchema = z.enum(["APPLIED", "VIEWED", "IN_REVIEW", "INTERVIEW", "OFFER", "REJECTED", "WITHDRAWN"]);
export async function updateStatus(applicationId: string, form: FormData) {
  const { a } = await owned(applicationId);
  const status = statusSchema.parse(form.get("status"));
  await prisma.application.update({ where: { id: a.id }, data: { status, lastStatusAt: new Date(), events: { create: { status, source: "user" } } } });
  revalidatePath(`/applications/${a.publicId}`);
}
