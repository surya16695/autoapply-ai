"use client";
import { useState } from "react";
import { Button, Input, Label } from "@/components/ui";

interface Policy { minMatchScore: number; autoSubmit: boolean; dailyCap: number; perCompanyCooldownDays: number; maxPerCompanyPer30d: number; paused: boolean }

export function PolicyForm({ initial }: { initial: Policy }) {
  const [p, setP] = useState<Policy>(initial);
  const [msg, setMsg] = useState<string>();
  const num = (k: keyof Policy) => (e: React.ChangeEvent<HTMLInputElement>) => setP({ ...p, [k]: Number(e.target.value) });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const { minMatchScore, autoSubmit, dailyCap, perCompanyCooldownDays, maxPerCompanyPer30d, paused } = p;
    const res = await fetch("/api/policy", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ minMatchScore, autoSubmit, dailyCap, perCompanyCooldownDays, maxPerCompanyPer30d, paused }) });
    setMsg(res.ok ? "Saved." : "Could not save — check the values.");
  }

  return (
    <form onSubmit={save} className="mt-4 grid gap-4">
      <div className="grid gap-1">
        <Label htmlFor="min">Minimum match score: <span className="tabular-nums">{p.minMatchScore}%</span></Label>
        <input id="min" type="range" min={50} max={100} step={1} value={p.minMatchScore} onChange={num("minMatchScore")} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1"><Label htmlFor="cap">Daily cap</Label><Input id="cap" type="number" min={1} max={50} value={p.dailyCap} onChange={num("dailyCap")} /></div>
        <div className="grid gap-1"><Label htmlFor="co">Max per company / 30 days</Label><Input id="co" type="number" min={1} max={5} value={p.maxPerCompanyPer30d} onChange={num("maxPerCompanyPer30d")} /></div>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={p.autoSubmit} onChange={(e) => setP({ ...p, autoSubmit: e.target.checked })} className="mt-1" />
        <span><strong>Submit automatically</strong> on employer career sites when the form can be completed from my profile. I authorise {""}
          submitting applications in my name. Anything needing my input (CAPTCHA, login, new questions) comes back to me.</span>
      </label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={p.paused} onChange={(e) => setP({ ...p, paused: e.target.checked })} /> Pause all auto-apply</label>
      <div className="flex items-center gap-3"><Button type="submit">Save rules</Button><span role="status" className="text-sm text-muted-foreground">{msg}</span></div>
    </form>
  );
}

export function DangerZone() {
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState(false);
  return (
    <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <Button variant="outline" asChild><a href="/api/me" download>Download my data (JSON)</a></Button>
      <div className="grid gap-1">
        <Label htmlFor="del">Type DELETE to erase your account (hard-deleted after 30 days)</Label>
        <div className="flex gap-2">
          <Input id="del" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="w-40" />
          <Button variant="destructive" disabled={confirm !== "DELETE" || done}
            onClick={async () => { const r = await fetch("/api/me", { method: "DELETE" }); if (r.ok) { setDone(true); window.location.href = "/"; } }}>
            Delete account
          </Button>
        </div>
      </div>
    </div>
  );
}
