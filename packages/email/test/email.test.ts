import { test } from "node:test";
import assert from "node:assert/strict";
import { applicationNeedsYou, applicationSubmitted, parseFrom, summary } from "../src/index.ts";

const data = {
  applicationId: "AA-7K2M9Q",
  jobTitle: "Senior Engineer <script>",
  company: "Acme",
  location: "Remote",
  appliedAt: new Date("2026-11-28T10:00:00Z"),
  applicationUrl: "https://boards.greenhouse.io/acme/jobs/1",
  platform: "Greenhouse",
  matchScore: 87,
  resumeLabel: "ATS v2",
};

test("submitted email has every required field and escapes HTML", () => {
  const r = applicationSubmitted(data);
  for (const s of ["Job Title:", "Company Name: Acme", "Location: Remote", "Application Date:", "Application Link: https://", "Application ID: AA-7K2M9Q"]) {
    assert.ok(r.text.includes(s), s);
  }
  assert.ok(!r.html.includes("<script>"));
  assert.ok(r.html.includes("&lt;script&gt;"));
  assert.match(r.subject, /^Application submitted:/);
});

test("needs-you and summary emails render", () => {
  assert.match(applicationNeedsYou({ ...data, reasons: ["captcha"] }).text, /captcha/);
  const s = summary({ period: "weekly", rangeLabel: "22–28 Nov", submitted: 12, needsYou: 3, interviews: 1, rejected: 2, topMatches: [], skillGaps: ["kafka"] });
  assert.equal(s.subject, "This week: 12 applications submitted, 1 interview");
});

test("parseFrom handles display names", () => {
  assert.deepEqual(parseFrom('"AutoApply AI" <n@autoapply.ai>'), { name: "AutoApply AI", email: "n@autoapply.ai" });
  assert.deepEqual(parseFrom("n@autoapply.ai"), { email: "n@autoapply.ai" });
});
