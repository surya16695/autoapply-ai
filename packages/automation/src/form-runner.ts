import { planForm, type CandidateProfile, type FieldResolution, type FormField } from "./field-mapper.ts";
import { DETECT_BLOCKER_JS, DISCOVER_FIELDS_JS, FIELD_SELECTOR, type RawField } from "./discover.ts";

/**
 * Minimal browser abstraction. Production: Selenium WebDriver (selenium/port.ts) on the Grid.
 * Tests: Playwright (test/playwright-port.ts). Adapters only talk to this interface, so the
 * end-to-end tests exercise the real adapter code.
 */
export interface ElRef {
  readonly __el: unknown;
}

export interface BrowserPort {
  goto(url: string): Promise<void>;
  waitFor(css: string, timeoutMs: number): Promise<ElRef>;
  /** Run a script body (uses `arguments[n]`) in the page. */
  exec<T>(body: string, ...args: unknown[]): Promise<T>;
  /** Elements matching css inside `root`, in document order. */
  findAll(root: ElRef, css: string): Promise<ElRef[]>;
  findAllInPage(css: string): Promise<ElRef[]>;
  type(el: ElRef, text: string): Promise<void>;
  selectByLabel(el: ElRef, label: string): Promise<void>;
  click(el: ElRef): Promise<void>;
  isChecked(el: ElRef): Promise<boolean>;
  upload(el: ElRef, path: string): Promise<void>;
  bodyText(): Promise<string>;
  screenshot(): Promise<string | undefined>; // base64 png
  sleep(ms: number): Promise<void>;
}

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
  screenshotPng?: string;
  filledFields: { label: string; source: string }[];
}

export interface RunOptions {
  dryRun: boolean;
  formTimeoutMs?: number;
  confirmTimeoutMs?: number;
  /** Pause between field interactions so client-side validation settles. */
  paceMs?: () => number;
}

/** Template-method base for per-ATS adapters. Subclasses set selectors and optional hooks. */
export abstract class BaseAtsAdapter {
  abstract readonly ats: string;
  protected abstract formSelector: string;
  protected abstract submitSelector: string;
  protected abstract confirmationPattern: RegExp;

  async apply(b: BrowserPort, url: string, profile: CandidateProfile, files: ApplyFiles, opts: RunOptions): Promise<ApplyOutcome> {
    const filled: ApplyOutcome["filledFields"] = [];
    const pace = opts.paceMs ?? (() => 0);
    try {
      await b.goto(url);
      await this.assertNoBlockers(b); // login walls appear before any form
      await this.beforeForm(b);
      const form = await b.waitFor(this.formSelector, opts.formTimeoutMs ?? 20_000);
      await this.assertNoBlockers(b);

      const raw = await b.exec<RawField[]>(DISCOVER_FIELDS_JS, form);
      const elements = await b.findAll(form, FIELD_SELECTOR);
      const fields = raw.map((r) => ({
        field: { label: r.label, name: r.name, type: r.type as FormField["type"], required: r.required, options: r.options.length ? r.options : undefined },
        element: elements[r.idx],
      }));
      const { plan, blocking } = planForm(fields.map((f) => f.field), profile);
      if (blocking.length) throw new NeedsUserError(blocking);

      for (let i = 0; i < plan.length; i++) {
        const r = plan[i].resolution;
        if (r.kind === "skip") continue;
        await this.fill(b, form, fields[i].element, fields[i].field, r, files);
        filled.push({ label: fields[i].field.label, source: r.kind === "value" ? r.source : r.kind });
        await b.sleep(pace());
      }

      await this.assertNoBlockers(b);
      if (opts.dryRun) {
        return { status: "needs_user", reasons: ["dry run: filled but not submitted"], filledFields: filled, screenshotPng: await b.screenshot() };
      }

      const [submit] = await b.findAll(form, this.submitSelector);
      if (!submit) throw new Error(`submit button not found (${this.submitSelector})`);
      await b.click(submit);

      const deadline = Date.now() + (opts.confirmTimeoutMs ?? 30_000);
      for (;;) {
        const blocker = await b.exec<string | null>(DETECT_BLOCKER_JS).catch(() => null);
        if (blocker) throw new NeedsUserError([blocker]); // CAPTCHA can appear only after submit
        const text = await b.bodyText().catch(() => "");
        if (this.confirmationPattern.test(text)) {
          return { status: "submitted", reasons: [], confirmationText: text.slice(0, 500), filledFields: filled, screenshotPng: await b.screenshot() };
        }
        if (Date.now() > deadline) throw new Error("no confirmation after submit (validation error or changed page)");
        await b.sleep(250);
      }
    } catch (e) {
      const shot = await b.screenshot().catch(() => undefined);
      if (e instanceof NeedsUserError) return { status: "needs_user", reasons: e.reasons, filledFields: filled, screenshotPng: shot };
      return { status: "failed", reasons: [(e as Error).message], filledFields: filled, screenshotPng: shot };
    }
  }

  /** Hook: e.g. click an "Apply" button that reveals the form. */
  protected async beforeForm(_b: BrowserPort): Promise<void> {}

  protected async assertNoBlockers(b: BrowserPort): Promise<void> {
    const blocker = await b.exec<string | null>(DETECT_BLOCKER_JS);
    if (blocker) throw new NeedsUserError([blocker]); // never attempt to solve or bypass
  }

  protected async fill(b: BrowserPort, form: ElRef, el: ElRef, field: FormField, r: FieldResolution, files: ApplyFiles): Promise<void> {
    if (r.kind === "file") {
      const path = r.which === "resume" ? files.resumePath : files.coverLetterPath;
      if (path) await b.upload(el, path);
      return;
    }
    if (r.kind !== "value") return;
    switch (field.type) {
      case "select":
        return b.selectByLabel(el, r.value);
      case "radio": {
        const radios = await b.findAll(form, `input[type=radio][name="${(field.name ?? "").replace(/"/g, '\\"')}"]`);
        for (const radio of radios) {
          const text = await b.exec<string>("return (arguments[0].closest('label')?.innerText || arguments[0].value).trim()", radio);
          if (text === r.value) return b.click(radio);
        }
        throw new Error(`radio option "${r.value}" not found for "${field.label}"`);
      }
      case "checkbox":
        if (!(await b.isChecked(el))) await b.click(el);
        return;
      default:
        await b.type(el, r.value);
    }
  }
}

/** Click the first visible element whose text matches (used by "Apply" reveal hooks). */
export async function clickByText(b: BrowserPort, css: string, text: RegExp): Promise<boolean> {
  for (const el of await b.findAllInPage(css)) {
    const t = await b.exec<string>("const e=arguments[0]; const r=e.getBoundingClientRect(); return r.width>0&&r.height>0 ? e.innerText : ''", el);
    if (text.test(t)) {
      await b.click(el);
      return true;
    }
  }
  return false;
}
