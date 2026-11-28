"use client";
import { useEffect, useState } from "react";
import { Search, Sparkles } from "lucide-react";
import { Badge, Button, Card, Input, Label } from "@/components/ui";

interface JobRow { jobId: string; title: string; company: string; location?: string; workMode?: string; score: number; matchedSkills: string[]; missingSkills: string[]; decision: string; url: string }

export function SearchClient() {
  const [q, setQ] = useState("");
  const [remote, setRemote] = useState(false);
  const [rows, setRows] = useState<JobRow[] | null>(null);
  const [hints, setHints] = useState<{ suggestions: string[]; recent: string[] }>({ suggestions: [], recent: [] });
  const [showFilters, setShowFilters] = useState(false);
  const [saved, setSaved] = useState<string>();
  const [filters, setFilters] = useState({ location: "", salaryMin: "", modes: ["REMOTE", "HYBRID"] as string[] });

  useEffect(() => {
    const t = setTimeout(() => fetch(`/api/searches/suggest?q=${encodeURIComponent(q)}`).then((r) => r.json()).then(setHints).catch(() => {}), 200);
    return () => clearTimeout(t);
  }, [q]);

  async function run(query = q) {
    setQ(query);
    const res = await fetch(`/api/jobs?q=${encodeURIComponent(query)}${remote ? "&remote=1" : ""}`);
    setRows(res.ok ? await res.json() : []);
  }

  async function save() {
    const res = await fetch("/api/searches", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: q || "My search",
        query: q,
        titles: q ? [q] : [],
        locations: filters.location ? filters.location.split(",").map((s) => s.trim()) : [],
        workModes: filters.modes,
        salaryMin: filters.salaryMin ? Number(filters.salaryMin) : undefined,
      }),
    });
    setSaved(res.ok ? "Saved — we'll search continuously and apply above your match threshold." : "Couldn't save search.");
  }

  return (
    <div className="mx-auto max-w-3xl">
      <form role="search" onSubmit={(e) => { e.preventDefault(); run(); }} className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Software Engineer, Product Manager, Data Scientist…" aria-label="Search jobs" className="h-14 rounded-full pl-12 pr-28 text-base shadow-sm" list="search-hints" />
        <Button type="submit" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full">Search</Button>
      </form>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        {hints.suggestions.length > 0 && <Sparkles className="h-4 w-4 text-primary" aria-label="AI suggestions" />}
        {hints.suggestions.map((s) => <button key={s} onClick={() => run(s)} className="rounded-full border border-border px-3 py-1 hover:bg-muted">{s}</button>)}
      </div>
      {hints.recent.length > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">Recent: {hints.recent.map((r, i) => <button key={r} onClick={() => run(r)} className="underline-offset-2 hover:underline">{r}{i < hints.recent.length - 1 ? ", " : ""}</button>)}</p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={remote} onChange={(e) => setRemote(e.target.checked)} /> Remote only</label>
        <Button variant="ghost" size="sm" onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters}>Filters</Button>
        <Button variant="outline" size="sm" onClick={save}>Save search</Button>
        {saved && <span role="status" className="text-xs text-muted-foreground">{saved}</span>}
      </div>

      {showFilters && (
        <Card className="mt-3 grid gap-3 sm:grid-cols-3">
          <div className="grid gap-1"><Label htmlFor="loc">Locations</Label><Input id="loc" placeholder="Bengaluru, Remote" value={filters.location} onChange={(e) => setFilters({ ...filters, location: e.target.value })} /></div>
          <div className="grid gap-1"><Label htmlFor="sal">Min salary (per year)</Label><Input id="sal" inputMode="numeric" value={filters.salaryMin} onChange={(e) => setFilters({ ...filters, salaryMin: e.target.value.replace(/\D/g, "") })} /></div>
          <fieldset className="grid gap-1"><legend className="text-sm font-medium">Work mode</legend>
            <div className="flex gap-3 text-sm">
              {["REMOTE", "HYBRID", "ONSITE"].map((m) => (
                <label key={m} className="flex items-center gap-1"><input type="checkbox" checked={filters.modes.includes(m)} onChange={(e) => setFilters({ ...filters, modes: e.target.checked ? [...filters.modes, m] : filters.modes.filter((x) => x !== m) })} />{m.toLowerCase()}</label>
              ))}
            </div>
          </fieldset>
        </Card>
      )}

      <ul className="mt-6 grid gap-3" aria-live="polite">
        {rows?.length === 0 && <li className="text-sm text-muted-foreground">No matches yet. Save a search and we&apos;ll keep looking.</li>}
        {rows?.map((r) => (
          <li key={r.jobId}>
            <Card className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <a href={r.url} target="_blank" rel="noopener noreferrer" className="font-medium hover:underline">{r.title}</a>
                <p className="text-sm text-muted-foreground">{r.company}{r.location ? ` · ${r.location}` : ""}{r.workMode ? ` · ${r.workMode.toLowerCase()}` : ""}</p>
                {r.missingSkills.length > 0 && <p className="mt-1 text-xs text-muted-foreground">Gaps: {r.missingSkills.slice(0, 5).join(", ")}</p>}
              </div>
              <Badge tone={r.score >= 80 ? "success" : r.score >= 65 ? "info" : "neutral"}>{r.score}% match</Badge>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
