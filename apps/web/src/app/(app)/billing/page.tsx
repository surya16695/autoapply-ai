import { auth } from "@/auth";
import { prisma } from "@autoapply/db";
import { Badge, Button, Card, PageHeader } from "@/components/ui";

export const metadata = { title: "Billing" };

const PLANS = [
  { id: "FREE", name: "Free", price: "₹0", features: ["1 resume", "ATS score & suggestions", "Job matching", "10 prepared applications / month"] },
  { id: "PRO", name: "Pro", price: "₹999 / month", features: ["Unlimited resumes & tailored versions", "Auto-apply up to 25 / day", "AI cover letters", "Daily & weekly summaries", "Priority support"] },
  { id: "TEAM", name: "Agency / White-label", price: "Contact us", features: ["Your brand & domain", "Candidate seats", "Employer API integrations", "SSO & audit export"] },
];

export default async function Billing() {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: (await auth())!.user.id } });
  return (
    <>
      <PageHeader title="Billing" description={`You're on the ${user.plan.toLowerCase()} plan.`} />
      <div className="grid gap-4 md:grid-cols-3">
        {PLANS.map((p) => (
          <Card key={p.id} className={p.id === user.plan ? "border-primary" : ""}>
            <div className="flex items-center justify-between"><h2 className="font-medium">{p.name}</h2>{p.id === user.plan && <Badge tone="info">Current</Badge>}</div>
            <p className="mt-2 text-2xl font-semibold">{p.price}</p>
            <ul className="mt-4 space-y-1.5 text-sm text-muted-foreground">{p.features.map((f) => <li key={f}>✓ {f}</li>)}</ul>
            {p.id !== user.plan && (
              <form action="/api/billing/checkout" method="post" className="mt-5">
                <input type="hidden" name="plan" value={p.id} />
                <Button type="submit" variant={p.id === "PRO" ? "default" : "outline"} className="w-full">{p.id === "TEAM" ? "Talk to sales" : "Upgrade"}</Button>
              </form>
            )}
          </Card>
        ))}
      </div>
    </>
  );
}
