import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { env } from "./env.ts";

export const s3 = new S3Client({
  region: process.env.S3_REGION ?? "ap-south-1",
  endpoint: process.env.S3_ENDPOINT || undefined,
  forcePathStyle: !!process.env.S3_ENDPOINT,
});

export async function getObject(key: string): Promise<Buffer> {
  const out = await s3.send(new GetObjectCommand({ Bucket: env.s3Bucket, Key: key }));
  return Buffer.from(await out.Body!.transformToByteArray());
}

export async function putObject(key: string, body: Buffer | string, contentType: string) {
  await s3.send(new PutObjectCommand({ Bucket: env.s3Bucket, Key: key, Body: body, ContentType: contentType, ServerSideEncryption: "aws:kms" }));
}

/** Materialise an S3 object as a temp file (Selenium uploads need a local path). */
export async function toTempFile(key: string, filename: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "aa-"));
  const path = join(dir, filename.replace(/[^\w.-]/g, "_"));
  await writeFile(path, await getObject(key));
  return path;
}

/** PDF / DOCX / TXT → plain text. */
export async function extractText(buf: Buffer, mimeType: string): Promise<string> {
  if (mimeType === "application/pdf") {
    const pdf = (await import("pdf-parse")).default;
    return (await pdf(buf)).text;
  }
  if (mimeType.includes("wordprocessingml")) {
    const mammoth = await import("mammoth");
    return (await mammoth.extractRawText({ buffer: buf })).value;
  }
  return buf.toString("utf8");
}
