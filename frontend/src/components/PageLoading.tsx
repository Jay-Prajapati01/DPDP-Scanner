import { LoaderCircle } from "lucide-react";

export function PageLoading() {
  return (
    <main className="grid min-h-screen place-items-center bg-background px-5 text-foreground" role="status" aria-live="polite" aria-label="Loading page">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-8 text-center shadow-elegant">
        <div className="mx-auto flex w-fit items-center gap-2 font-display text-xl font-bold">
          <img src="/brand-mark.svg" alt="" className="size-9" />
          <span>Clear<span className="text-primary">Data</span></span>
        </div>
        <LoaderCircle aria-hidden="true" className="mx-auto mt-8 size-8 animate-spin text-primary" />
        <h1 className="mt-4 font-display text-lg font-semibold">Getting your page ready</h1>
        <p className="mt-2 text-sm text-muted-foreground">Loading your workspace. This usually takes a moment.</p>
        <div className="mx-auto mt-6 h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
          <div className="h-full w-1/3 animate-pulse rounded-full bg-primary" />
        </div>
      </div>
    </main>
  );
}
