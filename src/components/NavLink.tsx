"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** A menu link that marks itself as the current page. `exact` matches only the path itself. */
export function NavLink({ href, children, exact, dark }: { href: string; children: React.ReactNode; exact?: boolean; dark?: boolean }) {
  const path = usePathname();
  const on = exact ? path === href : path === href || path.startsWith(href + "/");
  return (
    <Link href={href} className={dark ? "navlink-dark" : "navlink"} aria-current={on ? "page" : undefined}>
      {children}
    </Link>
  );
}
