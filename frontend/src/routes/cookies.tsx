import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@frontend/components/ui/button";
import { Settings2 } from "lucide-react";

export const Route = createFileRoute("/cookies")({
  head: () => ({
    meta: [
      { title: "Cookie policy | QuickDPDP" },
      { name: "description", content: "Which cookies QuickDPDP uses and how to manage them." },
    ],
  }),
  component: CookiesPage,
});

const cookies = [
  { name: "quickdpdp_session", purpose: "Keeps you signed in to your QuickDPDP account. Existing sessions are migrated from the previous cookie name when next used.", duration: "Up to 30 days" },
  { name: "quickdpdp_google_state", purpose: "Verifies that the Google sign-in response belongs to your request.", duration: "Up to 5 minutes" },
  { name: "quickdpdp_notice_ack", purpose: "Carries the privacy notice version you acknowledged through Google sign-in.", duration: "Up to 5 minutes" },
  { name: "quickdpdp_consent_id", purpose: "A random HttpOnly identifier used to retrieve your optional cookie choices from Supabase; the preferences themselves are not stored in this cookie.", duration: "Up to 1 year; preference record is also deleted after 1 year" },
];

function CookiesPage() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 px-5 py-12">
      <Link to="/" className="text-sm font-medium text-primary underline">QuickDPDP home</Link>
      <div>
        <h1 className="font-display text-4xl font-bold">Cookie policy</h1>
        <p className="mt-3 leading-relaxed text-muted-foreground">QuickDPDP uses essential cookies for sign-in, Google OAuth security, and retrieving your saved cookie choices. No analytics or advertising scripts are currently loaded. Cookie choices are stored in Supabase; only a random HttpOnly lookup token is held in the browser.</p>
      </div>
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">QuickDPDP sign-in cookies</caption>
          <thead className="bg-muted text-foreground">
            <tr><th scope="col" className="px-4 py-3">Cookie</th><th scope="col" className="px-4 py-3">Purpose</th><th scope="col" className="px-4 py-3">Duration</th></tr>
          </thead>
          <tbody className="divide-y divide-border">
            {cookies.map(({ name, purpose, duration }) => (
              <tr key={name}><th scope="row" className="break-all px-4 py-3 font-mono text-xs font-medium">{name}</th><td className="px-4 py-3">{purpose}</td><td className="px-4 py-3">{duration}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <section className="space-y-3 text-sm leading-relaxed text-muted-foreground">
        <h2 className="font-display text-xl font-semibold text-foreground">Manage cookies</h2>
        <Button type="button" variant="outline" onClick={() => window.dispatchEvent(new Event("quickdpdp:open-cookie-settings"))}><Settings2/>Manage cookie preferences</Button>
        <p>Use the cookie settings control in the footer to change your optional preferences. You may also clear QuickDPDP cookies using your browser settings; doing so signs you out and causes the notice to appear again. Blocking essential cookies can prevent sign-in and access to saved reports.</p>
        <p>Google may use its own cookies when you choose Google sign-in. Cookie findings in scan reports describe the websites you submit.</p>
        <p>Essential cookies cannot be switched off in the settings because sign-in, OAuth security, and the cookie-choice control depend on them. Optional settings are saved in Supabase for up to one year. No optional-category scripts currently run; any future optional service must describe its purpose and request a fresh choice before loading. See how QuickDPDP handles account and scan data in the <Link to="/privacy" className="font-medium text-primary underline">privacy policy</Link>.</p>
      </section>
    </main>
  );
}
