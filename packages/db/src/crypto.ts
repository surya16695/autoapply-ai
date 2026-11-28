import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * AES-256-GCM field encryption for connector tokens and PII columns.
 * Format: v1.<iv b64>.<tag b64>.<ciphertext b64>
 * Production: key comes from AWS KMS (GenerateDataKey), cached in memory, rotated yearly;
 * the version prefix lets old ciphertexts be re-encrypted lazily.
 */
function key(): Buffer {
  const k = Buffer.from(process.env.FIELD_ENCRYPTION_KEY ?? "", "base64");
  if (k.length !== 32) throw new Error("FIELD_ENCRYPTION_KEY must be 32 bytes base64");
  return k;
}

export function encryptField(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), ct.toString("base64")].join(".");
}

export function decryptField(payload: string): string {
  const [v, iv, tag, ct] = payload.split(".");
  if (v !== "v1") throw new Error(`unsupported ciphertext version ${v}`);
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(ct, "base64")), d.final()]).toString("utf8");
}
