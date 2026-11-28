import { By, type WebDriver } from "selenium-webdriver";
import { BaseAtsAdapter } from "./base-adapter.ts";
import type { AtsKind } from "../resolver.ts";

/** Greenhouse hosted boards (boards./job-boards.greenhouse.io) and embedded job_app forms. */
export class GreenhouseAdapter extends BaseAtsAdapter {
  readonly ats = "greenhouse";
  protected formSelector = "form#application-form, form#application_form, form[action*='applications']";
  protected submitSelector = "button[type=submit], input[type=submit]#submit_app";
  protected confirmationPattern = /thank you for applying|application (has been )?(received|submitted)/i;
  protected async beforeForm(driver: WebDriver) {
    const apply = await driver.findElements(By.xpath("//button[normalize-space()='Apply'] | //a[normalize-space()='Apply for this job']"));
    if (apply[0] && (await apply[0].isDisplayed())) await apply[0].click();
  }
}

/** Lever: jobs.lever.co/{site}/{id}/apply */
export class LeverAdapter extends BaseAtsAdapter {
  readonly ats = "lever";
  protected formSelector = "form#application-form, form[action*='/apply']";
  protected submitSelector = "button#btn-submit, button[type=submit]";
  protected confirmationPattern = /application submitted|thanks for applying|we.?ve received your application/i;
}

/** Ashby: jobs.ashbyhq.com/{org}/{id}/application */
export class AshbyAdapter extends BaseAtsAdapter {
  readonly ats = "ashby";
  protected formSelector = "form, [class*='ashby-application-form']";
  protected submitSelector = "button[type=submit], button[class*='submit']";
  protected confirmationPattern = /thank you|application (was )?(submitted|received)/i;
}

/** SmartRecruiters hosted apply. */
export class SmartRecruitersAdapter extends BaseAtsAdapter {
  readonly ats = "smartrecruiters";
  protected formSelector = "form, oc-apply-form";
  protected submitSelector = "button[type=submit], button[data-test='footer-submit']";
  protected confirmationPattern = /thank you for (your application|applying)|application (sent|submitted)/i;
  protected async beforeForm(driver: WebDriver) {
    const btn = await driver.findElements(By.xpath("//a[contains(.,'I\\'m interested') or contains(.,'Apply')]"));
    if (btn[0]) await btn[0].click();
  }
}

/**
 * Workday & unknown career sites run in ASSISTED mode only: the adapter is used with
 * dryRun=true to pre-fill and screenshot; Workday requires the candidate's own tenant
 * account, so the base adapter's login-wall detection escalates to the user.
 */
export class GenericAdapter extends BaseAtsAdapter {
  readonly ats = "generic";
  protected formSelector = "form";
  protected submitSelector = "button[type=submit], input[type=submit]";
  protected confirmationPattern = /thank you|application (submitted|received)/i;
}

export function adapterFor(ats: AtsKind): BaseAtsAdapter {
  switch (ats) {
    case "greenhouse": return new GreenhouseAdapter();
    case "lever": return new LeverAdapter();
    case "ashby": return new AshbyAdapter();
    case "smartrecruiters": return new SmartRecruitersAdapter();
    default: return new GenericAdapter();
  }
}
