import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { bdToday, fmtDay } from "@/lib/util";
import StaffShell from "@/components/StaffShell";
import { Badge, Chip, Empty } from "@/components/ui";
import { confirmMistri } from "../actions";
import { listSites } from "@/lib/pms";
import { supabaseAdmin } from "@/lib/supabase/admin";

type Search = Promise<{ f?: string; q?: string }>;

export default async function Dashboard({ searchParams }: { searchParams: Search }) {
  const me = await requireStaff();
  const sp = await searchParams;
  const sb = await supabaseServer();
  const today = bdToday();

  const [sites, { data: reports }, { data: tasks }, { data: newMistri }, { data: people }] = await Promise.all([
    listSites(),
    sb.from("daily_reports").select("id, project_id, site_attendance(day)").eq("report_date", today),
    sb.from("tasks").select("project_id, status, progress"),
    supabaseAdmin().from("labourers").select("id, name, phone, trade, added_by").eq("verified", false).eq("active", true).is("voided_at", null),
    sb.from("profiles").select("id, full_name"),
  ]);
  const nameOf = new Map((people ?? []).map((p) => [p.id, p.full_name]));

  const reportBySite = new Map((reports ?? []).map((r) => [r.project_id, r]));
  const stats = new Map<string, { n: number; sum: number; left: number }>();
  (tasks ?? []).forEach((t) => {
    const s = stats.get(t.project_id) ?? { n: 0, sum: 0, left: 0 };
    s.n++; s.sum += t.progress; if (t.status !== "done") s.left++;
    stats.set(t.project_id, s);
  });

  const all = sites.map((s) => {
    const r = reportBySite.get(s.id);
    const st = stats.get(s.id);
    return {
      ...s,
      engineerName: (s.engineer_id && nameOf.get(s.engineer_id)) || "No engineer",
      sent: !!r,
      mistri: r ? (r.site_attendance ?? []).filter((a: { day: string }) => a.day !== "absent").length : 0,
      pct: st ? Math.round(st.sum / st.n) : 0,
      left: st?.left ?? 0,
    };
  });
  const missing = all.filter((s) => !s.sent).length;
  const f = sp.f ?? (missing ? "missing" : "all");
  const q = (sp.q ?? "").toLowerCase();
  const rows = all
    .filter((s) => f === "all" || (f === "missing" ? !s.sent : s.sent))
    .filter((s) => !q || s.name.toLowerCase().includes(q) || s.engineerName.toLowerCase().includes(q))
    .sort((a, b) => Number(a.sent) - Number(b.sent) || a.name.localeCompare(b.name));
  const qs = (nf: string) => `/dashboard?f=${nf}${sp.q ? `&q=${encodeURIComponent(sp.q)}` : ""}`;

  return (
    <StaffShell me={me} active="/dashboard">
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <p className="text-[13px] text-muted">{fmtDay(today)}</p>
          <h1 className="text-[26px] font-bold">Today on site</h1>
          <p className="text-sm text-ink2">{all.length} active sites · <Link href="/reports" className="text-brand font-semibold">{all.length - missing} reports in — read all</Link></p>
        </div>
        <Link href="/assign" className="btn ml-auto">+ Assign tasks</Link>
      </div>

      <div className="flex flex-wrap gap-6 items-start">
        <section className="flex-[999_1_560px] min-w-0 flex flex-col gap-3">
          <div className="flex flex-wrap gap-2 items-center">
            <Chip href={qs("missing")} active={f === "missing"}>Report not sent ({missing})</Chip>
            <Chip href={qs("sent")} active={f === "sent"}>Report sent ({all.length - missing})</Chip>
            <Chip href={qs("all")} active={f === "all"}>All sites ({all.length})</Chip>
            <form className="ml-auto flex-[0_1_260px] min-w-0">
              <input type="hidden" name="f" value={f} />
              <input name="q" defaultValue={sp.q} placeholder="Search site or engineer" aria-label="Search site or engineer" className="input text-sm" />
            </form>
          </div>
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[620px] border-collapse text-sm">
              <thead>
                <tr className="text-xs text-muted text-left">
                  <th className="font-medium px-4 py-2.5 border-b border-line">Site</th>
                  <th className="font-medium px-3 py-2.5 border-b border-line">Engineer</th>
                  <th className="font-medium px-3 py-2.5 border-b border-line">Today&apos;s report</th>
                  <th className="font-medium px-3 py-2.5 border-b border-line text-right">Done</th>
                  <th className="font-medium px-3 py-2.5 border-b border-line text-right">Tasks left</th>
                  <th className="font-medium px-4 py-2.5 border-b border-line text-right">Mistri</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id} className="border-b border-line2 last:border-0">
                    <td className="px-4 py-3 font-semibold"><Link href={`/sites/${s.id}`} className="text-ink hover:text-brand">{s.name}</Link></td>
                    <td className="px-3 py-3 text-ink2">{s.engineerName}</td>
                    <td className="px-3 py-3">
                      <Link href={s.sent ? `/reports?site=${s.id}` : `/sites/${s.id}`}><Badge tone={s.sent ? "ok" : "warn"}>{s.sent ? "Sent" : "Not sent"}</Badge></Link>
                    </td>
                    <td className="px-3 py-3 text-right">{s.pct}%</td>
                    <td className="px-3 py-3 text-right">{s.left}</td>
                    <td className="px-4 py-3 text-right">{s.mistri}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 && <Empty>{f === "missing" ? "Every site has sent today's report." : "No sites match."}</Empty>}
          </div>
        </section>

        <aside className="flex-[1_1_300px] card p-5 flex flex-col gap-3">
          <h2 className="text-base font-bold">New mistri to confirm</h2>
          {(newMistri ?? []).length === 0 && <p className="text-sm text-muted">None right now.</p>}
          {(newMistri ?? []).map((m) => {
            const adder = m.added_by ? nameOf.get(m.added_by) : null;
            return (
              <div key={m.id} className="flex items-center gap-3 pt-3 border-t border-line2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{m.name}</p>
                  <p className={`text-xs ${m.phone ? "text-muted" : "text-warn"}`}>
                    {[m.trade, m.phone ?? "no phone", adder ? `by ${adder}` : null].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <form action={confirmMistri} className="ml-auto flex gap-1.5">
                  <input type="hidden" name="mistri_id" value={m.id} />
                  <Link href={`/mistri?m=${m.id}`} className="btn btn-plain text-[13px] px-3">Edit</Link>
                  <button className="btn btn-outline text-[13px] px-3">Confirm</button>
                </form>
              </div>
            );
          })}
        </aside>
      </div>
    </StaffShell>
  );
}
