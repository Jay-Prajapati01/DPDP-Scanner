import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/cookies")({
  head: () => ({
    meta: [
      { title: "Cookie policy | ClearData" },
      { name: "description", content: "Which cookies ClearData uses and how to manage them." },
    ],
  }),
  component: CookiesPage,
});

const cookies = [
  { name: "cleardata_session", purpose: "Keeps you signed in to your ClearData account.", duration: "Up to 30 days" },
  { name: "cleardata_google_state", purpose: "Verifies that the Google sign-in response belongs to your request.", duration: "Up to 5 minutes" },
  { name: "cleardata_notice_ack", purpose: "Carries the privacy notice version you acknowledged through Google sign-in.", duration: "Up to 5 minutes" },
];

function CookiesPage() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 px-5 py-12">
      <Link to="/" className="text-sm font-medium text-primary underline">ClearData home</Link>
      <div>
        <h1 className="font-display text-4xl font-bold">Cookie policy</h1>
        <p className="mt-3 leading-relaxed text-muted-foreground">ClearData uses essential cookies for sign-in and account security. The app uses no advertising or analytics cookies.</p>
      </div>
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">ClearData sign-in cookies</caption>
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
        <p>Sign out from your account to remove the session cookie, or clear ClearData cookies using your browser settings. Blocking these cookies can prevent sign-in and access to saved reports.</p>
        <p>Google may use its own cookies when you choose Google sign-in. Cookie findings in scan reports describe the websites you submit.</p>
        <p>See how ClearData handles account and scan data in the <Link to="/privacy" className="font-medium text-primary underline">privacy policy</Link>.</p>
      </section>
    </main>
  );
}
