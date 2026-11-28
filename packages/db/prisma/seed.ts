import { prisma } from "../src/index.ts";

/**
 * Seeds the consumer tenant and a starter set of employer boards to ingest. Board tokens
 * are public (they appear in each company's careers URL); verify each still resolves
 * before relying on it — companies change ATS vendors.
 */
const BOARDS: { company: string; greenhouse?: string; lever?: string }[] = [
  { company: "Stripe", greenhouse: "stripe" },
  { company: "Airbnb", greenhouse: "airbnb" },
  { company: "Figma", greenhouse: "figma" },
  { company: "Databricks", greenhouse: "databricks" },
  { company: "Postman", greenhouse: "postman" },
  { company: "Razorpay", lever: "razorpay" },
  { company: "Plaid", lever: "plaid" },
];

async function main() {
  await prisma.tenant.upsert({ where: { slug: "autoapply" }, create: { slug: "autoapply", name: "AutoApply AI" }, update: {} });
  await prisma.tenant.upsert({
    where: { slug: "demo-agency" },
    create: { slug: "demo-agency", name: "Demo Talent Partners", kind: "agency", branding: { productName: "TalentBoost", primary: "#0f766e" } },
    update: {},
  });
  for (const b of BOARDS) {
    const atsBoards = Object.fromEntries(Object.entries({ greenhouse: b.greenhouse, lever: b.lever }).filter(([, v]) => v));
    await prisma.company.upsert({ where: { normalized: b.company.toLowerCase() }, create: { name: b.company, normalized: b.company.toLowerCase(), atsBoards }, update: { atsBoards } });
  }
  console.log(`seeded ${BOARDS.length} boards`);
}

main().finally(() => prisma.$disconnect());
