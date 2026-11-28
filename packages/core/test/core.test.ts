import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canonicalUrl,
  decide,
  DEFAULT_POLICY,
  extractSkills,
  HashingEmbedder,
  jobEmbeddingText,
  jobFingerprint,
  parseResumeText,
  renderAtsResume,
  resumeEmbeddingText,
  scoreAts,
  scoreMatch,
  skillGapReport,
} from "../src/index.ts";
import { BAD_JOB, GOOD_JOB, PREFS, RESUME_TEXT } from "./fixtures.ts";

const NOW = new Date("2026-11-28T00:00:00Z");
const emb = new HashingEmbedder();

test("parses contact, sections, experience, education, certs", () => {
  const r = parseResumeText(RESUME_TEXT, NOW);
  assert.equal(r.name, "Priya Sharma");
  assert.equal(r.email, "priya.sharma@example.com");
  assert.ok(r.phone?.startsWith("+91"));
  assert.deepEqual(r.sectionsFound.sort(), ["certifications", "education", "experience", "skills", "summary"]);
  assert.equal(r.experience.length, 2);
  assert.equal(r.experience[0].title, "Senior Software Engineer");
  assert.equal(r.experience[0].company, "Acme Corp");
  assert.equal(r.experience[0].endYear, null);
  assert.equal(r.experience[1].bullets.length, 3);
  assert.equal(r.totalYearsExperience, 8);
  assert.equal(r.education[0].year, 2018);
  assert.match(r.education[0].institution, /IIT Delhi/);
  assert.equal(r.certifications.length, 1);
  for (const s of ["typescript", "react", "nextjs", "nodejs", "postgresql", "kubernetes", "aws"]) assert.ok(r.skills.includes(s), s);
});

test("skill extraction avoids false positives on ambiguous aliases", () => {
  assert.deepEqual(extractSkills("Ready to go to the office"), []);
  assert.ok(extractSkills("Built services in Golang").includes("go"));
  assert.ok(extractSkills("C# and .NET").includes("csharp"));
});

test("ATS score is high for a well-formed resume and lists missing keywords", () => {
  const r = parseResumeText(RESUME_TEXT, NOW);
  const report = scoreAts(r, RESUME_TEXT, "Python, Kafka, TypeScript, React");
  assert.ok(report.score >= 60, `score ${report.score}`);
  assert.deepEqual(report.missingKeywords.sort(), ["kafka", "python"]);
  assert.ok(report.suggestions.some((s) => s.includes("kafka")));
  const rendered = renderAtsResume(r);
  assert.match(rendered, /^PRIYA SHARMA/);
  assert.match(rendered, /EXPERIENCE\nSenior Software Engineer, Acme Corp \| 2021 – Present/);
});

test("good job scores above threshold, bad job is filtered", async () => {
  const r = parseResumeText(RESUME_TEXT, NOW);
  const [rv, gv, bv] = await emb.embed([resumeEmbeddingText(r), jobEmbeddingText(GOOD_JOB), jobEmbeddingText(BAD_JOB)]);
  const good = scoreMatch({ resume: r, resumeVector: rv, job: GOOD_JOB, jobVector: gv, prefs: PREFS, calibration: emb.calibration });
  const bad = scoreMatch({ resume: r, resumeVector: rv, job: BAD_JOB, jobVector: bv, prefs: PREFS, calibration: emb.calibration });
  assert.ok(good.eligible);
  assert.ok(good.score >= 80, `good score ${good.score} ${JSON.stringify(good.breakdown)}`);
  assert.equal(bad.eligible, false);
  assert.equal(bad.score, 0);
  assert.ok(bad.hardFilterFailures.some((f) => f.includes("onsite")));
  const gaps = skillGapReport([good]);
  assert.ok(Array.isArray(gaps));
});

test("policy: queue by default, submit only for sanctioned api connectors with opt-in, dedupe, caps", async () => {
  const r = parseResumeText(RESUME_TEXT, NOW);
  const [rv, gv] = await emb.embed([resumeEmbeddingText(r), jobEmbeddingText(GOOD_JOB)]);
  const m = scoreMatch({ resume: r, resumeVector: rv, job: GOOD_JOB, jobVector: gv, prefs: PREFS, calibration: emb.calibration });
  const empty = { fingerprints: new Set<string>(), submittedToday: 0, companyApplications: [] };

  assert.equal(decide(GOOD_JOB, m, "assisted", DEFAULT_POLICY, empty, NOW).action, "queue_for_review");
  assert.equal(decide(GOOD_JOB, m, "api_submit", DEFAULT_POLICY, empty, NOW).action, "queue_for_review");
  assert.equal(decide(GOOD_JOB, m, "api_submit", { ...DEFAULT_POLICY, autoSubmit: true }, empty, NOW).action, "submit");
  assert.equal(decide(GOOD_JOB, m, "browser_submit", { ...DEFAULT_POLICY, autoSubmit: true }, empty, NOW).action, "submit");
  assert.equal(decide(GOOD_JOB, m, "browser_submit", DEFAULT_POLICY, empty, NOW).action, "queue_for_review");
  assert.equal(decide(GOOD_JOB, m, "handoff", { ...DEFAULT_POLICY, autoSubmit: true }, empty, NOW).action, "queue_for_review");

  // Fingerprint normalises legal suffixes and seniority abbreviations.
  assert.equal(jobFingerprint(GOOD_JOB), jobFingerprint({ ...GOOD_JOB, company: "FOO INC" }));
  assert.equal(decide(GOOD_JOB, m, "assisted", DEFAULT_POLICY, { ...empty, fingerprints: new Set([jobFingerprint(GOOD_JOB)]) }, NOW).action, "skip");

  const capped = decide(GOOD_JOB, m, "api_submit", { ...DEFAULT_POLICY, autoSubmit: true }, { ...empty, submittedToday: 25 }, NOW);
  assert.equal(capped.action, "queue_for_review");

  const company = decide(GOOD_JOB, m, "assisted", DEFAULT_POLICY, {
    ...empty,
    companyApplications: [1, 2, 3].map((d) => ({ company: "Foo Inc", appliedAt: new Date(NOW.getTime() - d * 86_400_000) })),
  }, NOW);
  assert.equal(company.action, "skip");

  const low = decide(GOOD_JOB, { ...m, score: 50 }, "assisted", DEFAULT_POLICY, empty, NOW);
  assert.equal(low.action, "skip");
});

test("canonicalUrl strips tracking params", () => {
  assert.equal(canonicalUrl(GOOD_JOB.url), "https://boards.greenhouse.io/foo/jobs/123");
});

test("hashing embedder is deterministic and normalised", async () => {
  const [a, b] = await emb.embed(["react typescript", "react typescript"]);
  assert.deepEqual(a, b);
  assert.ok(Math.abs(Math.hypot(...a) - 1) < 1e-9);
});
