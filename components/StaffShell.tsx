import Link from "next/link";
import { Brand } from "./ui";
import { logout } from "@/app/login/actions";
import type { Me } from "@/lib/auth";

const NAV = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/reports", label: "Reports" },
  { href: "/mistri", label: "Mistri log" },
  { href: "/assign", label: "Assign tasks" },
];

export default function StaffShell({ me, active, children }: { me: Me; active: string; children: React.ReactNode }) {
  const nav = me.role === "admin" ? [...NAV, { href: "/team", label: "Team" }] : NAV;
  return (
    <div className="min-h-dvh">
      <header className="bg-white border-b border-line">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center gap-x-6 gap-y-2">
          <Link href="/dashboard"><Brand /></Link>
          <nav className="flex flex-wrap gap-1 text-sm order-3 sm:order-none w-full sm:w-auto">
            {nav.map((n) => (
              <Link key={n.href} href={n.href}
                className={`px-3.5 py-2.5 rounded-lg ${active === n.href ? "bg-brand-soft font-semibold text-ink" : "text-ink2 hover:bg-line2"}`}>
                {n.label}
              </Link>
            ))}
          </nav>
          <form action={logout} className="ml-auto flex items-center gap-3 text-sm text-ink2">
            <span>{me.full_name} · <span className="text-brand font-semibold capitalize">{me.role}</span></span>
            <button className="text-brand font-semibold px-2 py-2.5">Log out</button>
          </form>
        </div>
      </header>
      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 pb-12 flex flex-col gap-5">{children}</main>
    </div>
  );
}
