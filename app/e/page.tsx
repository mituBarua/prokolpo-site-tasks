import Link from "next/link";
import { requireEngineer } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { addDays, bdToday, fmtDay, fmtTime } from "@/lib/util";
import { Brand, Empty } from "@/components/ui";
import EngineerNav from "@/components/EngineerNav";
import PushToggle from "@/components/PushToggle";
import { logout } from "@/app/login/actions";
import { listSites, siteNames } from "@/lib/pms";

type Search = Promise<{ site?: string; saved?: string; sent?: string }>;

export default async function EngineerHome({ searchParams }: { searchParams: Search }) {
  const me = await requireEngineer();
  const sp = await searchParams;
  const sb = await supabaseServer();
  const today = bdToday();

  const siteList = await listSites({ engineerId: me.id });
  const site = siteList.find((s) => s.id === sp.site) ?? siteList[0];

  const { data: reportsToday } = await sb.from("daily_reports").select("project_id").eq("report_date", today).eq("engineer_id", me.id);
  const sent = new Set((reportsToday ?? []).map((r) => r.project_id));

  let tasks: { id: string; title: string; due_date: string | null; progress: number; status: string }[] = [];
  const updatedToday = new Map<string, { progress: number; created_at: string }>();
  if (site) {
    const { data } = await sb.from("tasks").select("id, title, due_date, progress, status")
      .eq("project_id", site.id).neq("status", "done").order("due_date", { ascending: true, nullsFirst: false });
    tasks = data ?? [];
    if (tasks.length) {
      const { data: ups } = await sb.from("task_updates").select("task_id, progress, created_at")
        .in("task_id", tasks.map((t) => t.id)).eq("update_date", today).order("created_at", { ascending: true });
      (ups ?? []).forEach((u) => updatedToday.set(u.task_id, u));
    }
  }

  const { data: comments } = await sb.from("report_comments")
    .select("id, body, created_at, author:profiles!report_comments_author_id_fkey(full_name), report:daily_reports!inner(report_date, engineer_id, project_id)")
    .eq("report.engineer_id", me.id).gte("report.report_date", addDays(today, -3))
    .order("created_at", { ascending: false }).limit(5);

  const commentSites = await siteNames((comments ?? []).map((c) => one(c.report)?.project_id ?? "").filter(Boolean));

  return (
    <>
      <div className="px-4 pt-5 pb-28 flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <Brand small />
          <form action={logout} className="ml-auto"><button className="text-sm font-semibold text-brand py-3 px-1">Log out</button></form>
        </div>
        <div>
          <p className="text-[13px] text-muted">{fmtDay(today)} · {me.full_name}</p>
          <h1 className="text-[22px] font-bold">{site?.name ?? "No site yet"}</h1>
        </div>

        {sp.saved && <p className="rounded-lg bg-ok-bg text-ok text-sm font-semibold px-3 py-2">Update saved.</p>}
        {sp.sent && <p className="rounded-lg bg-ok-bg text-ok text-sm font-semibold px-3 py-2">Report sent. Thank you.</p>}

        {siteList.length > 1 && (
          <div className="flex flex-col gap-2">
            <div className="flex text-[13px] text-ink2">
              <span>My sites ({siteList.length})</span>
              <span className="ml-auto">Reports sent: <b className="text-ok">{sent.size} of {siteList.length}</b></span>
            </div>
            <div className="flex gap-1.5 overflow-x-auto -mx-4 px-4 pb-1">
              {siteList.map((s) => {
                const cur = s.id === site?.id;
                const done = sent.has(s.id);
                return (
                  <Link key={s.id} href={`/e?site=${s.id}`}
                    className={`shrink-0 inline-flex items-center min-h-11 px-3.5 rounded-full text-[13px] font-semibold border whitespace-nowrap ${
                      cur ? "bg-brand border-brand text-white" : done ? "bg-ok-bg border-[#B9C4AC] text-ok" : "bg-white border-field text-ink"}`}>
                    {s.name}{done ? " ✓" : ""}
                  </Link>
                );
              })}
            </div>
          </div>
        )}

        {!site && <Empty>No site is given to you yet. Talk to Pratik or Moon.</Empty>}

        {site && (
          <>
            <div className="rounded-2xl bg-brand text-white p-4 flex flex-col gap-3">
              {sent.has(site.id) ? (
                <>
                  <p className="font-bold">Today&apos;s report is sent</p>
                  <p className="text-[13px] text-brand-soft">You can still change it until midnight.</p>
                  <Link href={`/e/report/${site.id}`} className="bg-white text-brand text-center py-3.5 rounded-xl font-bold">Edit today&apos;s report</Link>
                </>
              ) : (
                <>
                  <p className="font-bold">{updatedToday.size} of {tasks.length} tasks updated today</p>
                  <p className="text-[13px] text-brand-soft">Update tasks during the day. When work ends, send the report.</p>
                  <Link href={`/e/report/${site.id}`} className="bg-white text-brand text-center py-3.5 rounded-xl font-bold">Send today&apos;s report</Link>
                </>
              )}
            </div>

            <PushToggle />

            <div className="flex items-baseline">
              <h2 className="text-base font-bold">My tasks</h2>
              <span className="ml-auto text-[13px] text-muted">{tasks.length} open</span>
            </div>
            {tasks.length === 0 && <Empty>No open tasks on this site.</Empty>}
            {tasks.map((t) => {
              const u = updatedToday.get(t.id);
              const late = !u && t.due_date && t.due_date < today;
              const meta = u
                ? { text: `Updated ${fmtTime(u.created_at)} · ${u.progress}%`, cls: "text-ok" }
                : late
                ? { text: `Late · was due ${fmtDay(t.due_date!)} · ${t.progress}%`, cls: "text-warn" }
                : { text: `${t.due_date ? `Due ${fmtDay(t.due_date)} · ` : ""}${t.progress}%${t.status === "todo" ? " · not started" : ""}`, cls: "text-muted" };
              return (
                <div key={t.id} className={`card p-3.5 flex items-center gap-3 ${late ? "border-warn-line" : ""}`}>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-[15px]">{t.title}</p>
                    <p className={`text-xs ${meta.cls}`}>{meta.text}</p>
                  </div>
                  <Link href={`/e/task/${t.id}`} className="btn btn-outline text-[13px] px-3">Update</Link>
                </div>
              );
            })}
          </>
        )}

        {comments && comments.length > 0 && (
          <section className="flex flex-col gap-2 pt-2">
            <h2 className="text-base font-bold">Notes from office</h2>
            {comments.map((c) => {
              const author = one(c.author)?.full_name ?? "Office";
              const report = one(c.report);
              return (
                <div key={c.id} className="card p-3 text-sm">
                  <p className="text-xs text-muted">{author} · {report ? commentSites.get(report.project_id) : ""} · {report ? fmtDay(report.report_date) : ""}</p>
                  <p>{c.body}</p>
                </div>
              );
            })}
          </section>
        )}
      </div>
      <EngineerNav active="tasks" siteId={site?.id} />
    </>
  );
}

function one<T>(v: T | T[] | null | undefined): T | undefined {
  return Array.isArray(v) ? v[0] : v ?? undefined;
}

