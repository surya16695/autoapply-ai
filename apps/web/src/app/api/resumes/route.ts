import { createHash } from "node:crypto";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { prisma } from "@autoapply/db";
import { audit, enqueue, HttpError, route } from "@/lib/server";

const s3 = new S3Client({ region: process.env.S3_REGION, endpoint: process.env.S3_ENDPOINT || undefined, forcePathStyle: !!process.env.S3_ENDPOINT });
const ALLOWED = new Map([
  ["application/pdf", [0x25, 0x50, 0x44, 0x46]], // %PDF
  ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", [0x50, 0x4b, 0x03, 0x04]], // ZIP
]);
const MAX = 5 * 1024 * 1024;

export const GET = route(async ({ userId }) =>
  prisma.resume.findMany({ where: { userId }, select: { id: true, label: true, kind: true, status: true, atsScore: true, isDefault: true, createdAt: true }, orderBy: { createdAt: "desc" } }),
);

/** Upload: validate type by magic bytes + size, dedupe by sha256, store in S3 (SSE-KMS), enqueue parse. */
export const POST = route(
  async ({ userId, req }) => {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new HttpError(400, "file is required");
    if (file.size > MAX) throw new HttpError(413, "max 5 MB");
    const buf = Buffer.from(await file.arrayBuffer());
    const magic = ALLOWED.get(file.type);
    if (!magic || !magic.every((b, i) => buf[i] === b)) throw new HttpError(415, "PDF or DOCX only");

    const sha256 = createHash("sha256").update(buf).digest("hex");
    const existing = await prisma.resume.findUnique({ where: { userId_sha256_kind: { userId, sha256, kind: "ORIGINAL" } } });
    if (existing) return { id: existing.id, duplicate: true };

    const ext = file.type === "application/pdf" ? "pdf" : "docx";
    const s3Key = `resumes/${userId}/${sha256}.${ext}`;
    await s3.send(new PutObjectCommand({ Bucket: process.env.S3_BUCKET, Key: s3Key, Body: buf, ContentType: file.type, ServerSideEncryption: "aws:kms" }));
    const count = await prisma.resume.count({ where: { userId, kind: "ORIGINAL" } });
    const resume = await prisma.resume.create({
      data: { userId, label: String(form.get("label") || file.name).slice(0, 80), s3Key, mimeType: file.type, sizeBytes: file.size, sha256, isDefault: count === 0 },
    });
    await enqueue("resume.parse", { resumeId: resume.id }, `parse:${resume.id}`);
    await audit(userId, "resume.uploaded", "Resume", resume.id, { sizeBytes: file.size });
    return { id: resume.id };
  },
  { limit: 10 },
);
