import { auth } from "@/auth";
import { prisma } from "@autoapply/db";
import { createRegistry } from "@autoapply/connectors";
import { Badge, Card, PageHeader } from "@/components/ui";
import { PolicyForm, DangerZone } from "./forms";

export const metadata = { title: "Settings" };

const MODE_LABEL = { api_submit: "Auto-submit (employer API)", browser_submit: "Auto-fill & submit", assisted: "Pre-fill, you submit", handoff: "Prepared, you apply" } as const;

export default async function Settings() {
  const userId = (await auth())!.user.id;
  const policy = await prisma.applyPolicy.upsert({ where: { userId }, create: { userId }, update: {} });
  const connectors = [...createRegistry().values()];
  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="font-medium">Auto-apply rules</h2>
          <p className="mt-1 text-sm text-muted-foreground">We only act on jobs at or above your match threshold, never apply twice, and stop at your daily cap.</p>
          <PolicyForm initial={policy} />
        </Card>
        <Card>
          <h2 className="font-medium">Platforms</h2>
          <p className="mt-1 text-sm text-muted-foreground">How each platform is handled. Job boards that prohibit automation get a prepared application you submit yourself — this protects your accounts.</p>
          <ul className="mt-3 divide-y divide-border text-sm">
            {connectors.map((c) => (
              <li key={c.kind} className="flex items-start justify-between gap-3 py-2.5">
                <div>
                  <p className="font-medium">{c.displayName}</p>
                  <p className="text-xs text-muted-foreground">{c.capabilities.termsNote}</p>
                </div>
                <Badge tone={c.capabilities.submission === "handoff" ? "neutral" : "info"} className="shrink-0">{MODE_LABEL[c.capabilities.submission]}</Badge>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="lg:col-span-2">
          <h2 className="font-medium">Your data</h2>
          <DangerZone />
        </Card>
      </div>
    </>
  );
}
