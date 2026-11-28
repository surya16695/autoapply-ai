import Link from "next/link";
import { auth } from "@/auth";
import { prisma, type ApplicationStatus } from "@autoapply/db";
import { Badge, PageHeader } from "@/components/ui";
import { STATUS_LABEL } from "@/lib/status";

export const metadata = { title: "Applications" };

const FILTERS: Record<string, ApplicationStatus[] | undefined> = {
  all: undefined,
  needs: ["NEEDS_USER", "READY"],
  applied: ["APPLIED", "VIEWED", "IN_REVIEW"],
  interview: ["INTERVIEW", "OFFER"],
  rejected: ["REJECTED"],
};

export default async function Applications({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  const { status = "all", page = "1" } = await searchParams;
  const userId = (await auth())!.user.id;
  const take = 25;
  const where = { userId, ...(FILTERS[status] ? { status: { in: FILTERS[status] } } : {}) };
  const [rows, count] = await Promise.all([
    prisma.application.findMany({ where, include: { job: { include: { company: true } }, resume: true }, orderBy: { createdAt: "desc" }, take, skip: (Number(page) - 1) * take }),
    prisma.application.count({ where }),
  ]);

  return (
    <>
      <PageHeader title="Applications" description={`${count} total`} />
      <nav aria-label="Filter" className="mb-4 flex gap-2 overflow-x-auto">
        {Object.keys(FILTERS).map((f) => (
          <Link key={f} href={`/applications?status=${f}`} aria-current={f === status ? "page" : undefined}
            className={`rounded-full border px-3 py-1 text-sm capitalize ${f === status ? "border-primary bg-primary/10 text-primary" : "border-border"}`}>
            {f === "needs" ? "Needs you" : f}
          </Link>
        ))}
      </nav>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[760px] text-sm">
          <caption className="sr-only">Application tracking</caption>
          <thead className="bg-muted text-left text-xs text-muted-foreground">
            <tr>{["Job title", "Company", "Platform", "Status", "Applied", "Match", "Resume used"].map((h) => <th key={h} scope="col" className="px-4 py-2 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((a) => (
              <tr key={a.id} className="hover:bg-muted/50">
                <td className="px-4 py-3"><Link href={`/applications/${a.publicId}`} className="font-medium hover:underline">{a.job.title}</Link></td>
                <td className="px-4 py-3">{a.job.company.name}</td>
                <td className="px-4 py-3 capitalize">{a.job.source.toLowerCase()}</td>
                <td className="px-4 py-3"><Badge tone={STATUS_LABEL[a.status].tone}>{STATUS_LABEL[a.status].label}</Badge></td>
                <td className="px-4 py-3 tabular-nums">{a.submittedAt ? a.submittedAt.toLocaleDateString() : "—"}</td>
                <td className="px-4 py-3 tabular-nums">{a.matchScore}%</td>
                <td className="px-4 py-3">{a.resume.label}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">Nothing here yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
