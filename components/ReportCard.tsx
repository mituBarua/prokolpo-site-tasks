import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fmtTime } from "@/lib/util";
import { Badge } from "./ui";
import { addComment, setChecked } from "@/app/(staff)/actions";
import { labourersByIds, siteNames } from "@/lib/pms";

export type ReportView = {
  id: string;
  projectId: string;
  site: string;
  engineer: string;
  submittedAt: string;
  checked: boolean;
  checkedBy: string | null;
  left: string | null;
  mistri: { name: string; day: string; work: string | null }[];
  progress: { title: string; progress: number; note: string | null; problem: string | null }[];
  comments: { author: string; body: string; at: string }[];
  hasProblem: boolean;
};

const one = <T,>(v: T | T[] | null | undefined): T | undefined => (Array.isArray(v) ? v[0] : v ?? undefined);

export async function loadReports(sb: SupabaseClient, opts: { date: string; siteId?: string }): Promise<ReportView[]> {
  let q = sb.from("daily_reports").select(`
      id, project_id, submitted_at, checked_at, left_or_problem,
      engineer:profiles!daily_reports_engineer_id_fkey(full_name),
      checker:profiles!daily_reports_checked_by_fkey(full_name),
      site_attendance(day, work, labourer_id),
      report_comments(body, created_at, author:profiles!report_comments_author_id_fkey(full_name))`)
    .eq("report_date", opts.date).order("submitted_at");
  if (opts.siteId) q = q.eq("project_id", opts.siteId);
  const { data } = await q;
  const reports = data ?? [];
  if (!reports.length) return [];

  const { data: ups } = await sb.from("task_updates")
    .select("progress, note, problem, created_at, task:tasks!inner(id, title, project_id)")
    .eq("update_date", opts.date).in("task.project_id", reports.map((r) => r.project_id)).order("created_at");
  const byProject = new Map<string, Map<string, ReportView["progress"][number]>>();
  (ups ?? []).forEach((u) => {
    const t = one(u.task);
    if (!t) return;
    const m = byProject.get(t.project_id) ?? new Map();
    m.set(t.id, { title: t.title, progress: u.progress, note: u.note, problem: u.problem });
    byProject.set(t.project_id, m);
  });

  const names = await siteNames(reports.map((r) => r.project_id));
  const labs = await labourersByIds(reports.flatMap((r) => (r.site_attendance ?? []).map((a: { labourer_id: string }) => a.labourer_id)));
  const labName = new Map(labs.map((l) => [l.id, l.name]));

  return reports.map((r) => {
    const progress = [...(byProject.get(r.project_id)?.values() ?? [])];
    return {
      id: r.id,
      projectId: r.project_id,
      site: names.get(r.project_id) ?? "",
      engineer: one(r.engineer)?.full_name ?? "",
      submittedAt: r.submitted_at,
      checked: !!r.checked_at,
      checkedBy: one(r.checker)?.full_name ?? null,
      left: r.left_or_problem,
      mistri: (r.site_attendance ?? []).map((a: { day: string; work: string | null; labourer_id: string }) => ({
        name: labName.get(a.labourer_id) ?? "", day: a.day, work: a.work,
      })),
      progress,
      comments: (r.report_comments ?? []).map((c: { body: string; created_at: string; author: unknown }) => ({
        author: one(c.author as { full_name: string } | { full_name: string }[])?.full_name ?? "", body: c.body, at: c.created_at,
      })),
      hasProblem: progress.some((p) => p.problem),
    };
  });
}

export default function ReportCard({ r, back }: { r: ReportView; back: string }) {
  const present = r.mistri.filter((m) => m.day !== "absent");
  return (
    <article className={`card p-4 flex flex-col gap-2.5 ${r.hasProblem ? "border-warn-line" : ""}`}>
      <div className="flex items-start gap-2.5">
        <div className="min-w-0">
          <Link href={`/sites/${r.projectId}`} className="text-base font-bold text-ink hover:text-brand">{r.site}</Link>
          <p className="text-xs text-muted">{r.engineer} · sent {fmtTime(r.submittedAt)}</p>
        </div>
        <span className="ml-auto"><Badge tone={r.checked ? "ok" : "plain"}>{r.checked ? `Checked${r.checkedBy ? ` · ${r.checkedBy}` : ""}` : "Not checked"}</Badge></span>
      </div>
      <p className="text-sm leading-relaxed">
        <b>Mistri ({present.length}):</b>{" "}
        {present.length ? present.map((m) => `${m.name}${m.day === "half" ? " (half)" : ""}${m.work ? ` – ${m.work}` : ""}`).join(", ") : "none"}
      </p>
      <p className="text-sm leading-relaxed">
        <b>Progress:</b>{" "}
        {r.progress.length ? r.progress.map((p) => `${p.title} ${p.progress}%`).join(" · ") : "no task updates today"}
      </p>
      {r.progress.filter((p) => p.problem).map((p) => (
        <p key={p.title} className="text-sm text-warn"><b>Problem ({p.title}):</b> {p.problem}</p>
      ))}
      {r.left && <p className="text-sm"><b>Left / problem:</b> {r.left}</p>}
      {r.comments.map((c, i) => (
        <p key={i} className="text-[13px] text-ink2 bg-paper rounded-lg px-3 py-2"><b>{c.author}:</b> {c.body}</p>
      ))}
      <div className="flex flex-wrap gap-2 pt-1">
        <form action={setChecked}>
          <input type="hidden" name="report_id" value={r.id} /><input type="hidden" name="back" value={back} />
          <input type="hidden" name="checked" value={r.checked ? "0" : "1"} />
          <button className={`btn text-[13px] ${r.checked ? "btn-outline" : ""}`}>{r.checked ? "Checked ✓ (undo)" : "Mark checked"}</button>
        </form>
        <details className="flex-1 min-w-[200px]">
          <summary className="list-none cursor-pointer btn btn-plain text-[13px] w-fit">Comment</summary>
          <form action={addComment} className="flex gap-2 mt-2">
            <input type="hidden" name="report_id" value={r.id} /><input type="hidden" name="back" value={back} />
            <input name="body" required placeholder="Write to the engineer…" aria-label="Comment" className="input text-sm" />
            <button className="btn text-[13px]">Send</button>
          </form>
        </details>
      </div>
    </article>
  );
}
