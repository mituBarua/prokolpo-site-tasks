import Link from "next/link";
import { notFound } from "next/navigation";
import { requireEngineer } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { bdToday, fmtDay } from "@/lib/util";
import { Empty } from "@/components/ui";
import EngineerNav from "@/components/EngineerNav";
import { addMistri, sendReport } from "../../actions";

type Search = Promise<{ add?: string | string[]; error?: string }>;
type Mistri = { id: string; name: string; trade: string | null };

const DAY_OPTS = [
  { v: "full", label: "Full", on: "peer-checked:bg-brand peer-checked:border-brand peer-checked:text-white" },
  { v: "half", label: "Half", on: "peer-checked:bg-half-bg peer-checked:border-[#C9A25C] peer-checked:text-half" },
  { v: "absent", label: "Absent", on: "peer-checked:bg-warn-bg peer-checked:border-warn peer-checked:text-warn" },
];

export default async function ReportPage({ params, searchParams }: { params: Promise<{ siteId: string }>; searchParams: Search }) {
  const me = await requireEngineer();
  const { siteId } = await params;
  const sp = await searchParams;
  const sb = await supabaseServer();
  const today = bdToday();

  const { data: site } = await sb.from("projects").select("id, name").eq("id", siteId).eq("engineer_id", me.id).maybeSingle();
  if (!site) notFound();

  const { data: report } = await sb.from("daily_reports").select("id, left_or_problem, checked_at")
    .eq("project_id", siteId).eq("report_date", today).maybeSingle();

  // Today's task updates
  const { data: tasks } = await sb.from("tasks").select("id, title, status, completed_at").eq("project_id", siteId).order("created_at");
  const openTasks = (tasks ?? []).filter((t) => t.status !== "done" || (t.completed_at && t.completed_at.slice(0, 10) >= today));
  const { data: ups } = openTasks.length
    ? await sb.from("task_updates").select("task_id, progress, note, problem, created_at")
        .in("task_id", openTasks.map((t) => t.id)).eq("update_date", today).order("created_at")
    : { data: [] as { task_id: string; progress: number; note: string | null; problem: string | null; created_at: string }[] };
  const lastUp = new Map<string, { progress: number; note: string | null; problem: string | null }>();
  (ups ?? []).forEach((u) => lastUp.set(u.task_id, u));

  // Mistri: this site's mistri + anyone already on today's report + anyone added just now
  const { data: siteMistri } = await sb.from("mistri").select("id, name, trade").eq("current_project_id", siteId).eq("is_active", true).order("name");
  const { data: att } = report
    ? await sb.from("attendance").select("mistri_id, day, work, mistri:mistri(id, name, trade)").eq("report_id", report.id)
    : { data: [] as { mistri_id: string; day: string; work: string | null; mistri: Mistri | Mistri[] | null }[] };
  const added = ([] as string[]).concat(sp.add ?? []);
  const { data: addedMistri } = added.length ? await sb.from("mistri").select("id, name, trade").in("id", added) : { data: [] as Mistri[] };

  const list = new Map<string, Mistri>();
  (siteMistri ?? []).forEach((m) => list.set(m.id, m));
  (att ?? []).forEach((a) => { const m = Array.isArray(a.mistri) ? a.mistri[0] : a.mistri; if (m) list.set(m.id, m); });
  (addedMistri ?? []).forEach((m) => list.set(m.id, m));
  const prev = new Map((att ?? []).map((a) => [a.mistri_id, a]));

  const { data: allMistri } = await sb.from("mistri").select("id, name, trade").eq("is_active", true).order("name");
  const others = (allMistri ?? []).filter((m) => !list.has(m.id));
  const locked = !!report?.checked_at;
  const addQuery = (id: string) => [...added, id].map((a) => `add=${a}`).join("&");

  return (
    <>
      <div className="px-4 pt-5 pb-28 flex flex-col gap-4">
        <div className="flex items-center gap-2.5">
          <Link href={`/e?site=${siteId}`} aria-label="Back" className="w-11 h-11 shrink-0 grid place-items-center rounded-xl bg-white border border-line">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
          </Link>
          <div>
            <h1 className="text-[19px] font-bold">Today&apos;s report</h1>
            <p className="text-xs text-muted">{site.name} · {fmtDay(today)}</p>
          </div>
        </div>
        {sp.error && <p className="rounded-lg bg-warn-bg text-warn text-sm px-3 py-2" role="alert">{sp.error}</p>}
        {locked && <p className="rounded-lg bg-ok-bg text-ok text-sm font-semibold px-3 py-2">This report was checked by the office. It can&apos;t be changed now.</p>}

        <section className="card p-4 flex flex-col">
          <h2 className="text-[15px] font-bold mb-1.5">Today&apos;s task updates</h2>
          {openTasks.length === 0 && <Empty>No tasks on this site.</Empty>}
          {openTasks.map((t) => {
            const u = lastUp.get(t.id);
            return (
              <div key={t.id} className="flex items-start gap-2.5 py-2.5 border-t border-line2">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold">{t.title} {u && <span className="text-brand">{u.progress}%</span>}</p>
                  <p className={`text-[13px] ${u ? "text-ink2" : "text-warn"}`}>{u ? [u.note, u.problem && `Problem: ${u.problem}`].filter(Boolean).join(" · ") || "Updated" : "Not updated yet"}</p>
                </div>
                {!locked && <Link href={`/e/task/${t.id}`} className="text-[13px] font-semibold text-brand py-2.5 px-1.5">{u ? "Edit" : "Update"}</Link>}
              </div>
            );
          })}
        </section>

        {!locked && (
          <details className="card p-4 flex flex-col gap-3">
            <summary className="list-none cursor-pointer text-[15px] font-bold text-brand">+ Someone not in the list came today?</summary>
            <p className="text-[13px] text-muted mt-2">Add them first, then mark Full / Half / Absent below.</p>
            {others.length > 0 && (
              <div className="flex flex-col gap-2">
                <p className="text-[13px] text-muted">From another site</p>
                <div className="flex flex-wrap gap-1.5">
                  {others.slice(0, 30).map((m) => (
                    <Link key={m.id} href={`/e/report/${siteId}?${addQuery(m.id)}`} className="min-h-11 inline-flex items-center px-3 rounded-full border border-field bg-white text-[13px]">
                      + {m.name}{m.trade ? ` (${m.trade})` : ""}
                    </Link>
                  ))}
                </div>
              </div>
            )}
            <details>
              <summary className="list-none cursor-pointer min-h-12 flex items-center justify-center rounded-xl border border-dashed border-brand bg-brand-tint text-brand text-sm font-semibold">+ New mistri</summary>
              <form action={addMistri} className="flex flex-col gap-2.5 mt-3">
                <input type="hidden" name="site_id" value={siteId} />
                <input name="name" placeholder="Name" required className="input" />
                <input name="phone" type="tel" inputMode="numeric" placeholder="Phone (if they have one)" className="input" />
                <input name="trade" placeholder="Type: kath, rong, tiles, helper…" className="input" />
                <button className="btn btn-outline">Add to today</button>
              </form>
            </details>
          </details>
        )}

        <form action={sendReport} id="report" className="flex flex-col gap-4">
          <input type="hidden" name="site_id" value={siteId} />
          <section className="card p-4 flex flex-col gap-3">
            <h2 className="text-[15px] font-bold">Mistri today</h2>
            {list.size === 0 && <Empty>No mistri on this site yet. Add them below.</Empty>}
            {[...list.values()].map((m) => {
              const p = prev.get(m.id);
              return (
                <fieldset key={m.id} disabled={locked} className="flex flex-col gap-2 pt-3 border-t border-line2">
                  <input type="hidden" name="mistri_id" value={m.id} />
                  <legend className="sr-only">{m.name}</legend>
                  <p className="text-[15px] font-semibold">{m.name} <span className="text-xs font-normal text-muted">{m.trade}</span></p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {DAY_OPTS.map((o) => (
                      <label key={o.v} className="cursor-pointer">
                        <input type="radio" name={`day_${m.id}`} value={o.v} defaultChecked={p?.day === o.v} required className="peer sr-only" />
                        <span className={`flex items-center justify-center min-h-11 rounded-xl border border-field bg-white text-[13px] font-semibold text-ink2 peer-focus-visible:outline-2 peer-focus-visible:outline-brand ${o.on}`}>{o.label}</span>
                      </label>
                    ))}
                  </div>
                  <input name={`work_${m.id}`} defaultValue={p?.work ?? ""} placeholder="What work, how much" aria-label={`${m.name}: work done`} className="input text-sm" />
                </fieldset>
              );
            })}
          </section>

          <section className="card p-4">
            <label className="label">What&apos;s left or any problem?
              <textarea name="left_or_problem" rows={3} disabled={locked} defaultValue={report?.left_or_problem ?? ""} placeholder="Optional" className="input font-normal" />
            </label>
          </section>
        </form>


        {!locked && <button form="report" className="btn h-14 text-base rounded-xl">{report ? "Send again (update report)" : "Send final report"}</button>}
        {!locked && <p className="text-xs text-muted text-center -mt-2">You can change it until midnight</p>}
      </div>
      <EngineerNav active="report" siteId={siteId} />
    </>
  );
}
