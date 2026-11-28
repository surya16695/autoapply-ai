import { DeleteObjectsCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { prisma } from "@autoapply/db";
import { env } from "../env.ts";
import { s3 } from "../storage.ts";

/**
 * gdpr.erasure — hard-delete a user 30 days after they requested account deletion
 * (GDPR Art. 17 / DPDP s.12). Deletes S3 objects (resumes, evidence screenshots), then the
 * user row (cascades to profile, resumes, applications, matches, consents, notifications).
 * Audit rows are retained with userId nulled (onDelete: SetNull) for security investigations.
 */
export async function eraseDueUsers() {
  const due = await prisma.user.findMany({ where: { deletedAt: { lte: new Date(Date.now() - 30 * 86_400_000) } }, select: { id: true } });
  for (const { id } of due) {
    for (const prefix of [`resumes/${id}/`, `evidence/${id}/`]) {
      let token: string | undefined;
      do {
        const page = await s3.send(new ListObjectsV2Command({ Bucket: env.s3Bucket, Prefix: prefix, ContinuationToken: token }));
        const keys = (page.Contents ?? []).map((o) => ({ Key: o.Key! }));
        if (keys.length) await s3.send(new DeleteObjectsCommand({ Bucket: env.s3Bucket, Delete: { Objects: keys } }));
        token = page.NextContinuationToken;
      } while (token);
    }
    await prisma.auditLog.create({ data: { actor: "system:gdpr", action: "user.erased", targetType: "User", targetId: id } });
    await prisma.user.delete({ where: { id } });
  }
  return { erased: due.length };
}
