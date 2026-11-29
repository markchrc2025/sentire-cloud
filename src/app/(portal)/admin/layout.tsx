import { NavLink } from "@/components/NavLink";
import { requireStaff } from "@/server/admin/staff";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const s = await requireStaff();
  return (
    <div>
      <div className="mb-6 rounded-2xl bg-ink-deep p-4 text-white">
        <div className="flex flex-wrap items-center justify-between gap-3 px-2">
          <div className="flex items-center gap-3">
            <strong className="font-display text-lg">Sentire staff</strong>
            <span className="badge bg-gold text-ink">Operators only</span>
          </div>
          <span className="text-xs text-[#bfd8d5]">{s.user.platformRole === "SUPPORT" ? "Support (read-only)" : "Platform Admin"} · every action is logged</span>
        </div>
        <nav className="mt-3 flex flex-wrap gap-1" aria-label="Staff">
          <NavLink dark href="/admin" exact>Overview</NavLink>
          <NavLink dark href="/admin/orgs">Organizations</NavLink>
          <NavLink dark href="/admin/withholdings">2307 queue</NavLink>
          <NavLink dark href="/admin/catalog">Catalog</NavLink>
          <NavLink dark href="/admin/apps">Apps</NavLink>
          <NavLink dark href="/admin/paywall">Paywall</NavLink>
          <NavLink dark href="/admin/audit">Audit log</NavLink>
          <NavLink dark href="/status">Status</NavLink>
        </nav>
      </div>
      {children}
    </div>
  );
}
