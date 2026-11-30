import { useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import type { ScannedPage } from "@backend/lib/dpdp/types";

export function LivePreview({ pages, current, scanning }: { pages: ScannedPage[]; current: string | null; scanning: boolean }) {
  const [sel, setSel] = useState<string | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const shown = (sel && pages.find((p) => p.url === sel)) || pages[pages.length - 1];
  const url = scanning && current ? current : shown?.url ?? "";
  const issues = shown?.findings.issues ?? [];
  const vw = shown?.findings.vw || 1280;

  const jump = (n: number) => {
    const it = issues.find((i) => i.n === n);
    setActive(n);
    if (!it || !box.current || !img.current || !it.h) return;
    const scale = img.current.clientWidth / vw;
    box.current.scrollTo({ top: Math.max(0, it.y * scale - 120), behavior: "smooth" });
  };

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-elegant">
      <div className="flex items-center gap-2 border-b border-border bg-muted px-3 py-2">
        <span className="size-2.5 rounded-full bg-fail" /><span className="size-2.5 rounded-full bg-warn" /><span className="size-2.5 rounded-full bg-pass" />
        <div className="ml-2 min-w-0 flex-1 truncate rounded-md bg-background px-3 py-1 font-mono text-xs text-muted-foreground">{url || "about:blank"}</div>
        {scanning && <span className="flex items-center gap-1 font-mono text-xs text-primary"><Loader2 className="size-3 animate-spin" />LIVE</span>}
      </div>
      {pages.length > 0 && (
        <div className="flex gap-2 overflow-x-auto border-b border-border p-2">
          {pages.map((p) => {
            const c = p.findings.issues?.length ?? 0;
            return (
              <button key={p.url} onClick={() => { setSel(p.url); setActive(null); box.current?.scrollTo({ top: 0 }); }} title={p.url}
                className={`shrink-0 rounded-md border px-2 py-1 font-mono text-xs ${shown?.url === p.url ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground"}`}>
                {p.kind}{p.error ? " ⚠" : c ? <span className="ml-1 rounded bg-fail px-1 text-white">{c}</span> : null}
              </button>
            );
          })}
        </div>
      )}
      <div ref={box} className="relative h-[520px] overflow-auto bg-background">
        {scanning && current && (
          <div className="sticky top-0 z-10 flex items-center gap-2 bg-primary px-3 py-1.5 font-mono text-xs text-primary-foreground">
            <Loader2 className="size-3 animate-spin" /> Verifying page: {current}
          </div>
        )}
        {shown?.screenshot ? (
          <img ref={img} src={shown.screenshot} alt={`Annotated screenshot of ${shown.url}`} className="w-full" />
        ) : (
          <div className="flex h-full items-center justify-center p-8 text-center text-sm text-muted-foreground">
            {scanning ? current ? `Scanning ${current}…` : "The scan is running on the server and will continue if you navigate or refresh. Progress reconnects when you return." : shown?.error ?? (shown?.visualUnavailable ? "Annotated screenshots are unavailable with this scraping provider. Page text is used for the report." : "Preview appears here once a page is scanned.")}
          </div>
        )}
      </div>
      {shown && !shown.error && !shown.visualUnavailable && (
        <div className="max-h-64 overflow-auto border-t border-border">
          <div className="sticky top-0 bg-muted px-3 py-1.5 text-xs font-semibold">
            {issues.length ? `${issues.length} problem${issues.length > 1 ? "s" : ""} found on this page — click to jump` : "No on-page problems marked on this page"}
          </div>
          <ol className="divide-y divide-border">
            {issues.map((i) => (
              <li key={i.n}>
                <button onClick={() => jump(i.n)} className={`w-full px-3 py-2 text-left text-xs ${active === i.n ? "bg-primary/10" : "hover:bg-muted"}`}>
                  <span className={`mr-1.5 rounded px-1.5 py-0.5 font-mono font-bold text-white ${i.severity === "fail" ? "bg-fail" : "bg-warn"}`}>#{i.n}</span>
                  <b>{i.title}</b>{!i.h && <span className="text-muted-foreground"> (page-wide)</span>}
                  <p className="mt-1 text-muted-foreground">{i.why}</p>
                  <p className="mt-1"><b className="text-pass">Fix:</b> {i.fix}</p>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
