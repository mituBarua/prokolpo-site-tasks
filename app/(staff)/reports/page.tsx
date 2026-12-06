import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { addDays, bdToday, fmtDay } from "@/lib/util";
import StaffShell from "@/components/StaffShell";
import { Chip, Empty } from "@/components/ui";
import ReportCard, { loadReports } from "@/components/ReportCard";
import { checkAll } from "../actions";

type Search = Promise<{ d?: string; f?: string; site?: string }>;

export default async function ReportsPage({ searchParams }: { searchParams: Search }) {
  const me = await requireStaff();
  const sp = await searchParams;
  const sb = await supabaseServer();
  const today = bdToday();
  const d = sp.d && /^\d{4}-\d{2}-\d{2}$/.test(sp.d) ? sp.d : today;
  const f = sp.f ?? "all";

  const all = await loadReports(sb, { date: d, siteId: sp.site });
  const { data: sites } = sp.site
    ? await sb.from("projects").select("id, name").eq("id", sp.site)
    : await sb.from("projects").select("id, name").eq("is_active", true).order("name");
  const sentIds = new Set(all.map((r) => r.projectId));
  const missing = (sites ?? []).filter((s) => !sentIds.has(s.id));
  const shown = all.filter((r) => f === "all" || (f === "unchecked" ? !r.checked : r.hasProblem));
  const unchecked = all.filter((r) => !r.checked);

  const url = (o: { d?: string; f?: string }) => {
    const p = new URLSearchParams();
    p.set("d", o.d ?? d); p.set("f", o.f ?? f);
    if (sp.site) p.set("site", sp.site);
    return `/reports?${p}`;
  };
  const back = url({});

  return (
    <StaffShell me={me} active="/reports">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-[26px] font-bold">{sp.site && sites?.[0] ? `Reports · ${sites[0].name}` : "All reports"}</h1>
        <div className="flex items-center bg-white border border-field rounded-xl">
          <Link href={url({ d: addDays(d, -1) })} aria-label="Previous day" className="w-11 h-11 grid place-items-center text-lg">‹</Link>
          <span className="px-2 font-semibold">{d === today ? "Today · " : ""}{fmtDay(d)}</span>
          {d < today ? <Link href={url({ d: addDays(d, 1) })} aria-label="Next day" className="w-11 h-11 grid place-items-center text-lg">›</Link> : <span className="w-11" />}
        </div>
        {sp.site && <Link href={`/reports?d=${d}`} className="text-sm text-brand font-semibold">Show all sites</Link>}
        {unchecked.length > 0 && (
          <form action={checkAll} className="ml-auto">
            {unchecked.map((r) => <input key={r.id} type="hidden" name="report_id" value={r.id} />)}
            <input type="hidden" name="back" value={back} />
            <button className="btn btn-outline">Mark all as checked ({unchecked.length})</button>
          </form>
        )}
      </div>

      {missing.length > 0 && (
        <p className="rounded-xl bg-warn-bg text-warn px-4 py-3 text-sm">
          <b>{missing.length} site{missing.length === 1 ? " has" : "s have"} not sent a report:</b>{" "}
          {missing.map((s, i) => <span key={s.id}>{i ? ", " : ""}<Link href={`/sites/${s.id}`} className="underline">{s.name}</Link></span>)}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Chip href={url({ f: "all" })} active={f === "all"}>All ({all.length})</Chip>
        <Chip href={url({ f: "unchecked" })} active={f === "unchecked"}>Not checked ({unchecked.length})</Chip>
        <Chip href={url({ f: "problem" })} active={f === "problem"}>Has a problem ({all.filter((r) => r.hasProblem).length})</Chip>
      </div>

      {shown.length === 0 ? <div className="card"><Empty>No reports here.</Empty></div> : (
        <div className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(min(100%,360px),1fr))]">
          {shown.map((r) => <ReportCard key={r.id} r={r} back={back} />)}
        </div>
      )}
    </StaffShell>
  );
}
