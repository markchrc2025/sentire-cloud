import Link from "next/link";
import { Brand } from "@/components/Brand";
import { NavLink } from "@/components/NavLink";
import { currentSession } from "@/server/http/session";
import { myOrganizations } from "@/server/account/orgs";
import { signOutAction } from "../(auth)/actions";
import { switchOrgAction } from "./portal-actions";

const ROLE: Record<string, string> = { OWNER: "Owner", ADMIN: "Admin", BILLING: "Billing", MEMBER: "Member" };

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const s = await currentSession();
  const orgs = s ? await myOrganizations(s.user.id) : [];
  const current = orgs.find((o) => o.org.id === s?.session.currentOrganizationId) ?? orgs[0];
  const isStaff = s && s.user.platformRole !== "NONE";
  return (
    <div className="flex min-h-screen flex-wrap">
      <aside className="flex w-full flex-col gap-1 border-b border-line bg-surface p-4 lg:w-64 lg:border-b-0 lg:border-r">
        <div className="px-1 pb-3 pt-1"><Brand href={s ? "/org" : "/"} /></div>
        {s ? (
          <>
            <div className="mb-2 rounded-xl border border-line p-3">
              <p className="muted text-xs">Organization</p>
              {orgs.length > 1 ? (
                <form action={switchOrgAction} className="mt-1 flex items-center gap-2">
                  <select name="organizationId" defaultValue={current?.org.id} className="input py-1.5" aria-label="Organization">
                    {orgs.map((o) => (
                      <option key={o.org.id} value={o.org.id}>{o.org.tradeName ?? o.org.registeredName}</option>
                    ))}
                  </select>
                  <button className="btn-secondary min-h-9 px-3 py-1">Switch</button>
                </form>
              ) : (
                <p className="text-sm font-bold">{current ? current.org.tradeName ?? current.org.registeredName : "No organization yet"}</p>
              )}
              {current ? <p className="muted mt-1 text-xs">Your role: {ROLE[current.role] ?? current.role}</p> : null}
            </div>
            <nav className="flex flex-col gap-0.5" aria-label="Main">
              <p className="muted px-3 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wider">Home</p>
              <NavLink href="/org" exact>Apps</NavLink>
              <p className="muted px-3 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wider">Organization</p>
              <NavLink href="/org/members">Members</NavLink>
              <NavLink href="/org/requests">Requests</NavLink>
              <NavLink href="/org/settings">Organization</NavLink>
              <p className="muted px-3 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wider">Billing and payments</p>
              <NavLink href="/org/billing">Billing</NavLink>
              <p className="muted px-3 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wider">You</p>
              <NavLink href="/account" exact>My account</NavLink>
              <NavLink href="/account/security">Security</NavLink>
              {isStaff ? (
                <>
                  <p className="muted px-3 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wider">Sentire staff</p>
                  <NavLink href="/admin">Admin</NavLink>
                </>
              ) : null}
            </nav>
            <div className="mt-auto flex items-center justify-between gap-2 border-t border-line px-1 pt-3 text-sm">
              <Link href="/account" className="truncate font-medium no-underline">{s.user.name}</Link>
              <form action={signOutAction}><button className="muted underline">Sign out</button></form>
            </div>
          </>
        ) : null}
      </aside>
      <main className="min-w-0 flex-1 basis-[560px] px-6 py-8 lg:px-10">
        <div className="mx-auto max-w-5xl">{children}</div>
      </main>
    </div>
  );
}
