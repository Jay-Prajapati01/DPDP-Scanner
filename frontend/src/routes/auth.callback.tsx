import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { getUserErrorMessage } from "@frontend/lib/errors";
import { googleCompleteFn } from "@backend/lib/auth.functions";

export const Route = createFileRoute("/auth/callback")({
  validateSearch: (search: Record<string, unknown>) => ({
    code: typeof search.code === "string" ? search.code : "",
    state: typeof search.state === "string" ? search.state : "",
    error: typeof search.error === "string" ? search.error : "",
  }),
  head: () => ({ meta: [{ title: "Google sign-in | ClearData" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: GoogleCallback,
});

function GoogleCallback() {
  const { code, state, error: providerError } = Route.useSearch();
  const complete = useServerFn(googleCompleteFn);
  const navigate = useNavigate();
  const [message, setMessage] = useState("Completing Google sign-in…");
  const submitted = useRef(false);
  useEffect(() => {
    let active = true;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    if (providerError || !code || !state) {
      setMessage("Google sign-in was cancelled or could not be verified. Return to your account and try again.");
      return;
    }
    if (submitted.current) return;
    submitted.current = true;
    timeout = setTimeout(() => {
      if (active) setMessage("Google sign-in is taking too long. Check that Google’s authorized redirect URI matches this site, then try again.");
    }, 20000);
    void complete({ data: { code, state } }).then(async (result) => {
      if (!active) return;
      if (!result.ok) { setMessage(result.error); return; }
      setMessage("Sign-in complete. Opening your profile…");
      await navigate({ to: "/account", replace: true });
    }).catch((cause) => { if (active) setMessage(getUserErrorMessage(cause,"Google sign-in could not be completed. Check your connection and try again.")); })
      .finally(() => { if (timeout) clearTimeout(timeout); });
    return () => { active = false; if (timeout) clearTimeout(timeout); };
  }, [code, state, providerError, complete, navigate]);
  return <main className="grid min-h-screen place-items-center bg-background px-4 text-foreground"><section className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center"><img src="/brand-mark.svg" className="mx-auto size-12" alt=""/><h1 className="mt-4 font-display text-xl font-bold">Google sign-in</h1><p role="status" className="mt-2 text-sm text-muted-foreground">{message}</p><Link to="/account" className="mt-4 inline-block text-sm text-primary underline">Return to account</Link></section></main>;
}
