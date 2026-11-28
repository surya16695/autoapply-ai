import "server-only";
import { headers } from "next/headers";
import { cache } from "react";
import { prisma } from "@autoapply/db";

export interface TenantBranding {
  productName: string;
  primary?: string;
  logoUrl?: string;
  supportEmail?: string;
}

/**
 * White-label tenant resolution by host:
 *   custom domain (jobs.agency.com)  → Tenant.customDomain
 *   <slug>.autoapply.ai              → Tenant.slug
 *   anything else                    → "autoapply" consumer tenant
 */
export const currentTenant = cache(async () => {
  const host = ((await headers()).get("host") ?? "").split(":")[0].toLowerCase();
  const root = process.env.ROOT_DOMAIN ?? "autoapply.ai";
  const slug = host.endsWith(`.${root}`) ? host.slice(0, -root.length - 1) : undefined;
  const tenant =
    (await prisma.tenant.findUnique({ where: { customDomain: host } })) ??
    (slug && slug !== "app" && slug !== "www" ? await prisma.tenant.findUnique({ where: { slug } }) : null) ??
    (await prisma.tenant.upsert({ where: { slug: "autoapply" }, create: { slug: "autoapply", name: "AutoApply AI" }, update: {} }));
  const branding = { productName: tenant.name, ...(tenant.branding as Partial<TenantBranding>) } as TenantBranding;
  return { ...tenant, brandingResolved: branding };
});
