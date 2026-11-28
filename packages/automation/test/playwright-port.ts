import type { BrowserPort, ElRef } from "../src/form-runner.ts";

// Playwright types kept loose so this file has no compile-time dependency on playwright.
type Handle = {
  fill(t: string): Promise<void>;
  selectOption(v: { label: string }): Promise<unknown>;
  click(): Promise<void>;
  isChecked(): Promise<boolean>;
  setInputFiles(p: string): Promise<void>;
  $$(css: string): Promise<Handle[]>;
};
type Page = {
  goto(u: string): Promise<unknown>;
  waitForSelector(css: string, o: object): Promise<Handle>;
  evaluate<T>(fn: (a: unknown[]) => T, arg: unknown[]): Promise<T>;
  $$(css: string): Promise<Handle[]>;
  innerText(css: string): Promise<string>;
  screenshot(): Promise<Buffer>;
};

const h = (r: ElRef) => r.__el as Handle;
const ref = (x: Handle): ElRef => ({ __el: x });
const unwrap = (a: unknown) => (a && typeof a === "object" && "__el" in a ? (a as ElRef).__el : a);

/** Playwright implementation of BrowserPort, used to drive the real adapters in e2e tests. */
export class PlaywrightPort implements BrowserPort {
  private page: Page;
  constructor(page: Page) {
    this.page = page;
  }
  async goto(url: string) {
    await this.page.goto(url);
  }
  async waitFor(css: string, timeoutMs: number) {
    return ref(await this.page.waitForSelector(css, { state: "visible", timeout: timeoutMs }));
  }
  exec<T>(body: string, ...args: unknown[]) {
    // `new Function(body)` gives the script its own `arguments`, matching WebDriver executeScript.
    return this.page.evaluate(([b, ...a]) => new Function(b as string)(...a) as T, [body, ...args.map(unwrap)]);
  }
  async findAll(root: ElRef, css: string) {
    return (await h(root).$$(css)).map(ref);
  }
  async findAllInPage(css: string) {
    return (await this.page.$$(css)).map(ref);
  }
  type(r: ElRef, text: string) {
    return h(r).fill(text);
  }
  async selectByLabel(r: ElRef, label: string) {
    await h(r).selectOption({ label });
  }
  click(r: ElRef) {
    return h(r).click();
  }
  isChecked(r: ElRef) {
    return h(r).isChecked();
  }
  upload(r: ElRef, path: string) {
    return h(r).setInputFiles(path);
  }
  bodyText() {
    return this.page.innerText("body");
  }
  async screenshot() {
    return (await this.page.screenshot()).toString("base64");
  }
  sleep(ms: number) {
    return new Promise<void>((res) => setTimeout(res, ms));
  }
}
