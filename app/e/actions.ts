"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { requireEngineer } from "@/lib/auth";
import { bdToday, phoneDigits } from "@/lib/util";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { addLabourerToSite, findLabourerByPhone, getSite } from "@/lib/pms";

export async function saveTaskUpdate(form: FormData) {
  const me = await requireEngineer();
  const sb = await supabaseServer();
  const taskId = String(form.get("task_id"));
  const siteId = String(form.get("site_id"));
  const progress = Math.max(0, Math.min(100, Number(form.get("progress") ?? 0)));
  const note = String(form.get("note") ?? "").trim() || null;
  const problem = String(form.get("problem") ?? "").trim() || null;
  const { error } = await sb.from("task_updates").insert({ task_id: taskId, engineer_id: me.id, progress, note, problem });
  if (error) redirect(`/e/task/${taskId}?error=${encodeURIComponent("Could not save. Check your internet and try again.")}`);
  revalidatePath("/e");
  redirect(`/e?site=${siteId}&saved=1`);
}

export async function addMistri(form: FormData) {
  const me = await requireEngineer();
  const siteId = String(form.get("site_id"));
  const site = await getSite(siteId);
  if (!site || site.engineer_id !== me.id) redirect("/e");
  const name = String(form.get("name") ?? "").trim();
  const phone = phoneDigits(String(form.get("phone") ?? "")) || null;
  const trade = String(form.get("trade") ?? "").trim() || null;
  const back = `/e/report/${siteId}`;
  if (!name) redirect(`${back}?error=${encodeURIComponent("Write the mistri's name.")}`);
  if (phone) {
    const existing = await findLabourerByPhone(phone);
    if (existing) {
      redirect(`${back}?add=${existing.id}&error=${encodeURIComponent(`This mistri is already in the list: ${existing.name}${existing.trade ? ` (${existing.trade})` : ""}. Added to today.`)}`);
    }
  }
  // New mistri go into the PMS labourers list, marked unverified until the office confirms.
  const { data, error } = await supabaseAdmin().from("labourers")
    .insert({ name, phone, trade, verified: false, added_by: me.id, active: true })
    .select("id").single();
  if (error || !data) redirect(`${back}?error=${encodeURIComponent("Could not add mistri. Try again.")}`);
  await addLabourerToSite(data.id, siteId);
  redirect(`${back}?add=${data.id}`);
}

export async function sendReport(form: FormData) {
  const me = await requireEngineer();
  const sb = await supabaseServer();
  const siteId = String(form.get("site_id"));
  const today = bdToday();
  const left = String(form.get("left_or_problem") ?? "").trim() || null;
  const ids = form.getAll("labourer_id").map(String);
  const back = `/e/report/${siteId}`;

  const { data: existing } = await sb.from("daily_reports").select("id")
    .eq("project_id", siteId).eq("report_date", today).maybeSingle();
  let reportId = existing?.id as string | undefined;
  if (reportId) {
    const { error } = await sb.from("daily_reports").update({ left_or_problem: left, submitted_at: new Date().toISOString() }).eq("id", reportId);
    if (error) redirect(`${back}?error=${encodeURIComponent("This report can't be changed any more.")}`);
  } else {
    const { data, error } = await sb.from("daily_reports")
      .insert({ project_id: siteId, engineer_id: me.id, left_or_problem: left }).select("id").single();
    if (error || !data) redirect(`${back}?error=${encodeURIComponent("Could not send. Check your internet and try again.")}`);
    reportId = data.id;
  }

  const rows = ids.map((id) => ({
    report_id: reportId!,
    labourer_id: id,
    day: String(form.get(`day_${id}`) ?? "absent"),
    work: String(form.get(`work_${id}`) ?? "").trim() || null,
  }));
  await sb.from("site_attendance").delete().eq("report_id", reportId!);
  if (rows.length) {
    const { error } = await sb.from("site_attendance").insert(rows);
    if (error) redirect(`${back}?error=${encodeURIComponent("Report saved but mistri list failed. Send again.")}`);
  }
  revalidatePath("/e");
  redirect(`/e?site=${siteId}&sent=1`);
}
