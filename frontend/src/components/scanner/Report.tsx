import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@frontend/components/ui/accordion";
import type { CheckResult, ScoreSummary, SiteContext, TargetInfo } from "@backend/lib/dpdp/types";

const STATUS: Record<CheckResult["status"], { label: string; cls: string }> = {
  pass: { label: "PASS", cls: "bg-pass/15 text-pass border-pass/40" },
  partial: { label: "PARTIAL", cls: "bg-warn/15 text-warn border-warn/40" },
  fail: { label: "FAIL", cls: "bg-fail/15 text-fail border-fail/40" },
  na: { label: "N/A", cls: "bg-muted text-muted-foreground border-border" },
};

export function Report({ target, summary, checks, ctx, pagesScanned, discovered }: {
  target: TargetInfo; summary: ScoreSummary; checks: CheckResult[]; ctx: SiteContext | null; pagesScanned: number; discovered: number;
}) {
  const cats = [...new Set(checks.map((c) => c.category))];
  const tone = summary.score >= 70 ? "text-pass" : summary.score >= 40 ? "text-warn" : "text-fail";
  return (
    <section className="space-y-6">
      <div className="grid gap-4 md:grid-cols-[280px_minmax(0,1fr)]">
        <div className="rounded-xl border border-border bg-card p-6 text-center">
          <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Public-evidence score</div>
          <div className={`mt-2 font-display text-7xl font-bold ${tone}`}>{summary.score}</div>
          <div className="text-sm text-muted-foreground">out of 100 · evidence grade <b className="text-foreground">{summary.grade}</b></div>
          <div className="mt-4 grid grid-cols-4 gap-1 font-mono text-xs">
            {(["pass", "partial", "fail", "na"] as const).map((s) => (
              <div key={s} className={`rounded border px-1 py-1.5 ${STATUS[s].cls}`}><div className="text-base font-bold">{summary.counts[s]}</div>{STATUS[s].label}</div>
            ))}
          </div>
          <p className="mt-4 text-left text-xs text-muted-foreground">
            This is a heuristic score of public evidence, not a legal compliance grade or penalty estimate. Score = Σ(weight × credit) ÷ Σ(applicable weights) = {summary.earned} ÷ {summary.possible}. Pass = 1, Partial = 0.5, Fail = 0, N/A excluded.
          </p>
        </div>
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-card p-5">
            <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">What this site does</div>
            {ctx ? (
              <>
                <p className="mt-2 text-lg font-semibold">{ctx.purpose}</p>
                <p className="mt-1 text-sm text-muted-foreground"><b className="text-foreground">Sector:</b> {ctx.sector} · <b className="text-foreground">Vision:</b> {ctx.vision}</p>
                {ctx.personalDataObserved.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">{ctx.personalDataObserved.map((d) => <span key={d} className="rounded-full bg-secondary px-2.5 py-0.5 text-xs text-secondary-foreground">{d}</span>)}</div>
                )}
                <p className="mt-3 text-xs text-muted-foreground">Audience and Significant Data Fiduciary status cannot be determined from this public-page scan. AI summaries and observed-data labels need human verification.</p>
              </>
            ) : <p className="mt-2 text-sm text-muted-foreground">Site purpose analysis was unavailable; all checks below rely on page evidence only.</p>}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-border bg-card p-5">
              <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Legal scope</div>
              <p className="mt-2 text-sm">This scan cannot determine whether an operator complied with the Act or estimate a penalty. A regulator assesses legal facts, scope and circumstances.</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-5 text-sm">
              <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Scan coverage</div>
              <p className="mt-2"><b>{target.hostname}</b></p>
              <p className="text-muted-foreground">{pagesScanned} pages scanned · {discovered} internal URLs discovered · {checks.length} criteria</p>
              {discovered === 0 && <p role="status" className="mt-2 rounded-md border border-warn/40 bg-warn/10 p-2 text-xs">Only the submitted page was found. Treat this result as incomplete until you review the important pages manually.</p>}
            </div>
          </div>
        </div>
      </div>

      {cats.map((cat) => (
        <div key={cat}>
          <h3 className="mb-2 font-display text-lg font-semibold">{cat}</h3>
          <Accordion type="multiple" className="rounded-xl border border-border bg-card">
            {checks.filter((c) => c.category === cat).map((c) => (
              <AccordionItem key={c.id} value={c.id} className="px-4">
                <AccordionTrigger className="hover:no-underline">
                  <div className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 text-left">
                    <span className={`w-16 rounded border py-0.5 text-center font-mono text-[11px] font-bold ${STATUS[c.status].cls}`}>{STATUS[c.status].label}</span>
                    <span className="min-w-0"><span className="block truncate font-medium">{c.title}</span><span className="font-mono text-xs text-muted-foreground">{c.reference}</span></span>
                    <span className="hidden font-mono text-xs text-muted-foreground sm:block">weight {c.weight}</span>
                  </div>
                </AccordionTrigger>
                <AccordionContent className="space-y-3 text-sm">
                  <div><b>Criteria:</b> <span className="text-muted-foreground">{c.criteria}</span></div>
                  <div>
                    <b>Evidence:</b>
                    <ul className="mt-1 space-y-1.5">
                      {c.evidence.map((e, i) => (
                        <li key={i} className="rounded-md border border-border bg-muted/50 p-2">
                          <div className="break-all font-mono text-[11px] text-primary">{e.page}</div>
                          <div className="text-muted-foreground">{e.detail}</div>
                        </li>
                      ))}
                    </ul>
                  </div>
                  {c.status !== "pass" && c.status !== "na" && <div><b>Fix:</b> <span className="text-muted-foreground">{c.remediation}</span></div>}
                  <div className="font-mono text-xs text-muted-foreground">Max penalty for this provision: ₹{c.maxPenaltyCr} crore · Earned {c.status === "na" ? "—" : `${c.weight * (c.status === "pass" ? 1 : c.status === "partial" ? 0.5 : 0)}/${c.weight}`}</div>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      ))}
      <p className="text-xs text-muted-foreground">Automated technical assessment based on publicly visible evidence. It is not legal advice; confirm findings with qualified counsel.</p>
    </section>
  );
}
