import Link from "next/link";
import { FileText, Search, Send, ShieldCheck } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { currentTenant } from "@/lib/tenant";

export default async function Landing() {
  const t = await currentTenant();
  const name = t.brandingResolved.productName;
  const steps = [
    { icon: FileText, title: "Upload one resume", body: "We parse it, score it for ATS readiness and build an optimized version — without inventing anything." },
    { icon: Search, title: "Tell us what you want", body: "Titles, locations, remote or onsite, salary. We search continuously and score every job against your profile." },
    { icon: Send, title: "We apply where it fits", body: "Above your match threshold, we fill the employer's application and submit — or hand it to you when it needs a human." },
    { icon: ShieldCheck, title: "You stay in control", body: "Daily caps, no duplicates, a full audit trail and an email for every application." },
  ];
  return (
    <main id="main" className="mx-auto max-w-5xl px-4">
      <header className="flex items-center justify-between py-5">
        <span className="font-semibold text-primary">{name}</span>
        <nav className="flex gap-2">
          <Button variant="ghost" asChild><Link href="/login">Sign in</Link></Button>
          <Button asChild><Link href="/login?mode=signup">Get started</Link></Button>
        </nav>
      </header>
      <section className="py-16 text-center sm:py-24">
        <h1 className="mx-auto max-w-2xl text-4xl font-semibold tracking-tight sm:text-5xl">One resume. The right jobs. Applied.</h1>
        <p className="mx-auto mt-4 max-w-xl text-muted-foreground">
          {name} matches you to roles that genuinely fit and applies on your behalf — with your rules, your consent and a record of everything.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Button size="lg" asChild><Link href="/login?mode=signup">Upload your resume</Link></Button>
          <Button size="lg" variant="outline" asChild><Link href="#how">How it works</Link></Button>
        </div>
      </section>
      <section id="how" className="grid gap-4 pb-20 sm:grid-cols-2">
        {steps.map((s) => (
          <Card key={s.title}>
            <s.icon className="h-5 w-5 text-primary" aria-hidden />
            <h2 className="mt-3 font-medium">{s.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{s.body}</p>
          </Card>
        ))}
      </section>
      <footer className="flex flex-wrap gap-4 border-t border-border py-6 text-xs text-muted-foreground">
        <span>© {new Date().getFullYear()} {name}</span>
        <Link href="/legal/privacy">Privacy</Link>
        <Link href="/legal/terms">Terms</Link>
      </footer>
    </main>
  );
}
