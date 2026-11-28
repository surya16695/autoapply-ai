import { test } from "node:test";
import assert from "node:assert/strict";
import { planForm, resolveField, resolveTarget, type CandidateProfile } from "../src/index.ts";

const P: CandidateProfile = {
  firstName: "Priya",
  lastName: "Sharma",
  email: "p@example.com",
  phone: "+91 98765 43210",
  location: "Bengaluru",
  linkedinUrl: "https://linkedin.com/in/p",
  yearsExperience: 8,
  workAuthorization: "Indian citizen",
  requiresSponsorship: false,
  noticePeriodDays: 30,
  screeningAnswers: { "why do you want to work here": "I love developer tools." },
  sensitiveConsent: false,
};

test("resolver maps ATS links to apply targets", () => {
  const gh = resolveTarget("https://boards.greenhouse.io/acme/jobs/123?gh_src=x");
  assert.equal(gh.type, "ats");
  if (gh.type === "ats") {
    assert.equal(gh.ats, "greenhouse");
    assert.equal(gh.board, "acme");
    assert.equal(gh.jobId, "123");
  }
  assert.equal(gh.mode, "browser_submit");
  const lv = resolveTarget("https://jobs.lever.co/beta/abc-123");
  assert.equal(lv.type === "ats" && lv.applyUrl, "https://jobs.lever.co/beta/abc-123/apply");
  const ash = resolveTarget("https://jobs.ashbyhq.com/gamma/uuid1");
  assert.equal(ash.type === "ats" && ash.applyUrl, "https://jobs.ashbyhq.com/gamma/uuid1/application");
  const ghj = resolveTarget("https://acme.com/careers/?gh_jid=555", { greenhouseBoard: "acme" });
  assert.equal(ghj.type === "ats" && ghj.applyUrl, "https://job-boards.greenhouse.io/acme/jobs/555");
  assert.equal(resolveTarget("https://acme.wd5.myworkdayjobs.com/en-US/careers/job/x").mode, "assisted");
  assert.equal(resolveTarget("https://careers.acme.com/jobs/1").mode, "assisted");
});

test("resolver: board links redirect to employer ATS when known, else handoff", () => {
  const h = resolveTarget("https://www.linkedin.com/jobs/view/999");
  assert.equal(h.type, "board");
  assert.equal(h.mode, "handoff");
  const r = resolveTarget("https://in.indeed.com/viewjob?jk=1", { externalApplyUrl: "https://jobs.lever.co/beta/abc" });
  assert.equal(r.type, "ats");
  assert.equal(r.mode, "browser_submit");
  assert.equal(resolveTarget("https://www.naukri.com/job-listings-x").mode, "handoff");
});

test("field mapper fills standard fields", () => {
  assert.deepEqual(resolveField({ label: "First Name*", type: "text", required: true }, P), { kind: "value", value: "Priya", source: "first name" });
  assert.equal((resolveField({ label: "Email", type: "email", required: true }, P) as { value: string }).value, "p@example.com");
  assert.deepEqual(resolveField({ label: "Resume/CV", type: "file", required: true }, P), { kind: "file", which: "resume" });
  const sponsor = resolveField(
    { label: "Will you now or in the future require sponsorship?", type: "select", required: true, options: ["Select...", "Yes", "No"] },
    P,
  );
  assert.equal((sponsor as { value: string }).value, "No");
});

test("field mapper declines EEO without consent and escalates unknown required questions", () => {
  const g = resolveField({ label: "Gender", type: "select", required: false, options: ["Male", "Female", "Decline to self-identify"] }, P);
  assert.equal((g as { value: string }).value, "Decline to self-identify");
  assert.equal(resolveField({ label: "Describe a hard bug you fixed", type: "textarea", required: true }, P).kind, "needsUser");
  const saved = resolveField({ label: "Why do you want to work here?", type: "textarea", required: true }, P);
  assert.equal((saved as { value: string }).value, "I love developer tools.");
  assert.equal(resolveField({ label: "I agree to the privacy policy", type: "checkbox", required: true }, P).kind, "needsUser");
});

test("planForm blocks submission when anything required is unresolved", () => {
  const ok = planForm(
    [
      { label: "First name", type: "text", required: true },
      { label: "Twitter", type: "text", required: false },
    ],
    P,
  );
  assert.equal(ok.canSubmit, true);
  const blocked = planForm([{ label: "Salary expectations", type: "text", required: true }], P);
  assert.equal(blocked.canSubmit, false);
  assert.match(blocked.blocking[0], /expected salary/);
});
