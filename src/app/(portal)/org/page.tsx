import { Messages, type SP } from "@/components/ui";
import { requireOrg } from "@/server/http/session";
import { allowedApps } from "@/server/account/orgs";
import { listApps } from "@/server/account/registry";
import { launcherExtras } from "@/server/account/launcher";

export const metadata = { title: "Your apps" };

export default async function OrgHome({ searchParams }: { searchParams: SP }) {
  const { s, current } = await requireOrg();
  const sp = await searchParams;
  const allowed = await allowedApps(s.user.id, current.org.id);
  const apps = (await listApps()).filter((a) => a.active);
  const extras = await launcherExtras(current.org.id);
  // Apps the person can open come first, then apps with plans to see, then the rest.
  const rank = (id: string) => (extras[id]?.open !== false && allowed.includes(id) ? 0 : extras[id]?.cta ? 1 : 2);
  apps.sort((a, b) => rank(a.appId) - rank(b.appId) || a.name.localeCompare(b.name));
  return (
    <>
      <Messages sp={sp} />
      <p className="eyebrow">{current.org.tradeName ?? current.org.registeredName}</p>
      <h1 className="mt-1 text-3xl font-bold">Your apps</h1>
      <p className="muted mt-1">You are {current.role === "OWNER" ? "an Owner" : current.role === "ADMIN" ? "an Admin" : current.role === "BILLING" ? "the Billing Contact" : "a Member"} of this organization. One Sentire Account opens every app below.</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {apps.map((a) => {
          const ok = allowed.includes(a.appId);
          const state = extras[a.appId];
          const label = state?.label ?? (ok ? "You have access." : "You don't have access.");
          const tone = /active/i.test(label) ? "pill-ok" : /setting up|read-only/i.test(label) ? "pill-warn" : "pill-idle";
          const short = /active/i.test(label) ? "Active" : /setting up/i.test(label) ? "Setting up" : /read-only/i.test(label) ? "Read-only" : /not subscribed/i.test(label) ? "Not subscribed" : /^free plan/i.test(label) ? "Free" : /not yet/i.test(label) ? "Coming" : ok ? "Access" : "No access";
          return (
            <div key={a.appId} className="card flex flex-col">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-xl bg-ink font-display text-lg font-bold text-mint">{a.name.replace(/^Sentire /, "")[0]}</span>
                  <div>
                    <h2 className="text-base font-semibold leading-tight">{a.name}</h2>
                    <p className="muted mt-0.5 text-sm">{label}</p>
                  </div>
                </div>
                <span className={`badge ${tone}`}>{short}</span>
              </div>
              <div className="mt-auto pt-5">
                {ok && state?.open !== false ? (
                  <div className="flex gap-2">
                    <a className="btn flex-1" href={state?.url ?? a.baseUrl}>Open</a>
                    {state?.cta ? <a className="btn-gold flex-1" href={state.cta.href}>{state.cta.label}</a> : null}
                  </div>
                ) : state?.cta ? (
                  <a className="btn-gold w-full" href={state.cta.href}>{state.cta.label}</a>
                ) : (
                  <span className="muted block text-center text-sm">{/not yet/i.test(label) ? "We will announce it here" : /^free plan/i.test(label) ? "Opens here once it is connected to Sentire Cloud" : "Ask your Owner for access"}</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
