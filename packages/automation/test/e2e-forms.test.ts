/**
 * Real-browser end-to-end tests: the production adapters (GreenhouseAdapter, LeverAdapter,
 * GenericAdapter) drive headless Chrome via a Playwright BrowserPort against local mock
 * ATS pages. Skips automatically when Playwright or Chrome is unavailable.
 *
 *   CHROME_PATH=/usr/bin/google-chrome PLAYWRIGHT_PATH=<dir of playwright> node --test test/e2e-forms.test.ts
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { GenericAdapter, GreenhouseAdapter, LeverAdapter, type CandidateProfile } from "../src/index.ts";
import { PlaywrightPort } from "./playwright-port.ts";
import { CONFIRMATIONS, FORMS } from "./fixtures/forms.ts";

const require = createRequire(import.meta.url);
function loadPlaywright(): { chromium: { launch(o: object): Promise<any> } } | undefined {
  for (const p of [process.env.PLAYWRIGHT_PATH, "playwright", "/opt/node22/lib/node_modules/playwright"].filter(Boolean) as string[]) {
    try {
      return require(p);
    } catch {}
  }
  return undefined;
}
const pw = loadPlaywright();
const chromePath = process.env.CHROME_PATH ?? ["/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
// Without a system Chrome, fall back to Playwright's bundled Chromium (must be installed).
const skip = !pw ? "playwright not available" : false;

const PROFILE: CandidateProfile = {
  firstName: "Priya",
  lastName: "Sharma",
  email: "priya@example.com",
  phone: "+91 98765 43210",
  location: "Bengaluru",
  currentCompany: "Acme Corp",
  linkedinUrl: "https://linkedin.com/in/priya",
  yearsExperience: 8,
  workAuthorization: "Indian citizen",
  requiresSponsorship: false,
  screeningAnswers: { "why do you want to work here": "I want to build developer tools at scale." },
  sensitiveConsent: false,
};

describe("adapters in a real browser", { skip }, () => {
  let server: Server;
  let base = "";
  let browser: any;
  const submissions: { ats: string; body: string }[] = [];
  const dir = mkdtempSync(join(tmpdir(), "aa-e2e-"));
  const resumePath = join(dir, "Priya_Sharma_Resume.pdf");
  writeFileSync(resumePath, "%PDF-1.4\n% test resume\n");

  before(async () => {
    server = createServer((req, res) => {
      if (req.method === "POST" && req.url?.startsWith("/submit/")) {
        const ats = req.url.split("/")[2];
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", () => {
          submissions.push({ ats, body });
          res.writeHead(200, { "content-type": "text/html" }).end(CONFIRMATIONS[ats]);
        });
        return;
      }
      const html = FORMS[req.url ?? ""];
      res.writeHead(html ? 200 : 404, { "content-type": "text/html" }).end(html ?? "not found");
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    browser = await pw!.chromium.launch({ ...(chromePath ? { executablePath: chromePath } : {}), args: ["--no-sandbox"] });
  });

  after(async () => {
    await browser?.close();
    server?.close();
  });

  async function run(adapter: GreenhouseAdapter | LeverAdapter | GenericAdapter, path: string, opts: { dryRun?: boolean; profile?: CandidateProfile } = {}) {
    const page = await browser.newPage();
    try {
      return await adapter.apply(new PlaywrightPort(page), base + path, opts.profile ?? PROFILE, { resumePath }, {
        dryRun: opts.dryRun ?? false,
        formTimeoutMs: 5000,
        confirmTimeoutMs: 5000,
      });
    } finally {
      await page.close();
    }
  }

  test("Greenhouse: reveals form, fills every answerable field, uploads resume, submits", async () => {
    const before = submissions.length;
    const out = await run(new GreenhouseAdapter(), "/greenhouse");
    assert.equal(out.status, "submitted", out.reasons.join("; "));
    assert.match(out.confirmationText ?? "", /thank you for applying/i);
    assert.ok(out.screenshotPng && out.screenshotPng.length > 1000, "evidence screenshot captured");
    const body = submissions.slice(before)[0]?.body ?? "";
    for (const v of ["Priya", "Sharma", "priya@example.com", "+91 98765 43210", "https://linkedin.com/in/priya", "I want to build developer tools at scale.", "Decline to self-identify", 'name="sponsor"\r\n\r\nNo', 'name="auth"\r\n\r\nyes']) {
      assert.ok(body.includes(v), `submitted body should include ${JSON.stringify(v)}`);
    }
    assert.ok(body.includes('filename="Priya_Sharma_Resume.pdf"'), "resume uploaded");
    assert.ok(!/name="twitter"\r\n\r\n\S/.test(body), "optional unknown field left blank");
  });

  test("Lever: full-name, current company and LinkedIn URL fields map correctly", async () => {
    const before = submissions.length;
    const out = await run(new LeverAdapter(), "/lever");
    assert.equal(out.status, "submitted", out.reasons.join("; "));
    const body = submissions.slice(before)[0]?.body ?? "";
    for (const v of ["Priya Sharma", "priya@example.com", "Acme Corp", "https://linkedin.com/in/priya"]) assert.ok(body.includes(v), v);
  });

  test("visible CAPTCHA → needs_user, nothing submitted", async () => {
    const before = submissions.length;
    const out = await run(new GreenhouseAdapter(), "/greenhouse-captcha");
    assert.equal(out.status, "needs_user");
    assert.deepEqual(out.reasons, ["captcha"]);
    assert.equal(submissions.length, before);
  });

  test("hidden CAPTCHA container does not block", async () => {
    const out = await run(new GreenhouseAdapter(), "/greenhouse-hidden-captcha");
    assert.equal(out.status, "submitted", out.reasons.join("; "));
  });

  test("unknown required question → needs_user before any field is filled", async () => {
    const before = submissions.length;
    const out = await run(new GreenhouseAdapter(), "/greenhouse-unknown-question");
    assert.equal(out.status, "needs_user");
    assert.match(out.reasons[0], /hardest bug/);
    assert.equal(out.filledFields.length, 0);
    assert.equal(submissions.length, before);
  });

  test("required employer consent checkbox is escalated, never auto-ticked", async () => {
    const out = await run(new GreenhouseAdapter(), "/greenhouse-consent");
    assert.equal(out.status, "needs_user");
    assert.match(out.reasons.join(), /consent/);
  });

  test("Workday-style login wall → needs_user (login required)", async () => {
    const out = await run(new GenericAdapter(), "/workday-login");
    assert.equal(out.status, "needs_user");
    assert.deepEqual(out.reasons, ["login required"]);
  });

  test("dry run fills but never submits", async () => {
    const before = submissions.length;
    const out = await run(new GreenhouseAdapter(), "/greenhouse", { dryRun: true });
    assert.equal(out.status, "needs_user");
    assert.ok(out.filledFields.length >= 9, `filled ${out.filledFields.length}`);
    assert.equal(submissions.length, before);
  });

  test("missing phone is fine when optional; missing sponsorship answer escalates", async () => {
    const out = await run(new GreenhouseAdapter(), "/greenhouse", { profile: { ...PROFILE, phone: undefined, requiresSponsorship: undefined } });
    assert.equal(out.status, "needs_user");
    assert.match(out.reasons.join(), /sponsorship/);
  });
});
