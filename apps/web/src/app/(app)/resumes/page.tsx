import { auth } from "@/auth";
import { prisma, type AtsReport } from "@/lib/prisma-types";
import { Badge, Card, PageHeader } from "@/components/ui";
import { UploadResume } from "./upload";

export const metadata = { title: "Resumes" };

export default async function Resumes() {
  const userId = (await auth())!.user.id;
  const resumes = await prisma.resume.findMany({ where: { userId }, orderBy: { createdAt: "desc" } });
  const latestAts = resumes.find((r) => r.kind === "ATS_OPTIMIZED");
  const report = latestAts?.atsReport as AtsReport | undefined;

  return (
    <>
      <PageHeader title="Resume manager" description="Your original resume, the ATS-optimized version, and how to improve it." />
      <UploadResume />
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card className="p-0 lg:col-span-2">
          <ul className="divide-y divide-border">
            {resumes.length === 0 && <li className="p-4 text-sm text-muted-foreground">No resumes yet.</li>}
            {resumes.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{r.label} {r.isDefault && <Badge tone="info" className="ml-1">Default</Badge>}</p>
                  <p className="text-xs text-muted-foreground">{r.kind === "ORIGINAL" ? "Original" : r.kind === "ATS_OPTIMIZED" ? "ATS optimized" : "Tailored"} · {r.createdAt.toLocaleDateString()}</p>
                </div>
                <div className="flex items-center gap-2">
                  {r.atsScore != null && <span className="text-sm tabular-nums">ATS {r.atsScore}</span>}
                  <Badge tone={r.status === "PARSED" ? "success" : r.status === "FAILED" ? "danger" : "neutral"}>{r.status.toLowerCase()}</Badge>
                </div>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <h2 className="font-medium">ATS check {report ? `— ${report.score}/100` : ""}</h2>
          {!report && <p className="mt-2 text-sm text-muted-foreground">Upload a resume to see your score.</p>}
          {report && (
            <>
              <ul className="mt-3 space-y-1.5 text-sm">
                {report.checks.map((c) => (
                  <li key={c.id} className="flex gap-2"><span aria-hidden>{c.passed ? "✓" : "•"}</span><span className={c.passed ? "" : "font-medium"}>{c.label}</span><span className="sr-only">{c.passed ? "passed" : "needs work"}</span></li>
                ))}
              </ul>
              {report.missingKeywords.length > 0 && <p className="mt-4 text-sm"><span className="text-muted-foreground">Missing keywords:</span> {report.missingKeywords.join(", ")}</p>}
              {report.suggestions.length > 0 && (
                <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-muted-foreground">{report.suggestions.map((s) => <li key={s}>{s}</li>)}</ul>
              )}
            </>
          )}
        </Card>
      </div>
    </>
  );
}
