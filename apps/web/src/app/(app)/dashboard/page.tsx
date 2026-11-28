import Link from "next/link";
import { auth } from "@/auth";
import { prisma } from "@autoapply/db";
import { Badge, Button, Card, PageHeader, Stat } from "@/components/ui";
import { STATUS_LABEL, SUBMITTED } from "@/lib/status";

export const metadata = { title: "Dashboard" };

export default async function Dashboard() {
  const userId = (await auth())!.user.id;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [total, todayCount, interviews, responded, needsYou, resume, avgMatch, recent] = await Promise.all([
    prisma.application.count({ where: { userId, status: { in: [...SUBMITTED] } } }),
    prisma.application.count({ where: { userId, submittedAt: { gte: today } } }),
    prisma.application.count({ where: { userId, status: { in: ["INTERVIEW", "OFFER"] } } }),
    prisma.application.count({ where: { userId, status: { in: ["VIEWED", "IN_REVIEW", "INTERVIEW", "OFFER"] } } }),
    prisma.application.count({ where: { userId, status: { in: ["NEEDS_USER", "READY"] } } }),
    prisma.resume.findFirst({ where: { userId, kind: "ATS_OPTIMIZED" }, orderBy: { createdAt: "desc" } }),
    prisma.application.aggregate({ where: { userId }, _avg: { matchScore: true } }),
    prisma.application.findMany({ where: { userId }, include: { job: { include: { company: true } } }, orderBy: { updatedAt: "desc" }, take: 6 }),
  ]);
  const successRate = total ? Math.round((responded / total) * 100) : 0;

  return (
    <>
      <PageHeader title="Dashboard" description="Your job search at a glance." actions={<Button asChild><Link href="/search">Find jobs</Link></Button>} />
      {needsYou > 0 && (
        <Card className="mb-6 flex items-center justify-between border-warning/40 bg-warning/10">
          <p className="text-sm"><strong>{needsYou}</strong> application{needsYou > 1 ? "s" : ""} need a quick review from you.</p>
          <Button size="sm" asChild><Link href="/applications?status=needs">Review</Link></Button>
        </Card>
      )}
      <section aria-label="Key metrics" className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Stat label="Total applications" value={total} />
        <Stat label="Applications today" value={todayCount} />
        <Stat label="Success rate" value={`${successRate}%`} hint="Viewed or better" />
        <Stat label="Interview invites" value={interviews} />
        <Stat label="ATS resume score" value={resume?.atsScore ?? "—"} />
        <Stat label="Avg job match" value={avgMatch._avg.matchScore ? `${Math.round(avgMatch._avg.matchScore)}%` : "—"} />
      </section>
      <Card className="mt-6 p-0">
        <div className="flex items-center justify-between p-4">
          <h2 className="font-medium">Recent activity</h2>
          <Link href="/applications" className="text-sm text-primary">View all</Link>
        </div>
        <ul className="divide-y divide-border">
          {recent.length === 0 && <li className="p-4 text-sm text-muted-foreground">No applications yet — upload a resume and save a search to get started.</li>}
          {recent.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{a.job.title}</p>
                <p className="truncate text-xs text-muted-foreground">{a.job.company.name} · {a.matchScore}% match</p>
              </div>
              <Badge tone={STATUS_LABEL[a.status].tone}>{STATUS_LABEL[a.status].label}</Badge>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
