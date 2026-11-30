import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/terms")({
  head: () => ({ meta: [{ title: "Terms of use | ClearData" }, { name: "description", content: "Terms for using ClearData's public website evidence scanner." }] }),
  component: TermsPage,
});

function TermsPage() {
  return <main className="bg-background text-foreground">
    <header className="border-b border-border bg-card"><div className="mx-auto flex max-w-4xl items-center justify-between px-5 py-4"><Link to="/" className="flex items-center gap-2 font-display font-bold"><img src="/brand-mark.svg" alt="" className="size-8"/>ClearData</Link><Link to="/scanner" className="text-sm text-primary underline">Scanner</Link></div></header>
    <article className="mx-auto max-w-3xl space-y-6 px-5 py-10"><p className="font-mono text-xs uppercase tracking-widest text-primary">Terms of use · 1 December 2026</p><h1 className="font-display text-4xl font-bold">Using ClearData</h1><p className="text-sm leading-6 text-muted-foreground">ClearData is a preview tool that scans publicly reachable website pages and reports technical evidence. These terms describe the current preview and must be reviewed for the actual operator and deployment before public launch.</p>
      <section><h2 className="text-xl font-semibold">Use only pages you are allowed to scan</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">You are responsible for the URLs you submit and must have authority to request automated access. Do not scan private, authenticated, sensitive, or access-controlled information; do not bypass restrictions or overload a site. The submitted URL and page content are sent to the scraper you select, and page text may be sent to your selected AI provider. See the <Link to="/privacy" className="text-primary underline">Privacy notice</Link> and <Link to="/settings" className="text-primary underline">Provider settings</Link>.</p></section>
      <section><h2 className="text-xl font-semibold">Reports are informational</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">Automated scans can miss pages, scripts, context, actual internal controls, and legal obligations. A public-evidence score is not a legal opinion, audit, certification, or guarantee of compliance. Confirm findings and applicable law with qualified professionals.</p></section>
      <section><h2 className="text-xl font-semibold">Accounts, plans and availability</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">Keep your account credentials secure and provide accurate account details. Preview plan limits and promo entitlements are subject to the current app configuration. Pricing plans shown here are previews; payment processing and paid subscriptions are not active. Service availability, scan results and third-party providers may change.</p></section>
      <section><h2 className="text-xl font-semibold">Contact</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">For questions about these terms or a privacy request, use the contact listed in the <Link to="/privacy" className="text-primary underline">Privacy notice</Link>.</p></section>
      <nav className="flex gap-4 border-t border-border pt-4 text-sm"><Link to="/" className="text-primary underline">Home</Link><Link to="/privacy" className="text-primary underline">Privacy notice</Link><Link to="/account" className="text-primary underline">Account</Link></nav>
    </article>
  </main>;
}
