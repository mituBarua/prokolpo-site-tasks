import Link from "next/link";
import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { fmtDay, fmtTime, bdToday } from "@/lib/util";
import ProgressStepper from "@/components/ProgressStepper";
import { saveTaskUpdate } from "../../actions";
import { getSite } from "@/lib/pms";
import { requireEngineer } from "@/lib/auth";

export default async function TaskUpdatePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
  await requireEngineer();
  const sb = await supabaseServer();
  const { data: task } = await sb.from("tasks").select("id, title, due_date, progress, project_id").eq("id", id).maybeSingle();
  if (!task) notFound();
  const project = await getSite(task.project_id);
  const { data: last } = await sb.from("task_updates").select("progress, note, created_at, update_date")
    .eq("task_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const lastText = last
    ? `last update ${last.update_date === bdToday() ? `today ${fmtTime(last.created_at)}` : fmtDay(last.update_date)} · ${last.progress}%`
    : "no update yet";

  return (
    <form action={saveTaskUpdate} className="min-h-dvh px-4 pt-5 pb-6 flex flex-col gap-4">
      <input type="hidden" name="task_id" value={task.id} />
      <input type="hidden" name="site_id" value={task.project_id} />
      <div className="flex items-center gap-2.5">
        <Link href={`/e?site=${task.project_id}`} aria-label="Back" className="w-11 h-11 shrink-0 grid place-items-center rounded-xl bg-white border border-line">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
        </Link>
        <div className="min-w-0">
          <h1 className="text-[19px] font-bold leading-tight">{task.title}</h1>
          <p className="text-xs text-muted">{project?.name}{task.due_date ? ` · due ${fmtDay(task.due_date)}` : ""} · {lastText}</p>
        </div>
      </div>
      {error && <p className="rounded-lg bg-warn-bg text-warn text-sm px-3 py-2" role="alert">{error}</p>}

      <section className="card p-4 flex flex-col gap-3.5">
        <h2 className="text-[15px] font-bold">How far is it now?</h2>
        <ProgressStepper initial={last?.progress ?? task.progress ?? 0} />
      </section>

      <section className="card p-4 flex flex-col gap-3">
        <label className="label">What was done (optional)
          <textarea name="note" rows={2} className="input" placeholder="e.g. Frame done for half the room" />
        </label>
        <details className="group">
          <summary className="list-none cursor-pointer min-h-11 flex items-center justify-center rounded-xl border border-field text-sm font-semibold group-open:border-warn group-open:bg-warn-bg group-open:text-warn">
            + There is a problem on site
          </summary>
          <textarea name="problem" rows={2} className="input mt-3 border-warn-line" placeholder="What's the problem? e.g. board short, client wants change" />
        </details>
      </section>

      <button className="btn mt-auto h-14 text-base rounded-xl">Save update</button>
      <p className="text-xs text-muted text-center">Saved updates go into today&apos;s report automatically</p>
    </form>
  );
}
