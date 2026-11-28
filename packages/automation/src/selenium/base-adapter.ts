import { By, until, type WebDriver, type WebElement } from "selenium-webdriver";
import { planForm, type CandidateProfile, type FormField, type FieldResolution } from "../field-mapper.ts";

export class NeedsUserError extends Error {
  reasons: string[];
  constructor(reasons: string[]) {
    super(`needs user: ${reasons.join("; ")}`);
    this.reasons = reasons;
  }
}

export interface ApplyFiles {
  resumePath: string;
  coverLetterPath?: string;
}

export interface ApplyOutcome {
  status: "submitted" | "needs_user" | "failed";
  reasons: string[];
  confirmationText?: string;
  screenshotPng?: string; // base64; stored to S3 for audit/debug
  filledFields: { label: string; source: string }[];
}

const CAPTCHA_SELECTORS = [
  "iframe[src*='recaptcha']",
  "iframe[src*='hcaptcha']",
  "iframe[src*='challenges.cloudflare.com']",
  ".g-recaptcha",
  ".h-captcha",
  ".cf-turnstile",
];

/**
 * Template-method base for per-ATS adapters. Subclasses describe where fields live and how
 * to submit; the base handles discovery, planning, CAPTCHA / login-wall detection, dry-run,
 * and evidence capture.
 */
export abstract class BaseAtsAdapter {
  abstract readonly ats: string;
  /** CSS for the form root. */
  protected abstract formSelector: string;
  protected abstract submitSelector: string;
  /** Text that appears on the confirmation page. */
  protected abstract confirmationPattern: RegExp;

  async apply(driver: WebDriver, url: string, profile: CandidateProfile, files: ApplyFiles, opts: { dryRun: boolean }): Promise<ApplyOutcome> {
    const filled: ApplyOutcome["filledFields"] = [];
    try {
      await driver.get(url);
      await this.beforeForm(driver);
      const form = await driver.wait(until.elementLocated(By.css(this.formSelector)), 20_000);
      await this.assertNoBlockers(driver);

      const fields = await this.discoverFields(driver, form);
      const { plan, blocking } = planForm(fields.map((f) => f.field), profile);
      if (blocking.length) throw new NeedsUserError(blocking);

      for (let i = 0; i < plan.length; i++) {
        const r = plan[i].resolution;
        if (r.kind === "skip") continue;
        await this.fill(driver, fields[i].element, fields[i].field, r, files);
        filled.push({ label: fields[i].field.label, source: r.kind === "value" ? r.source : r.kind });
      }

      await this.assertNoBlockers(driver);
      if (opts.dryRun) return { status: "needs_user", reasons: ["dry run: filled but not submitted"], filledFields: filled, screenshotPng: await driver.takeScreenshot() };

      await driver.findElement(By.css(this.submitSelector)).click();
      await driver.wait(async () => {
        const body = await driver.findElement(By.css("body")).getText();
        return this.confirmationPattern.test(body) || (await this.hasBlocker(driver)) !== undefined;
      }, 30_000);
      await this.assertNoBlockers(driver); // CAPTCHA can appear only after clicking submit
      const text = (await driver.findElement(By.css("body")).getText()).slice(0, 500);
      return { status: "submitted", reasons: [], confirmationText: text, filledFields: filled, screenshotPng: await driver.takeScreenshot() };
    } catch (e) {
      const shot = await driver.takeScreenshot().catch(() => undefined);
      if (e instanceof NeedsUserError) return { status: "needs_user", reasons: e.reasons, filledFields: filled, screenshotPng: shot };
      return { status: "failed", reasons: [(e as Error).message], filledFields: filled, screenshotPng: shot };
    }
  }

  /** Hook: e.g. click an "Apply" button that reveals the form. */
  protected async beforeForm(_driver: WebDriver): Promise<void> {}

  protected async hasBlocker(driver: WebDriver): Promise<string | undefined> {
    for (const sel of CAPTCHA_SELECTORS) {
      const els = await driver.findElements(By.css(sel));
      for (const el of els) if (await el.isDisplayed().catch(() => false)) return "captcha";
    }
    const pw = await driver.findElements(By.css("input[type='password']"));
    if (pw.length) return "login required";
    return undefined;
  }

  protected async assertNoBlockers(driver: WebDriver): Promise<void> {
    const b = await this.hasBlocker(driver);
    if (b) throw new NeedsUserError([b]); // never attempt to solve or bypass
  }

  /** Generic discovery via <label for>, aria-label, and wrapping labels. Adapters may override. */
  protected async discoverFields(driver: WebDriver, form: WebElement): Promise<{ field: FormField; element: WebElement }[]> {
    const raw: { label: string; name: string; type: string; required: boolean; options: string[]; idx: number }[] = await driver.executeScript(
      `const form = arguments[0];
       const els = [...form.querySelectorAll('input, textarea, select')].filter(e => e.type !== 'hidden' && e.type !== 'submit');
       const groups = new Set();
       return els.map((e, idx) => {
         if (e.type === 'radio') { if (groups.has(e.name)) return null; groups.add(e.name); }
         const lab = (e.id && form.querySelector('label[for="' + CSS.escape(e.id) + '"]')) || e.closest('label') || e.closest('fieldset')?.querySelector('legend') || e.closest('.field, .application-question, [class*=field]')?.querySelector('label');
         const label = (e.getAttribute('aria-label') || lab?.innerText || e.placeholder || e.name || '').trim();
         const opts = e.tagName === 'SELECT' ? [...e.options].map(o => o.text.trim()).filter(Boolean)
           : e.type === 'radio' ? [...form.querySelectorAll('input[type=radio][name="' + CSS.escape(e.name) + '"]')].map(r => (r.closest('label')?.innerText || r.value).trim()) : [];
         const required = e.required || e.getAttribute('aria-required') === 'true' || /\\*\\s*$/.test(label);
         const type = e.tagName === 'SELECT' ? 'select' : e.tagName === 'TEXTAREA' ? 'textarea' : (e.type || 'text');
         return { label, name: e.name || e.id || '', type, required, options: opts, idx };
       }).filter(Boolean);`,
      form,
    );
    const all = await form.findElements(By.css("input:not([type=hidden]):not([type=submit]), textarea, select"));
    return raw.map((r) => ({
      field: { label: r.label, name: r.name, type: r.type as FormField["type"], required: r.required, options: r.options.length ? r.options : undefined },
      element: all[r.idx],
    }));
  }

  protected async fill(driver: WebDriver, el: WebElement, field: FormField, r: FieldResolution, files: ApplyFiles): Promise<void> {
    if (r.kind === "file") {
      const path = r.which === "resume" ? files.resumePath : files.coverLetterPath;
      if (path) await el.sendKeys(path);
      return;
    }
    if (r.kind !== "value") return;
    switch (field.type) {
      case "select": {
        const opts = await el.findElements(By.css("option"));
        for (const o of opts) if ((await o.getText()).trim() === r.value) return o.click();
        return;
      }
      case "radio": {
        const radios = await driver.findElements(By.css(`input[type=radio][name="${field.name}"]`));
        for (const radio of radios) {
          const text: string = await driver.executeScript("return (arguments[0].closest('label')?.innerText || arguments[0].value).trim()", radio);
          if (text === r.value) return radio.click();
        }
        return;
      }
      case "checkbox":
        if (!(await el.isSelected())) await el.click();
        return;
      default:
        await el.clear();
        await el.sendKeys(r.value);
    }
  }
}
