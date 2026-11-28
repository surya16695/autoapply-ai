import { test } from "node:test";
import assert from "node:assert/strict";
import { createRegistry, effectiveMode, GreenhouseConnector, LeverConnector } from "../src/index.ts";

function mockFetch(routes: Record<string, unknown>, calls: { url: string; init?: RequestInit }[] = []): typeof fetch {
  return (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    const key = Object.keys(routes).find((k) => String(url).startsWith(k));
    if (!key) return new Response("not found", { status: 404 });
    return new Response(JSON.stringify(routes[key]), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
}

test("greenhouse lists and normalises public board jobs", async () => {
  const gh = new GreenhouseConnector(
    mockFetch({
      "https://boards-api.greenhouse.io/v1/boards/acme/jobs": {
        jobs: [
          {
            id: 42,
            title: "Senior Backend Engineer",
            absolute_url: "https://boards.greenhouse.io/acme/jobs/42",
            updated_at: "2026-11-20T00:00:00Z",
            location: { name: "Remote (India)" },
            content: "&lt;p&gt;Build APIs with &lt;b&gt;TypeScript&lt;/b&gt; and PostgreSQL on AWS.&lt;/p&gt;",
            company_name: "Acme",
          },
        ],
      },
    }),
  );
  const jobs = await gh.listJobs({ board: "acme" });
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].workMode, "remote");
  assert.equal(jobs[0].company, "Acme");
  assert.deepEqual(jobs[0].requiredSkills, ["aws", "postgresql", "typescript"]);
  assert.ok(!jobs[0].description.includes("<"));
});

test("greenhouse submit refuses without employer key and uses Basic auth with one", async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const gh = new GreenhouseConnector(mockFetch({ "https://boards-api.greenhouse.io/v1/boards/acme/jobs/42": { id: 9 } }, calls));
  const job = { id: "x", source: "greenhouse", externalId: "acme:42", url: "", title: "t", company: "Acme", description: "" };
  const payload = { firstName: "A", lastName: "B", email: "a@b.co", resume: { filename: "r.pdf", contentType: "application/pdf", base64: "AA==" }, answers: {} };
  assert.equal((await gh.submit(job, payload, {})).ok, false);
  const res = await gh.submit(job, payload, { apiKey: "secret" });
  assert.equal(res.ok, true);
  assert.equal(res.externalRef, "9");
  assert.match(String((calls[0].init?.headers as Record<string, string>).Authorization), /^Basic /);
});

test("lever maps workplaceType and salary", async () => {
  const lv = new LeverConnector(
    mockFetch({
      "https://api.lever.co/v0/postings/beta": [
        {
          id: "p1",
          text: "Full Stack Developer",
          hostedUrl: "https://jobs.lever.co/beta/p1",
          applyUrl: "https://jobs.lever.co/beta/p1/apply",
          createdAt: 1764000000000,
          workplaceType: "on-site",
          categories: { location: "Bengaluru" },
          descriptionPlain: "React and Node.js",
          salaryRange: { min: 2000000, max: 3000000, currency: "INR" },
        },
      ],
    }),
  );
  const [job] = await lv.listJobs({ board: "beta" });
  assert.equal(job.workMode, "onsite");
  assert.equal(job.salaryMax, 3000000);
  assert.equal(lv.applyUrl(job), "https://jobs.lever.co/beta/p1/apply");
});

test("registry: restricted boards are handoff-only; employer key upgrades ATS to api_submit", () => {
  const reg = createRegistry(mockFetch({}));
  for (const k of ["linkedin", "indeed", "glassdoor", "naukri", "wellfound", "ziprecruiter", "monster"]) {
    assert.equal(reg.get(k)!.capabilities.submission, "handoff", k);
    assert.equal(reg.get(k)!.submit, undefined, k);
  }
  assert.equal(effectiveMode(reg.get("greenhouse")!, false), "browser_submit");
  assert.equal(effectiveMode(reg.get("greenhouse")!, true), "api_submit");
  assert.equal(effectiveMode(reg.get("workday")!, true), "assisted");
});
