import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, FileDown, FileText, History, ScanSearch, Settings2, ShieldCheck, UserRound } from "lucide-react";
import { currentUserFn } from "@backend/lib/auth.functions";
import { scanHistoryFn } from "@backend/lib/scan.functions";

export const Route = createFileRoute("/")({
  loader: async () => {
    const user = await currentUserFn();
    const history = user ? await scanHistoryFn() : null;
    return { user, history };
  },
  head: () => ({ meta: [
    { title: "QuickDPDP | Website privacy assessment" },
    { name: "description", content: "Scan public website evidence against DPDP criteria." },
    { property: "og:title", content: "QuickDPDP | Website privacy assessment" },
    { property: "og:description", content: "Review public website privacy evidence." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: HomePage,
});

function HomePage() {
  const { user, history } = Route.useLoaderData();
  const scans = history?.ok ? history.data.slice(0, 5) : [];
  const cards = [
    { to: "/scanner" as const, icon: ScanSearch, title: "Run a scan", body: "Review a public website and inspect the evidence found." },
    { to: "/history" as const, icon: History, title: "Scan history", body: "Reopen reports and clear saved scan records." },
    { to: "/reports" as const, icon: FileText, title: "Detailed reports", body: "Export findings and work through saved remediation checklists." },
    { to: "/saved-reports" as const, icon: FileDown, title: "Saved reports", body: "Browse your complete export history and download reports again." },
    { to: "/settings" as const, icon: Settings2, title: "Provider settings", body: "Choose your scraper and AI provider, and manage keys." },
    { to: "/account" as const, icon: UserRound, title: user ? "Your profile" : "Account", body: user ? `Signed in as ${user.displayName}.` : "Create an account or sign in securely." },
  ];
  return <main className="bg-background text-foreground">
    <header className="border-b border-border bg-card"><div className="mx-auto flex max-w-7xl items-center gap-2 px-5 py-4">
      <Link to="/" className="flex items-center gap-2 font-display text-lg font-bold"><img src="/brand-mark.svg" alt="" className="size-8"/>Quick<span className="text-primary">DPDP</span></Link>
      <nav aria-label="Main navigation" className="ml-auto flex items-center gap-4 text-sm"><Link to="/scanner" className="hover:text-primary">Scanner</Link><Link to="/history" className="hover:text-primary">History</Link><Link to="/settings" className="hover:text-primary">Settings</Link><Link to="/account" className="flex items-center gap-2 font-medium text-primary hover:underline">{user && <span className="grid size-7 place-items-center rounded-full bg-primary/10 font-semibold uppercase">{user.displayName.trim().charAt(0) || "P"}</span>}{user ? "Profile" : "Account"}</Link><Link to="/privacy" className="hover:text-primary">Privacy</Link><Link to="/pricing" className="hover:text-primary">Pricing</Link></nav>
    </div></header>
    <section className="mx-auto max-w-7xl px-5 py-12">
      <p className="font-mono text-xs uppercase tracking-[0.25em] text-primary">QuickDPDP workspace</p>
      <h1 className="mt-3 max-w-3xl font-display text-4xl font-bold sm:text-5xl">A clear view of public privacy evidence</h1>
      <p className="mt-4 max-w-2xl text-muted-foreground">Run evidence-based website scans, review saved reports, and manage your account and providers from separate pages.</p>
      {!user && <p className="mt-4 text-sm">Sign in is required to save scans. <Link to="/account" className="text-primary underline">Create an account or sign in</Link>.</p>}
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">{cards.map(({ to, icon: Icon, title, body }) => <Link key={to} to={to} className="group rounded-2xl border border-border bg-card p-5 shadow-sm transition-colors hover:border-primary/50"><Icon className="size-5 text-primary"/><h2 className="mt-4 font-display text-lg font-semibold">{title}</h2><p className="mt-2 min-h-12 text-sm text-muted-foreground">{body}</p><span className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-primary">Open <ArrowRight className="size-4 transition-transform group-hover:translate-x-1"/></span></Link>)}</div>
      <section className="mt-8 rounded-2xl border border-border bg-card p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-display text-lg font-semibold">Recent scans</h2><p className="text-sm text-muted-foreground">Reports are automatically removed after 365 days; you can clear them sooner.</p></div><Link to="/history" className="text-sm font-medium text-primary underline">View all</Link></div>
        {scans.length ? <ul className="mt-4 divide-y divide-border">{scans.map((scan) => <li key={scan.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"><span className="break-all">{scan.url}</span><span className="flex items-center gap-3 text-muted-foreground">{scan.score == null ? scan.phase : `${scan.score}/100 · ${scan.grade ?? "Evidence score"}`} · {new Date(scan.at).toLocaleString()}{!scan.id.startsWith("legacy-") && <Link to="/scanner" search={{ report: scan.id }} className="text-primary underline">Open</Link>}</span></li>)}</ul> : <p className="mt-5 flex items-center gap-2 text-sm text-muted-foreground"><ShieldCheck className="size-4"/>{user ? "No saved scans yet. Start with the scanner." : "Sign in to save and revisit scan reports."}</p>}
      </section>
    </section>
  </main>;
}
