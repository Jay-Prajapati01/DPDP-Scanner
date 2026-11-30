import { useState } from "react";
import type { ChecklistItem } from "@backend/lib/dpdp/types";

const PRI = { high: "bg-fail", medium: "bg-warn", low: "bg-info" } as const;

export function Checklist({ items, hostname }: { items: ChecklistItem[]; hostname: string }) {
  const [done, setDone] = useState<Record<number, boolean>>({});
  const count = Object.values(done).filter(Boolean).length;
  return (
    <section className="mt-10 rounded-xl border border-border bg-card p-5 shadow-elegant">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold">Follow-up actions for {hostname}</h2>
          <p className="text-sm text-muted-foreground">Generated from the fixed checks and evidence above. A failed detection means the scan did not find evidence; it does not by itself prove a legal breach.</p>
        </div>
        <span className="font-mono text-sm">{count}/{items.length} done</span>
      </div>
      <ul className="mt-4 space-y-2">
        {items.map((it, i) => (
          <li key={i} className={`rounded-lg border border-border p-3 ${done[i] ? "opacity-60" : ""}`}>
            <label className="flex cursor-pointer gap-3">
              <input type="checkbox" className="mt-1 size-4 shrink-0" checked={!!done[i]} onChange={(e) => setDone((d) => ({ ...d, [i]: e.target.checked }))} />
              <div className="min-w-0 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded px-1.5 text-xs font-semibold uppercase text-white ${PRI[it.priority] ?? "bg-info"}`}>{it.priority}</span>
                  <span className="text-xs text-muted-foreground">{it.area} · {it.reference}</span>
                </div>
                <p className={`mt-1 font-semibold ${done[i] ? "line-through" : ""}`}>{it.requirement}</p>
                <p className="mt-1 text-muted-foreground"><b className="text-foreground">Why it applies:</b> {it.appliesBecause}</p>
                <p className="mt-1"><b className="text-pass">Solution:</b> {it.solution}</p>
              </div>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}
