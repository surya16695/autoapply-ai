import { Builder, type WebDriver } from "selenium-webdriver";
// Extensionless subpaths: resolved by tsx at runtime and by @types/selenium-webdriver at compile time.
import * as chrome from "selenium-webdriver/chrome";
import * as remote from "selenium-webdriver/remote";

/**
 * One isolated browser session per application. Sessions run on a Selenium Grid
 * (docker-compose locally, Grid 4 + KEDA autoscaling on Kubernetes). Parallelism is set by
 * BullMQ worker concurrency × worker replicas, bounded by Grid node slots.
 *
 * We identify honestly: no stealth plugins, no user-agent spoofing, no fingerprint evasion.
 */
export async function createDriver(): Promise<WebDriver> {
  // addArguments() is typed to return the base chromium Options, so don't chain it.
  const options = new chrome.Options();
  options.addArguments("--headless=new", "--no-sandbox", "--disable-dev-shm-usage", "--window-size=1366,900", "--lang=en-US");
  const driver = await new Builder()
    .forBrowser("chrome")
    .usingServer(process.env.SELENIUM_REMOTE_URL ?? "http://localhost:4444/wd/hub")
    .setChromeOptions(options)
    .build();
  // Make local resume files uploadable to remote Grid nodes.
  driver.setFileDetector(new remote.FileDetector());
  await driver.manage().setTimeouts({ pageLoad: 45_000, implicit: 0, script: 20_000 });
  return driver;
}

export async function withDriver<T>(fn: (d: WebDriver) => Promise<T>): Promise<T> {
  const d = await createDriver();
  try {
    return await fn(d);
  } finally {
    await d.quit().catch(() => undefined);
  }
}
