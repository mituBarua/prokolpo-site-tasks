import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { addDays, bdToday, fmtDay, weekStart } from "@/lib/util";
import StaffShell from "@/components/StaffShell";
import { Badge, Empty } from "@/components/ui";
import PrintButton from "@/components/PrintButton";
import { saveMistri } from "../actions";
import { labourerSiteIds, labourersByIds, listLabourers, listSites, siteNames } from "@/lib/pms";

type Search = Promise<{ w?: string; q?: string; m?: string; msg?: string; error?: string; new?: string }>;
type Row = { labourer_id: string; name: string; trade: string | null; days_worked: number; sites: string[] | null; all_checked: boolean };

export default async function MistriLog({ searchParams }: { searchParams: Search }) {
  const me = await requireStaff();
  const sp = await searchParams;
  const sb = await supabaseServer();
  const today = bdToday();
  const from = sp.w && /^\d{4}-\d{2}-\d{2}$/.test(sp.w) ? weekStart(sp.w) : weekStart(today);
  const to = addDays(from, 6);
  const isThisWeek = from === weekStart(today);

  const { data } = await sb.rpc("mistri_summary", { p_from: from, p_to: to });
  const q = (sp.q ?? "").toLowerCase();
  const rows = ((data ?? []) as Row[]).filter((r) => !q || r.name.toLowerCase().includes(q));

  const digits = (sp.q ?? "").replace(/\D/g, "");
  const allMistri = sp.q
    ? (await listLabourers()).filter((m) => m.name.toLowerCase().includes(q) || (digits && (m.phone ?? "").includes(digits))).slice(0, 20)
    : [];

  const selected = sp.m ? (await labourersByIds([sp.m]))[0] ?? null : null;
  const selectedSite = selected ? (await labourerSiteIds(selected.id))[0] ?? "" : "";
  const { data: days } = selected
    ? await sb.from("site_attendance")
        .select("day, work, report:daily_reports!inner(report_date, project_id, engineer:profiles!daily_reports_engineer_id_fkey(full_name))")
        .eq("labourer_id", selected.id).gte("report.report_date", from).lte("report.report_date", to)
    : { data: [] };
  const sites = selected || sp.new ? await listSites() : [];
  const one = <T,>(v: T | T[] | null | undefined) => (Array.isArray(v) ? v[0] : v ?? undefined);
  const dayNames = await siteNames((days ?? []).map((a) => one(a.report)?.project_id ?? "").filter(Boolean));
  const dayRows = (days ?? [])
    .map((a) => { const r = one(a.report); return { date: r?.report_date ?? "", site: dayNames.get(r?.project_id ?? "") ?? "", eng: one(r?.engineer)?.full_name ?? "", day: a.day, work: a.work }; })
    .sort((a, b) => b.date.localeCompare(a.date));

  const link = (o: { w?: string; m?: string | null }) => {
    const p = new URLSearchParams();
    p.set("w", o.w ?? from);
    if (sp.q) p.set("q", sp.q);
    const m = o.m === undefined ? sp.m : o.m;
    if (m) p.set("m", m);
    return `/mistri?${p}`;
  };

  return (
    <StaffShell me={me} active="/mistri">
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <h1 className="text-[26px] font-bold">Mistri log</h1>
          <p className="text-sm text-ink2">Check this, then pay in the PMS. Full day = 1, half day = 0.5.</p>
        </div>
        <div className="ml-auto flex gap-2 print:hidden">
          <Link href="/mistri?new=1#edit" className="btn btn-plain">+ Add mistri</Link>
          <PrintButton />
        </div>
      </div>
      {sp.msg && <p className="rounded-lg bg-ok-bg text-ok text-sm font-semibold px-3 py-2">{sp.msg}</p>}
      {sp.error && <p className="rounded-lg bg-warn-bg text-warn text-sm px-3 py-2">{sp.error}</p>}

      <div className="flex flex-wrap gap-3 items-center print:hidden">
        <div className="flex items-center bg-white border border-field rounded-xl">
          <Link href={link({ w: addDays(from, -7) })} aria-label="Previous week" className="w-11 h-11 grid place-items-center text-lg">‹</Link>
          <span className="px-2 font-semibold">{isThisWeek ? "This week · " : ""}{fmtDay(from)} – {fmtDay(to)}</span>
          {!isThisWeek ? <Link href={link({ w: addDays(from, 7) })} aria-label="Next week" className="w-11 h-11 grid place-items-center text-lg">›</Link> : <span className="w-11" />}
        </div>
        <form className="flex-[1_1_260px]">
          <input type="hidden" name="w" value={from} />
          <input name="q" defaultValue={sp.q} placeholder="Search mistri by name or phone" aria-label="Search mistri" className="input text-sm" />
        </form>
      </div>

      {sp.q && (allMistri ?? []).length > 0 && (
        <div className="flex flex-wrap gap-1.5 print:hidden">
          {allMistri.map((m) => (
            <Link key={m.id} href={link({ m: m.id })} className="min-h-11 inline-flex items-center px-3 rounded-full border border-field bg-white text-[13px]">{m.name}{m.trade ? ` (${m.trade})` : ""}{m.phone ? ` · ${m.phone}` : ""}</Link>
          ))}
        </div>
      )}

      <section className="flex flex-col gap-2.5">
        <h2 className="text-base font-bold">{fmtDay(from)} – {fmtDay(to)}</h2>
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse text-sm">
            <thead><tr className="text-xs text-muted text-left">
              <th className="font-medium px-4 py-2.5 border-b border-line">Mistri</th>
              <th className="font-medium px-3 py-2.5 border-b border-line">Days worked</th>
              <th className="font-medium px-3 py-2.5 border-b border-line">Sites</th>
              <th className="font-medium px-4 py-2.5 border-b border-line">Reports checked?</th>
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.labourer_id} className={`border-b border-line2 last:border-0 ${sp.m === r.labourer_id ? "bg-brand-tint" : ""}`}>
                  <td className="px-4 py-3"><Link href={link({ m: r.labourer_id })} className="font-semibold text-ink hover:text-brand">{r.name}</Link> <span className="text-muted">· {r.trade ?? "—"}</span></td>
                  <td className="px-3 py-3 font-bold">{Number(r.days_worked)}</td>
                  <td className="px-3 py-3 text-ink2">{(r.sites ?? []).join(", ")}</td>
                  <td className="px-4 py-3"><Badge tone={r.all_checked ? "ok" : "warn"}>{r.all_checked ? "Yes" : "Not yet"}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <Empty>No mistri worked in this week{q ? " with that name" : ""}.</Empty>}
        </div>
      </section>

      {selected && (
        <section className="flex flex-col gap-2.5">
          <div className="flex items-baseline gap-3">
            <h2 className="text-base font-bold">{selected.name} · day by day</h2>
            <Link href={link({ m: null })} className="text-sm text-brand font-semibold print:hidden">Close</Link>
          </div>
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse text-sm">
              <thead><tr className="text-xs text-muted text-left">
                <th className="font-medium px-4 py-2.5 border-b border-line">Date</th>
                <th className="font-medium px-3 py-2.5 border-b border-line">Site</th>
                <th className="font-medium px-3 py-2.5 border-b border-line">Work done</th>
                <th className="font-medium px-4 py-2.5 border-b border-line">Day</th>
              </tr></thead>
              <tbody>
                {dayRows.map((r, i) => (
                  <tr key={i} className="border-b border-line2 last:border-0">
                    <td className="px-4 py-3 whitespace-nowrap">{fmtDay(r.date)}</td>
                    <td className="px-3 py-3">{r.site} <span className="text-xs text-muted">· {r.eng}</span></td>
                    <td className="px-3 py-3">{r.work ?? "—"}</td>
                    <td className="px-4 py-3 font-semibold capitalize">{r.day}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {dayRows.length === 0 && <Empty>No work recorded this week.</Empty>}
          </div>
        </section>
      )}

      {(selected || sp.new) && (
        <section id="edit" className="card p-5 flex flex-col gap-3 max-w-xl print:hidden">
          <h2 className="text-base font-bold">{selected ? `Edit ${selected.name}` : "Add mistri"}</h2>
          {selected && !selected.verified && <p className="text-sm text-warn">Added from site by an engineer. Check the details; saving confirms them.</p>}
          <form action={saveMistri} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="mistri_id" value={selected?.id ?? ""} />
            <input type="hidden" name="back" value={selected ? link({}) : "/mistri"} />
            <label className="label">Name<input name="name" defaultValue={selected?.name ?? ""} required className="input font-normal" /></label>
            <label className="label">Phone<input name="phone" type="tel" defaultValue={selected?.phone ?? ""} className="input font-normal" /></label>
            <label className="label">Type<input name="trade" defaultValue={selected?.trade ?? ""} placeholder="kath, rong, tiles, helper…" className="input font-normal" /></label>
            <label className="label">Working at site
              <select name="current_project_id" defaultValue={selectedSite} className="input font-normal">
                <option value="">— none —</option>
                {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-2">
              <input type="checkbox" name="is_active" defaultChecked className="w-5 h-5 accent-brand" /> Still working with us
            </label>
            <button className="btn sm:col-span-2">Save</button>
          </form>
        </section>
      )}
    </StaffShell>
  );
}
