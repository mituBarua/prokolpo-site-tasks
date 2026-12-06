import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { bdToday, fmtDay } from "@/lib/util";
import StaffShell from "@/components/StaffShell";
import { Badge, Empty } from "@/components/ui";
import ReportCard, { loadReports } from "@/components/ReportCard";
import { removeTask, setSiteActive } from "../../actions";

const STATUS = {
  todo: { label: "Not started", tone: "plain" },
  in_progress: { label: "In progress", tone: "half" },
  done: { label: "Done", tone: "ok" },
} as const;

export default async function SitePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string }> }) {
  const me = await requireStaff();
  const { id } = await params;
  const { msg } = await searchParams;
  const sb = await supabaseServer();
  const today = bdToday();

  const { data: site } = await sb.from("projects").select("id, name, is_active, engineer:profiles!projects_engineer_id_fkey(full_name)").eq("id", id).maybeSingle();
  if (!site) notFound();
  const eng = Array.isArray(site.engineer) ? site.engineer[0] : site.engineer;

  const { data: tasks } = await sb.from("tasks").select("id, title, due_date, status, progress")
    .eq("project_id", id).order("status").order("due_date", { ascending: true, nullsFirst: false });
  const reports = await loadReports(sb, { date: today, siteId: id });
  const avg = tasks?.length ? Math.round(tasks.reduce((a, t) => a + t.progress, 0) / tasks.length) : 0;
  const here = `/sites/${id}`;

  return (
    <StaffShell me={me} active="/dashboard">
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex flex-col gap-1">
          <Link href="/dashboard" className="text-[13px] text-brand">← All sites</Link>
          <h1 className="text-[26px] font-bold">{site.name}</h1>
          <p className="text-sm text-ink2">Engineer: {eng?.full_name ?? "none"} · {avg}% done{site.is_active ? "" : " · finished"}</p>
        </div>
        <div className="ml-auto flex gap-2">
          <form action={setSiteActive}>
            <input type="hidden" name="project_id" value={id} /><input type="hidden" name="back" value={here} />
            <input type="hidden" name="active" value={site.is_active ? "0" : "1"} />
            <button className="btn btn-plain">{site.is_active ? "Mark site finished" : "Reopen site"}</button>
          </form>
          <Link href={`/assign?site=${id}`} className="btn">+ Assign tasks</Link>
        </div>
      </div>
      {msg && <p className="rounded-lg bg-ok-bg text-ok text-sm font-semibold px-3 py-2">{msg}</p>}

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-bold">Tasks</h2>
        <div className="card px-4 sm:px-5">
          {(tasks ?? []).length === 0 && <Empty>No tasks yet.</Empty>}
          {(tasks ?? []).map((t) => {
            const st = STATUS[t.status as keyof typeof STATUS];
            const late = t.status !== "done" && t.due_date && t.due_date < today;
            return (
              <div key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 border-b border-line2 last:border-0">
                <p className="font-semibold flex-1 min-w-[180px]">{t.title}</p>
                <span className={`text-[13px] ${late ? "text-warn" : "text-muted"}`}>{t.due_date ? `${late ? "Late · " : ""}due ${fmtDay(t.due_date)}` : ""}</span>
                <span className="text-[13px] font-semibold w-11 text-right">{t.progress}%</span>
                <span className="w-24 text-center"><Badge tone={st.tone}>{st.label}</Badge></span>
                <form action={removeTask}>
                  <input type="hidden" name="task_id" value={t.id} /><input type="hidden" name="back" value={here} />
                  <button className="text-[13px] text-muted hover:text-warn px-2 py-2.5" aria-label={`Remove ${t.title}`}>Remove</button>
                </form>
              </div>
            );
          })}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-baseline">
          <h2 className="text-base font-bold">Today&apos;s report</h2>
          <Link href={`/reports?site=${id}`} className="ml-auto text-sm font-semibold text-brand">See all reports →</Link>
        </div>
        {reports.length === 0 ? <div className="card"><Empty>No report from this site yet today.</Empty></div>
          : reports.map((r) => <ReportCard key={r.id} r={r} back={here} />)}
      </section>
    </StaffShell>
  );
}
