import { GreenhouseConnector } from "./greenhouse.ts";
import { LeverConnector } from "./lever.ts";
import { glassdoor, indeed, linkedin, monster, naukri, wellfound, workday, ziprecruiter } from "./handoff.ts";
import type { JobConnector } from "./types.ts";

export * from "./types.ts";
export { GreenhouseConnector, LeverConnector };

export function createRegistry(fetchImpl: typeof fetch = fetch): Map<string, JobConnector> {
  const list: JobConnector[] = [
    new GreenhouseConnector(fetchImpl),
    new LeverConnector(fetchImpl),
    workday,
    linkedin,
    indeed,
    glassdoor,
    ziprecruiter,
    monster,
    naukri,
    wellfound,
  ];
  return new Map(list.map((c) => [c.kind, c]));
}

/**
 * Effective submission mode for a user+connector: an employer-authorised ATS key upgrades
 * Greenhouse/Lever from "assisted" to "api_submit".
 */
export function effectiveMode(connector: JobConnector, hasEmployerKey: boolean) {
  if (connector.submit && hasEmployerKey) return "api_submit" as const;
  return connector.capabilities.submission;
}
