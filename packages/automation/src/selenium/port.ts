import { By, until, type WebDriver, type WebElement } from "selenium-webdriver";
import type { BrowserPort, ElRef } from "../form-runner.ts";

const el = (r: ElRef) => r.__el as WebElement;
const ref = (e: WebElement): ElRef => ({ __el: e });
const unwrap = (a: unknown) => (a && typeof a === "object" && "__el" in a ? (a as ElRef).__el : a);

/** Selenium WebDriver implementation of BrowserPort (production, on Selenium Grid). */
export class SeleniumPort implements BrowserPort {
  private d: WebDriver;
  constructor(driver: WebDriver) {
    this.d = driver;
  }
  async goto(url: string) {
    await this.d.get(url);
  }
  async waitFor(css: string, timeoutMs: number) {
    const e = await this.d.wait(until.elementLocated(By.css(css)), timeoutMs);
    await this.d.wait(until.elementIsVisible(e), timeoutMs);
    return ref(e);
  }
  exec<T>(body: string, ...args: unknown[]) {
    return this.d.executeScript(body, ...args.map(unwrap)) as Promise<T>;
  }
  async findAll(root: ElRef, css: string) {
    return (await el(root).findElements(By.css(css))).map(ref);
  }
  async findAllInPage(css: string) {
    return (await this.d.findElements(By.css(css))).map(ref);
  }
  async type(r: ElRef, text: string) {
    await el(r).clear();
    await el(r).sendKeys(text);
  }
  async selectByLabel(r: ElRef, label: string) {
    for (const o of await el(r).findElements(By.css("option"))) if ((await o.getText()).trim() === label) return o.click();
    throw new Error(`option "${label}" not found`);
  }
  async click(r: ElRef) {
    await el(r).click();
  }
  isChecked(r: ElRef) {
    return el(r).isSelected();
  }
  async upload(r: ElRef, path: string) {
    await el(r).sendKeys(path); // remote.FileDetector set on the driver ships the file to the Grid node
  }
  async bodyText() {
    return this.d.findElement(By.css("body")).getText();
  }
  async screenshot() {
    return this.d.takeScreenshot().catch(() => undefined);
  }
  sleep(ms: number) {
    return new Promise<void>((res) => setTimeout(res, ms));
  }
}
