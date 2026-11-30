import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Check, Clock3, ShieldCheck, Sparkles } from "lucide-react";
import { Button } from "@frontend/components/ui/button";

export const Route = createFileRoute("/pricing")({
  head: () => ({
    meta: [
      { title: "Pricing | ClearData" },
      { name: "description", content: "Preview proposed ClearData website privacy scan plans." },
    ],
  }),
  component: PricingPage,
});

const plans = [
  {
    name: "Free", price: "₹0", cadence: "forever", summary: "Try a website privacy scan.",
    features: ["3 scans each month", "Website privacy evidence summary", "Bring your own provider keys", "Account data export and deletion"],
    button: "Create account", featured: false,
  },
  {
    name: "Starter", price: "₹799", cadence: "per month", summary: "For a founder or privacy lead.",
    features: ["20 scans each month", "Website privacy evidence summary", "Bring your own provider keys", "Time-limited plan access by promo code"],
    button: "Planned plan", featured: true,
  },
  {
    name: "Pro", price: "₹1,999", cadence: "per month", summary: "For consultants reviewing multiple sites.",
    features: ["100 scans each month", "Website privacy evidence summary", "Bring your own provider keys", "Time-limited plan access by promo code"],
    button: "Planned plan", featured: false,
  },
];

const policyPacks = [
  { name: "Notice starter", price: "₹799", text: "One-time · Draft a website privacy notice from your business details." },
  { name: "Business notice", price: "₹1,999", text: "One-time · Notice, data inventory worksheet, and implementation checklist." },
  { name: "Multi-site pack", price: "₹3,499", text: "One-time · Adapted drafts for up to three business websites." },
];

function PricingPage() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/80">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4">
          <div className="flex items-center gap-5"><Link to="/" className="flex items-center gap-2 font-display text-lg font-bold"><img src="/brand-mark.svg" alt="" className="size-8" />Clear<span className="-ml-2 text-primary">Data</span></Link><Link to="/account" className="text-sm text-primary hover:underline">Account</Link><Link to="/privacy" className="text-sm text-primary hover:underline">Privacy notice</Link></div>
          <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Back to scanner</Link>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-5 pb-16 pt-14">
        <div className="mx-auto max-w-2xl text-center">
          <p className="font-mono text-xs uppercase tracking-[0.24em] text-primary">Clear, proposed pricing</p>
          <h1 className="mt-4 font-display text-4xl font-bold tracking-tight sm:text-5xl">Start with a scan. Upgrade when you need more.</h1>
          <p className="mt-4 text-muted-foreground">Plans are designed around the number of websites and scans you need. Choose the option that fits your work.</p>
          <div className="mt-6 inline-flex items-center gap-2 rounded-full border border-warn/40 bg-warn/10 px-4 py-2 text-left text-xs text-foreground"><Clock3 className="size-4 shrink-0 text-warn" />Pricing preview only. Accounts, plan limits, paid features, and checkout are not active.</div>
        </div>

        <div className="mx-auto mt-10 grid max-w-5xl gap-5 lg:grid-cols-3">
          {plans.map((plan) => (
            <article key={plan.name} className={`relative flex flex-col rounded-2xl border bg-card p-6 shadow-sm ${plan.featured ? "border-primary ring-2 ring-primary/20" : "border-border"}`}>
              {plan.featured && <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-primary px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-primary-foreground">Popular</span>}
              <h2 className="font-display text-xl font-semibold">{plan.name}</h2>
              <p className="mt-1 min-h-10 text-sm text-muted-foreground">{plan.summary}</p>
              <div className="mt-5 flex items-baseline gap-2"><span className="font-display text-4xl font-bold">{plan.price}</span><span className="text-sm text-muted-foreground">{plan.cadence}</span></div>
              <p className="mt-1 text-xs text-muted-foreground">Proposed price · taxes, if applicable, extra</p>
              <ul className="mt-6 flex-1 space-y-3 border-t border-border pt-5 text-sm">
                {plan.features.map((feature) => <li key={feature} className="flex gap-2"><Check className="size-4 shrink-0 text-primary" /><span>{feature}</span></li>)}
              </ul>
              <Button asChild variant={plan.featured ? "default" : "outline"} className="mt-7 w-full" disabled={plan.name !== "Free"}>
                <Link to="/account">{plan.button}{plan.name === "Free" && <ArrowRight className="ml-2 size-4" />}</Link>
              </Button>
              {plan.name !== "Free" && <p className="mt-2 text-center text-xs text-muted-foreground">This plan cannot be purchased yet.</p>}
            </article>
          ))}
        </div>

        <div className="mx-auto mt-16 max-w-5xl">
          <div className="mx-auto max-w-2xl text-center">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-primary">One-time options</p>
            <h2 className="mt-3 font-display text-3xl font-bold">Need a privacy notice draft?</h2>
            <p className="mt-3 text-sm text-muted-foreground">Proposed fixed-price packages for teams that need help preparing website privacy materials.</p>
          </div>
          <div className="mt-7 grid gap-4 md:grid-cols-3">
            {policyPacks.map((pack) => <article key={pack.name} className="rounded-xl border border-border bg-card p-5"><div className="flex items-start justify-between gap-3"><h3 className="font-semibold">{pack.name}</h3><span className="font-display text-2xl font-bold">{pack.price}</span></div><p className="mt-3 text-sm leading-6 text-muted-foreground">{pack.text}</p><Button variant="outline" className="mt-5 w-full" disabled>Coming later</Button></article>)}
          </div>
        </div>

        <section className="mx-auto mt-12 max-w-5xl rounded-2xl border border-border bg-secondary/40 p-6 sm:p-8">
          <div className="flex gap-3"><ShieldCheck className="mt-1 size-5 shrink-0 text-primary" /><div><h2 className="font-semibold">What your scan plan includes</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">ClearData reviews publicly visible website pages and reports signals that may need attention. A scan is an automated assessment, not a legal opinion or a certification of compliance. Provider usage may require your own Firecrawl and AI provider accounts.</p></div></div>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5"><p className="text-sm text-muted-foreground"><Sparkles className="mr-1 inline size-4 text-primary" />Prices are proposed; paid checkout is not active. Promo codes grant temporary scan limits.</p><Link to="/account" className="text-sm font-medium text-primary hover:underline">Sign in or create account <ArrowRight className="ml-1 inline size-4" /></Link></div>
        </section>
      </section>
    </main>
  );
}
