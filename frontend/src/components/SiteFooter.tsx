import { Link } from "@tanstack/react-router";
import { operatorName, privacyEmail, supportEmail } from "@frontend/lib/site-contact";
import { Settings2 } from "lucide-react";

const sections = [
  { label: "Product", links: [
    ["/scanner", "Website scanner"], ["/history", "Scan history"],
    ["/reports", "Create detailed report"], ["/saved-reports", "Saved reports"],
    ["/settings", "Provider settings"], ["/pricing", "Pricing"],
  ] },
  { label: "Legal and privacy", links: [
    ["/privacy", "Privacy policy and rights"], ["/terms", "Terms of use"], ["/cookies", "Cookie policy"],
  ] },
] as const;

const linkStyle = "underline-offset-4 hover:text-foreground hover:underline focus-visible:underline";

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-card text-sm text-muted-foreground">
      <div className="mx-auto max-w-7xl px-5 py-9">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1.35fr]">
          <div>
            <Link to="/" className="inline-flex items-center gap-2 font-display text-lg font-bold text-foreground">
              <img src="/brand-mark.svg" alt="" width="32" height="32" />
              <span>Quick<span className="text-primary">DPDP</span></span>
            </Link>
            <p className="mt-3 max-w-xs leading-relaxed">Scan public websites for privacy evidence, review findings, and reopen saved reports.</p>
          </div>
          {sections.map(({ label, links }) => (
            <nav key={label} aria-label={label}>
              <h2 className="font-semibold text-foreground">{label}</h2>
              <ul className="mt-3 space-y-2">
                {links.map(([to, title]) => <li key={to}><Link to={to} className={linkStyle}>{title}</Link></li>)}
              </ul>
            </nav>
          ))}
          <div>
            <h2 className="font-semibold text-foreground">Contact and account</h2>
            <ul className="mt-3 space-y-2">
              <li><Link to="/account" className={linkStyle}>Manage your account</Link></li>
              <li><button type="button" className={`${linkStyle} inline-flex items-center gap-1`} onClick={() => window.dispatchEvent(new Event("quickdpdp:open-cookie-settings"))}><Settings2 className="size-3.5"/>Cookie settings</button></li>
              {operatorName && <li>Operated by {operatorName}</li>}
              {supportEmail && supportEmail !== privacyEmail && (
                <li>Support <a className={`block break-all ${linkStyle}`} href={`mailto:${supportEmail}`}>{supportEmail}</a></li>
              )}
              <li>{privacyEmail ? (
                <>Privacy and grievances <a className={`block break-all ${linkStyle}`} href={`mailto:${privacyEmail}`}>{privacyEmail}</a></>
              ) : <Link to="/privacy" className={linkStyle}>Privacy requests and grievances</Link>}</li>
            </ul>
          </div>
        </div>
        <p className="mt-8 border-t border-border pt-4 text-xs">QuickDPDP provides automated website evidence for review. Scan results do not certify legal compliance.</p>
      </div>
    </footer>
  );
}
