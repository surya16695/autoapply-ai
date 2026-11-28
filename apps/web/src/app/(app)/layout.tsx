import Link from "next/link";
import { redirect } from "next/navigation";
import { Briefcase, CreditCard, FileText, LayoutDashboard, Search, Settings } from "lucide-react";
import { auth, signOut } from "@/auth";
import { currentTenant } from "@/lib/tenant";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/search", label: "Job search", icon: Search },
  { href: "/applications", label: "Applications", icon: Briefcase },
  { href: "/resumes", label: "Resumes", icon: FileText },
  { href: "/settings", label: "Settings", icon: Settings },
  { href: "/billing", label: "Billing", icon: CreditCard },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const t = await currentTenant();
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[220px_1fr]">
      <aside className="hidden border-r border-border p-4 md:block">
        <Link href="/dashboard" className="block px-2 pb-6 font-semibold text-primary">{t.brandingResolved.productName}</Link>
        <nav aria-label="Main" className="grid gap-1">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm hover:bg-muted">
              <n.icon className="h-4 w-4" aria-hidden /> {n.label}
            </Link>
          ))}
        </nav>
        <form action={async () => { "use server"; await signOut({ redirectTo: "/" }); }} className="mt-8 px-2">
          <button className="text-sm text-muted-foreground hover:text-foreground">Sign out</button>
        </form>
      </aside>
      <main id="main" className="px-4 pb-24 pt-6 md:px-8 md:pb-8">{children}</main>
      {/* Mobile-first bottom navigation */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 grid grid-cols-5 border-t border-border bg-card md:hidden">
        {NAV.slice(0, 5).map((n) => (
          <Link key={n.href} href={n.href} className="flex flex-col items-center gap-0.5 py-2 text-[11px]">
            <n.icon className="h-5 w-5" aria-hidden />
            {n.label.split(" ")[0]}
          </Link>
        ))}
      </nav>
    </div>
  );
}
