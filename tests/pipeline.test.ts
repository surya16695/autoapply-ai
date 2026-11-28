/**
 * Cross-package pipeline test (no network, no DB): the same steps the workers run, wired
 * together on realistic data.
 *   resume text → parse → ATS score/optimise → Greenhouse+Lever listings (mocked fetch)
 *   → embed → match → policy decide → resolve apply target → plan the form → email.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  decide, DEFAULT_POLICY, HashingEmbedder, jobEmbeddingText, jobFingerprint, parseResumeText,
  renderAtsResume, resumeEmbeddingText, scoreAts, scoreMatch, skillGapReport, type JobPosting, type SearchPreferences,
} from "../packages/core/src/index.ts";
import { createRegistry } from "../packages/connectors/src/index.ts";
import { planForm, resolveTarget } from "../packages/automation/src/index.ts";
import { applicationSubmitted, summary } from "../packages/email/src/index.ts";
import { RESUME_TEXT } from "../packages/core/test/fixtures.ts";

const NOW = new Date("2026-11-28T09:00:00Z");

const GH = {
  jobs: [
    { id: 101, title: "Senior Full Stack Engineer", absolute_url: "https://job-boards.greenhouse.io/acme/jobs/101", updated_at: "2026-11-25T00:00:00Z", location: { name: "Remote - India" }, company_name: "Acme",
      content: "&lt;p&gt;Senior engineer to build our platform with TypeScript, React, Next.js, Node.js and PostgreSQL on AWS. Docker and Kubernetes. GraphQL a plus. 5+ years.&lt;/p&gt;" },
    { id: 102, title: "Senior Backend Engineer (Payments)", absolute_url: "https://job-boards.greenhouse.io/acme/jobs/102", updated_at: "2026-11-24T00:00:00Z", location: { name: "Bengaluru (Hybrid)" }, company_name: "Acme",
      content: "&lt;p&gt;Hybrid role. Node.js, TypeScript, PostgreSQL, Redis, Kafka, AWS. 6+ years building distributed systems.&lt;/p&gt;" },
    { id: 103, title: "Staff Machine Learning Engineer", absolute_url: "https://job-boards.greenhouse.io/acme/jobs/103", updated_at: "2026-11-20T00:00:00Z", location: { name: "Remote" }, company_name: "Acme",
      content: "&lt;p&gt;Remote. Python, PyTorch, Spark, Airflow, deep learning, NLP. 8+ years.&lt;/p&gt;" },
    { id: 104, title: "Senior Frontend Engineer", absolute_url: "https://job-boards.greenhouse.io/acme/jobs/104", updated_at: "2026-11-20T00:00:00Z", location: { name: "Berlin" }, company_name: "Acme",
      content: "&lt;p&gt;Onsite in Berlin. React, TypeScript, Next.js, Tailwind.&lt;/p&gt;" },
  ],
};
const LEVER = [
  { id: "l-1", text: "Full Stack Developer", hostedUrl: "https://jobs.lever.co/beta/l-1", applyUrl: "https://jobs.lever.co/beta/l-1/apply", createdAt: Date.parse("2026-11-26"),
    workplaceType: "remote", categories: { location: "Remote, India" }, descriptionPlain: "Build features in React, Next.js, Node.js, TypeScript and PostgreSQL. Docker, AWS, GraphQL. Senior level, 5+ years.",
    salaryRange: { min: 3_200_000, max: 4_500_000, currency: "INR" } },
];

const fetchMock = (async (url: string | URL) => {
  const u = String(url);
  const body = u.includes("greenhouse") ? GH : u.includes("lever") ? LEVER : null;
  return new Response(JSON.stringify(body), { status: body ? 200 : 404 });
}) as typeof fetch;

const PREFS: SearchPreferences = {
  keywords: ["typescript"],
  titles: ["Senior Full Stack Engineer", "Senior Software Engineer"],
  locations: ["Bengaluru", "India"],
  workModes: ["remote", "hybrid"],
  salaryMin: 3_000_000,
  experienceLevels: ["mid", "senior"],
  excludedCompanies: [],
};

test("end-to-end pipeline produces sensible, deduplicated, policy-compliant decisions", async () => {
  // 1. Resume
  const resume = parseResumeText(RESUME_TEXT, NOW);
  const ats = scoreAts(resume, RESUME_TEXT, GH.jobs.map((j) => j.content).join(" "));
  const atsText = renderAtsResume(resume);
  assert.ok(ats.score >= 60, `ATS ${ats.score}`);
  assert.ok(ats.missingKeywords.includes("kafka"), "kafka flagged as missing keyword");
  assert.match(atsText, /^PRIYA SHARMA\n/);

  // 2. Ingest
  const reg = createRegistry(fetchMock);
  const jobs: JobPosting[] = [...(await reg.get("greenhouse")!.listJobs({ board: "acme" })), ...(await reg.get("lever")!.listJobs({ board: "beta" }))];
  assert.equal(jobs.length, 5);

  // 3. Embed + match
  const emb = new HashingEmbedder(1536);
  const [rv, ...jv] = await emb.embed([resumeEmbeddingText(resume), ...jobs.map(jobEmbeddingText)]);
  const matches = jobs.map((job, i) => ({ job, m: scoreMatch({ resume, resumeVector: rv, job, jobVector: jv[i], prefs: PREFS, calibration: emb.calibration }) }));
  const byTitle = Object.fromEntries(matches.map(({ job, m }) => [job.title, m]));

  assert.ok(byTitle["Senior Full Stack Engineer"].score >= 80, `FS ${byTitle["Senior Full Stack Engineer"].score}`);
  assert.ok(byTitle["Full Stack Developer"].score >= 80, `Lever FS ${byTitle["Full Stack Developer"].score}`);
  assert.equal(byTitle["Senior Frontend Engineer"].eligible, false, "Berlin onsite filtered by work mode/location");
  assert.ok(byTitle["Staff Machine Learning Engineer"].score < 80, "off-profile ML role stays below threshold");
  assert.ok(byTitle["Senior Backend Engineer (Payments)"].missingSkills.includes("kafka"));
  // Ranking sanity: on-profile roles outrank off-profile ones.
  assert.ok(byTitle["Senior Full Stack Engineer"].score > byTitle["Staff Machine Learning Engineer"].score);

  // 4. Policy decisions with auto-submit consent on
  const policy = { ...DEFAULT_POLICY, autoSubmit: true };
  const history = { fingerprints: new Set<string>(), submittedToday: 0, companyApplications: [] as { company: string; appliedAt: Date }[] };
  const decisions = matches.map(({ job, m }) => {
    const target = resolveTarget(job.url);
    const d = decide(job, m, target.mode, policy, history, NOW);
    if (d.action !== "skip") {
      history.fingerprints.add(jobFingerprint(job));
      history.companyApplications.push({ company: job.company, appliedAt: NOW });
      if (d.action === "submit") history.submittedToday++;
    }
    return { job, m, target, d };
  });
  const submitted = decisions.filter((x) => x.d.action === "submit");
  assert.ok(submitted.length >= 2, `submitted ${submitted.length}`);
  for (const s of submitted) {
    assert.equal(s.target.type, "ats");
    assert.equal(s.target.mode, "browser_submit");
  }
  assert.ok(submitted.some((s) => s.target.type === "ats" && s.target.applyUrl.endsWith("/l-1/apply")), "Lever job redirected to /apply");

  // 5. Same job cross-posted on LinkedIn with external apply URL → resolves to the same ATS + dedupes.
  const crossPost = { ...jobs[0], id: "li-1", source: "linkedin", url: "https://www.linkedin.com/jobs/view/42" };
  const t = resolveTarget(crossPost.url, { externalApplyUrl: jobs[0].url });
  assert.equal(t.mode, "browser_submit");
  const again = decide(crossPost, byTitle["Senior Full Stack Engineer"], t.mode, policy, history, NOW);
  assert.equal(again.action, "skip");
  assert.match(again.reasons[0], /duplicate/);

  // 6. Daily cap stops unattended submission.
  const capped = decide(jobs[1], { ...byTitle["Senior Backend Engineer (Payments)"], score: 95, eligible: true, hardFilterFailures: [] }, "browser_submit", { ...policy, dailyCap: history.submittedToday }, { ...history, fingerprints: new Set() }, NOW);
  assert.equal(capped.action, "queue_for_review");

  // 7. A form plan for the submitted job uses the parsed resume.
  const plan = planForm(
    [
      { label: "First name", type: "text", required: true },
      { label: "Email", type: "email", required: true },
      { label: "Resume", type: "file", required: true },
      { label: "Current company", type: "text", required: false },
    ],
    { firstName: "Priya", lastName: "Sharma", email: resume.email!, currentCompany: resume.experience[0].company, screeningAnswers: {}, sensitiveConsent: false },
  );
  assert.equal(plan.canSubmit, true);
  assert.equal((plan.plan[3].resolution as { value: string }).value, "Acme Corp");

  // 8. Emails
  const s0 = submitted[0];
  const mail = applicationSubmitted({ applicationId: "AA-TEST01", jobTitle: s0.job.title, company: s0.job.company, location: s0.job.location, appliedAt: NOW, applicationUrl: s0.job.url, platform: s0.job.source, matchScore: s0.m.score, resumeLabel: "CV (ATS)" });
  assert.match(mail.text, /Application ID: AA-TEST01/);
  const gaps = skillGapReport(matches.map((x) => x.m));
  const digest = summary({ period: "daily", rangeLabel: "28 Nov", submitted: submitted.length, needsYou: 0, interviews: 0, rejected: 0, topMatches: [], skillGaps: gaps.map((g) => g.skill) });
  assert.match(digest.subject, new RegExp(`Today: ${submitted.length} applications submitted`));

  // Print a small report for humans reading the test output.
  console.log("\n  job                                   score  decision");
  for (const { job, m, d } of decisions) console.log(`  ${job.title.padEnd(38)} ${String(m.score).padStart(5)}  ${d.action}${d.action === "skip" ? ` (${d.reasons[0]})` : ""}`);
  console.log(`  ATS ${ats.score}/100 · skill gaps: ${gaps.map((g) => g.skill).join(", ")}`);
});
