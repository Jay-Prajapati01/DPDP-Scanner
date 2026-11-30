import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Cookie, Loader2, Settings2, ShieldCheck, X } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { clearCookieConsentFn, getCookieConsentFn, saveCookieConsentFn } from "@backend/lib/cookie-consent.functions";
import { Button } from "@frontend/components/ui/button";

type Choice = "accept_all" | "reject_optional" | "custom";
type Consent = { choice: Choice; analytics: boolean; advertising: boolean; updatedAt: number };

export function CookieConsentBanner() {
  const readConsent = useServerFn(getCookieConsentFn);
  const saveConsent = useServerFn(saveCookieConsentFn);
  const clearConsent = useServerFn(clearCookieConsentFn);
  const [loaded, setLoaded] = useState(false);
  const [consent, setConsent] = useState<Consent | null>(null);
  const [settings, setSettings] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [advertising, setAdvertising] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void readConsent().then((result) => {
      if (!active) return;
      if (result.ok && result.data) {
        setConsent(result.data);
        setAnalytics(result.data.analytics);
        setAdvertising(result.data.advertising);
      }
      setLoaded(true);
    }).catch(() => { if (active) setLoaded(true); });
    const openSettings = () => setSettings(true);
    window.addEventListener("quickdpdp:open-cookie-settings", openSettings);
    return () => { active = false; window.removeEventListener("quickdpdp:open-cookie-settings", openSettings); };
  }, [readConsent]);

  const save = async (choice: Choice, allowAnalytics: boolean, allowAdvertising: boolean) => {
    setBusy(true); setError("");
    try {
      const result = await saveConsent({ data: { choice, analytics: allowAnalytics, advertising: allowAdvertising } });
      if (result.ok) {
        setConsent(result.data);
        setAnalytics(result.data.analytics);
        setAdvertising(result.data.advertising);
        setSettings(false);
      } else setError(result.error);
    } catch { setError("Cookie preferences could not be saved to Supabase. Please try again."); }
    finally { setBusy(false); }
  };

  const clear = async () => {
    setBusy(true); setError("");
    try {
      const result = await clearConsent();
      if (!result.ok) { setError(result.error); return; }
      setConsent(null); setAnalytics(false); setAdvertising(false); setSettings(false);
    } catch { setError("The saved cookie choice could not be cleared."); }
    finally { setBusy(false); }
  };

  if (!loaded || (consent && !settings)) return null;

  return <>
    {!consent && <section aria-label="Cookie notice" className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-card/95 p-4 shadow-[0_-12px_40px_rgba(15,23,42,0.16)] backdrop-blur sm:p-5">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-3xl">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold"><Cookie className="size-5 text-primary"/>We care about your privacy</h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">QuickDPDP uses essential cookies for secure sign-in, Google authentication and remembering this choice. We currently load no analytics or advertising cookies. Your optional choices are saved, but do not turn on any optional service. See our <Link to="/cookies" className="font-medium text-primary underline">Cookie policy</Link>.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
          <Button disabled={busy} onClick={() => void save("accept_all", true, true)}>{busy ? <Loader2 className="animate-spin"/> : null}Accept all</Button>
          <Button variant="outline" disabled={busy} onClick={() => void save("reject_optional", false, false)}>Reject optional</Button>
          <Button variant="ghost" disabled={busy} onClick={() => setSettings(true)}><Settings2/>Cookie settings</Button>
        </div>
      </div>
      {error && <p role="alert" className="mx-auto mt-3 max-w-7xl text-sm text-fail">{error}</p>}
    </section>}
    {settings && <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setSettings(false); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="cookie-settings-title" className="max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-border bg-card p-6 shadow-2xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3"><div><p className="flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-primary"><ShieldCheck className="size-4"/>Your choices</p><h2 id="cookie-settings-title" className="mt-2 font-display text-2xl font-bold">Cookie settings</h2></div><Button variant="ghost" size="icon" aria-label="Close cookie settings" onClick={() => setSettings(false)}><X/></Button></div>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">Essential cookies are always active because account sign-in and security depend on them. QuickDPDP currently has no analytics or advertising scripts. Your choices are saved in Supabase, but they do not enable an optional service. If QuickDPDP adds one later, it must explain that service and ask for a fresh choice before loading it.</p>
        <div className="mt-5 divide-y divide-border rounded-xl border border-border">
          <div className="flex items-center justify-between gap-4 p-4"><div><h3 className="font-semibold">Essential</h3><p className="mt-1 text-xs text-muted-foreground">Sign-in, OAuth security, and storing this preference</p></div><span className="text-xs font-semibold text-primary">Always on</span></div>
          <label className="flex cursor-pointer items-center justify-between gap-4 p-4"><span><span className="block font-semibold">Analytics</span><span className="mt-1 block text-xs text-muted-foreground">Not currently used or loaded by QuickDPDP.</span></span><input type="checkbox" className="size-4 accent-primary" checked={analytics} onChange={(event) => setAnalytics(event.target.checked)}/></label>
          <label className="flex cursor-pointer items-center justify-between gap-4 p-4"><span><span className="block font-semibold">Advertising</span><span className="mt-1 block text-xs text-muted-foreground">Not currently used or loaded by QuickDPDP.</span></span><input type="checkbox" className="size-4 accent-primary" checked={advertising} onChange={(event) => setAdvertising(event.target.checked)}/></label>
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-fail">{error}</p>}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2"><Button variant="ghost" size="sm" disabled={busy || !consent} onClick={() => void clear()}>Forget saved choice</Button><div className="flex gap-2"><Button variant="outline" disabled={busy} onClick={() => void save("reject_optional", false, false)}>Reject optional</Button><Button disabled={busy} onClick={() => void save(analytics || advertising ? "custom" : "reject_optional", analytics, advertising)}>{busy ? <Loader2 className="animate-spin"/> : null}Save my choices</Button></div></div>
      </section>
    </div>}
  </>;
}
