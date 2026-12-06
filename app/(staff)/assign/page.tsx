import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import StaffShell from "@/components/StaffShell";
import AssignForm from "./AssignForm";
import { listSites } from "@/lib/pms";

export default async function AssignPage({ searchParams }: { searchParams: Promise<{ site?: string; error?: string }> }) {
  const me = await requireStaff();
  const sp = await searchParams;
  const sb = await supabaseServer();
  const [sites, { data: engineers }] = await Promise.all([
    listSites(),
    sb.from("profiles").select("id, full_name").eq("role", "engineer").eq("active", true).order("full_name"),
  ]);
  const count = new Map<string, number>();
  sites.forEach((s) => s.engineer_id && count.set(s.engineer_id, (count.get(s.engineer_id) ?? 0) + 1));

  return (
    <StaffShell me={me} active="/assign">
      <div className="max-w-2xl w-full mx-auto flex flex-col gap-5">
        <div>
          <Link href="/dashboard" className="text-[13px] text-brand">← Back</Link>
          <h1 className="text-[26px] font-bold">Assign tasks</h1>
        </div>
        {sp.error && <p className="rounded-lg bg-warn-bg text-warn text-sm px-3 py-2" role="alert">{sp.error}</p>}
        {(engineers ?? []).length === 0 && (
          <p className="rounded-lg bg-half-bg text-half text-sm px-3 py-2">No site engineers yet. {me.role === "admin" ? <Link href="/team" className="underline font-semibold">Add them on the Team page</Link> : "Ask Pratik or Mitu to add them."}</p>
        )}
        <AssignForm sites={sites.map(({ id, name, engineer_id }) => ({ id, name, engineer_id }))} initialSite={sp.site}
          engineers={(engineers ?? []).map((e) => ({ ...e, sites: count.get(e.id) ?? 0 }))} />
      </div>
    </StaffShell>
  );
}
