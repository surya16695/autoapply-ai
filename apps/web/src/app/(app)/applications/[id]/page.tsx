import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@autoapply/db";
import { Badge, Button, Card, PageHeader } from "@/components/ui";
import { STATUS_LABEL } from "@/lib/status";
import { markSubmitted, updateStatus } from "./actions";

export default async function ApplicationDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const userId = (await auth())!.user.id;
  const a = await prisma.application.findFirst({
    where: { publicId: id, userId },
    include: { job: { include: { company: true } }, resume: true, events: { orderBy: { createdAt: "asc" } } },
  });
  if (!a) notFound();
  const match = await prisma.jobMatch.findUnique({ where: { userId_jobId: { userId, jobId: a.jobId } } });
  const actionable = a.status === "READY" || a.status === "NEEDS_USER";

  return (
    <>
      <PageHeader title={a.job.title} description={`${a.job.company.name} · ${a.job.location ?? "Location not listed"} · ${a.publicId}`}
        actions={<Badge tone={STATUS_LABEL[a.status].tone}>{STATUS_LABEL[a.status].label}</Badge>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="grid gap-4 lg:col-span-2">
          {actionable && (
            <Card className="border-warning/40">
              <h2 className="font-medium">Finish this application</h2>
              {a.failureReason && <p className="mt-1 text-sm text-muted-foreground">Stopped because: {a.failureReason}</p>}
              <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
                <li>Open the employer&apos;s application page.</li>
                <li>Upload <strong>{a.resume.label}</strong> and paste the cover letter below.</li>
                <li>Submit, then mark it as submitted here so we can track it.</li>
              </ol>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button asChild><a href={a.job.url} target="_blank" rel="noopener noreferrer">Open application page</a></Button>
                <form action={markSubmitted.bind(null, a.id)}><Button variant="outline" type="submit">I submitted it</Button></form>
              </div>
            </Card>
          )}
          {a.coverLetter && (
            <Card>
              <h2 className="font-medium">Cover letter</h2>
              <p className="mt-2 whitespace-pre-wrap text-sm">{a.coverLetter}</p>
            </Card>
          )}
          <Card>
            <h2 className="font-medium">Timeline</h2>
            <ol className="mt-3 space-y-2 text-sm">
              <li className="text-muted-foreground">{a.createdAt.toLocaleString()} — Prepared ({a.mode.toLowerCase().replace("_", " ")})</li>
              {a.events.map((e) => <li key={e.id}>{e.createdAt.toLocaleString()} — {STATUS_LABEL[e.status].label}{e.note ? `: ${e.note}` : ""}</li>)}
            </ol>
            <form action={updateStatus.bind(null, a.id)} className="mt-4 flex flex-wrap items-center gap-2">
              <label htmlFor="status" className="text-sm">Update status</label>
              <select id="status" name="status" className="h-9 rounded-lg border border-border bg-transparent px-2 text-sm" defaultValue={a.status}>
                {["APPLIED", "VIEWED", "IN_REVIEW", "INTERVIEW", "OFFER", "REJECTED", "WITHDRAWN"].map((s) => <option key={s} value={s}>{STATUS_LABEL[s].label}</option>)}
              </select>
              <Button size="sm" variant="outline" type="submit">Save</Button>
            </form>
          </Card>
        </div>
        <Card>
          <h2 className="font-medium">Why this matched — {a.matchScore}%</h2>
          {match && (
            <dl className="mt-3 grid grid-cols-2 gap-y-1 text-sm">
              {Object.entries(match.breakdown as Record<string, number>).map(([k, v]) => (
                <div key={k} className="contents"><dt className="capitalize text-muted-foreground">{k}</dt><dd className="text-right tabular-nums">{Math.round(v * 100)}%</dd></div>
              ))}
            </dl>
          )}
          {match?.missingSkills.length ? <p className="mt-3 text-sm"><span className="text-muted-foreground">Gaps:</span> {match.missingSkills.join(", ")}</p> : null}
          <p className="mt-3 text-xs text-muted-foreground">{match?.decisionReasons.join(" · ")}</p>
        </Card>
      </div>
    </>
  );
}
