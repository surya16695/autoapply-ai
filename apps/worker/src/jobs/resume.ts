import { mergeParsed, parseResumeText, renderAtsResume, resumeEmbeddingText, scoreAts, extractSkills, type ParsedResume } from "@autoapply/core";
import { prisma, setEmbedding } from "@autoapply/db";
import { createEmbedder } from "../embedder.ts";
import { llmImproveBullets, llmParseResume } from "../llm.ts";
import { enqueue, Q } from "../queues.ts";
import { extractText, getObject, putObject } from "../storage.ts";
import { audit } from "../audit.ts";

const embedder = createEmbedder();

/** resume.parse — extract text, heuristic + LLM parse, ATS score, embed, then optimise + match. */
export async function parseResume({ resumeId }: { resumeId: string }) {
  const resume = await prisma.resume.update({ where: { id: resumeId }, data: { status: "PARSING" } });
  try {
    const raw = await extractText(await getObject(resume.s3Key), resume.mimeType);
    const heuristic = parseResumeText(raw);
    let parsed: ParsedResume = heuristic;
    try {
      parsed = mergeParsed(heuristic, await llmParseResume(raw), raw);
    } catch (e) {
      console.warn(`[parse] LLM unavailable for ${resumeId}, using heuristic parse: ${(e as Error).message}`);
    }
    const ats = scoreAts(parsed, raw);
    await prisma.resume.update({
      where: { id: resumeId },
      data: { rawText: raw, parsed: parsed as object, atsScore: ats.score, atsReport: ats as object, status: "PARSED" },
    });
    const [vec] = await embedder.embed([resumeEmbeddingText(parsed)]);
    await setEmbedding("Resume", resumeId, embedder.model, vec);
    await audit({ userId: resume.userId, actor: "system:parse", action: "resume.parsed", targetType: "Resume", targetId: resumeId, metadata: { atsScore: ats.score } });

    await enqueue(Q.optimizeResume, { resumeId }, `optimize:${resumeId}`);
    await enqueue(Q.matchUser, { userId: resume.userId }, `match:${resume.userId}:${Date.now()}`);
  } catch (e) {
    await prisma.resume.update({ where: { id: resumeId }, data: { status: "FAILED" } });
    throw e;
  }
}

/**
 * resume.optimize — build the ATS version. Guardrail: after the LLM rewrite, re-extract
 * skills and numbers; any bullet that introduces a skill or number absent from the original
 * role is rejected and the original bullet is kept.
 */
export async function optimizeResume({ resumeId, targetText = "" }: { resumeId: string; targetText?: string }) {
  const original = await prisma.resume.findUniqueOrThrow({ where: { id: resumeId } });
  const parsed = original.parsed as unknown as ParsedResume;
  const keywords = (original.atsReport as { missingKeywords?: string[] } | null)?.missingKeywords ?? [];
  const improved = new Map<string, string[]>();
  try {
    const out = await llmImproveBullets(
      parsed.experience.map((e) => ({ key: `${e.title}|${e.company ?? ""}`, title: e.title, bullets: e.bullets })),
      keywords,
    );
    for (const role of out.roles) {
      const src = parsed.experience.find((e) => `${e.title}|${e.company ?? ""}` === role.key);
      if (!src) continue;
      const srcText = src.bullets.join(" ");
      const srcSkills = new Set(extractSkills(srcText));
      const srcNums = new Set(srcText.match(/\d+(\.\d+)?/g) ?? []);
      const safe = role.bullets.map((b, i) => {
        const fabricatedSkill = extractSkills(b).some((s) => !srcSkills.has(s));
        const fabricatedNum = (b.match(/\d+(\.\d+)?/g) ?? []).some((n) => !srcNums.has(n));
        return fabricatedSkill || fabricatedNum ? (src.bullets[i] ?? b) : b;
      });
      improved.set(role.key, safe);
    }
  } catch (e) {
    console.warn(`[optimize] LLM rewrite skipped: ${(e as Error).message}`);
  }
  const text = renderAtsResume(parsed, improved);
  const key = original.s3Key.replace(/\.[^.]+$/, "") + ".ats.txt";
  await putObject(key, text, "text/plain");
  const ats = scoreAts(parsed, text, targetText);
  await prisma.resume.upsert({
    where: { userId_sha256_kind: { userId: original.userId, sha256: original.sha256, kind: "ATS_OPTIMIZED" } },
    create: {
      userId: original.userId,
      kind: "ATS_OPTIMIZED",
      parentId: original.id,
      label: `${original.label} (ATS)`,
      s3Key: key,
      mimeType: "text/plain",
      sizeBytes: Buffer.byteLength(text),
      sha256: original.sha256,
      rawText: text,
      parsed: parsed as object,
      atsScore: ats.score,
      atsReport: ats as object,
      status: "PARSED",
    },
    update: { s3Key: key, rawText: text, atsScore: ats.score, atsReport: ats as object },
  });
}
