"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { requireAdmin, requireStaff } from "@/lib/auth";
import { phoneDigits } from "@/lib/util";
import { findLabourerByPhone, getSite } from "@/lib/pms";
import { invokePush } from "@/app/push/actions";

const back = (form: FormData, fallback: string) => String(form.get("back") || fallback);
const withMsg = (url: string, key: string, msg: string) => `${url}${url.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(msg)}`;

// ---------- reports ----------
export async function setChecked(form: FormData) {
  await requireStaff();
  const sb = await supabaseServer();
  await sb.rpc("mark_report_checked", { p_report: String(form.get("report_id")), p_checked: form.get("checked") === "1" });
  revalidatePath("/", "layout");
  redirect(back(form, "/reports"));
}

export async function checkAll(form: FormData) {
  await requireStaff();
  const sb = await supabaseServer();
  for (const id of form.getAll("report_id").map(String)) {
    await sb.rpc("mark_report_checked", { p_report: id, p_checked: true });
  }
  revalidatePath("/", "layout");
  redirect(back(form, "/reports"));
}

export async function addComment(form: FormData) {
  const me = await requireStaff();
  const body = String(form.get("body") ?? "").trim();
  if (body) {
    const sb = await supabaseServer();
    const { error } = await sb.from("report_comments").insert({ report_id: String(form.get("report_id")), author_id: me.id, body });
    if (!error) await invokePush({ action: "comment", report_id: String(form.get("report_id")), body });
  }
  revalidatePath("/", "layout");
  redirect(back(form, "/reports"));
}

// ---------- mistri (PMS labourers) ----------
export async function confirmMistri(form: FormData) {
  await requireStaff();
  const sb = await supabaseServer();
  await sb.rpc("st_confirm_labourer", { p_id: String(form.get("mistri_id")) });
  revalidatePath("/", "layout");
  redirect(back(form, "/dashboard"));
}

export async function saveMistri(form: FormData) {
  await requireStaff();
  const sb = await supabaseServer();
  const id = String(form.get("mistri_id") ?? "");
  const url = back(form, "/mistri");
  const name = String(form.get("name") ?? "").trim();
  const phone = phoneDigits(String(form.get("phone") ?? ""));
  const trade = String(form.get("trade") ?? "").trim();
  const siteId = String(form.get("current_project_id") ?? "") || null;
  if (!name) redirect(withMsg(url, "error", "Name is required."));
  if (phone) {
    const dup = await findLabourerByPhone(phone);
    if (dup && dup.id !== id) redirect(withMsg(url, "error", `${dup.name} already has this phone number.`));
  }
  let labourerId = id;
  if (id) {
    const { error } = await sb.rpc("st_save_labourer", {
      p_id: id, p_name: name, p_phone: phone, p_trade: trade, p_active: form.get("is_active") === "on", p_project: siteId,
    });
    if (error) redirect(withMsg(url, "error", "Could not save."));
  } else {
    const { data, error } = await sb.rpc("st_add_labourer", { p_name: name, p_phone: phone, p_trade: trade, p_project: siteId });
    if (error || !data) redirect(withMsg(url, "error", "Could not save."));
    labourerId = data as string;
  }
  revalidatePath("/", "layout");
  redirect(withMsg(id ? url : `/mistri?m=${labourerId}`, "msg", "Saved."));
}

// ---------- tasks & sites ----------
export async function assignTasks(form: FormData) {
  const me = await requireStaff();
  const sb = await supabaseServer();
  const mode = String(form.get("mode"));
  const engineerId = String(form.get("engineer_id") ?? "") || null;
  let projectId = String(form.get("project_id") ?? "");

  if (mode === "new") {
    const name = String(form.get("site_name") ?? "").trim();
    const clientName = String(form.get("client_name") ?? "").trim();
    if (!name || !clientName || !engineerId) redirect(withMsg("/assign", "error", "New site needs a site name, client name and a site engineer."));
    const { data, error } = await sb.rpc("st_create_site", { p_name: name, p_client: clientName, p_engineer: engineerId });
    if (error || !data) redirect(withMsg("/assign", "error", "Could not create the site."));
    projectId = data as string;
  } else {
    if (!projectId || !(await getSite(projectId))) redirect(withMsg("/assign", "error", "Choose a site."));
    if (engineerId) await sb.rpc("st_set_site_engineer", { p_project: projectId, p_engineer: engineerId });
  }

  const titles = form.getAll("title").map((t) => String(t).trim());
  const dues = form.getAll("due").map(String);
  const rows = titles
    .map((title, i) => ({ project_id: projectId, title, due_date: dues[i] || null, created_by: me.id }))
    .filter((r) => r.title);
  if (rows.length) {
    const { error } = await sb.from("tasks").insert(rows);
    if (error) redirect(withMsg("/assign", "error", "Could not save the tasks."));
    await invokePush({ action: "tasks_assigned", project_id: projectId, titles: rows.map((r) => r.title) });
  }
  revalidatePath("/", "layout");
  redirect(`/sites/${projectId}?msg=${encodeURIComponent(`${rows.length} task${rows.length === 1 ? "" : "s"} assigned.`)}`);
}

export async function removeTask(form: FormData) {
  await requireStaff();
  const sb = await supabaseServer();
  await sb.from("tasks").delete().eq("id", String(form.get("task_id")));
  revalidatePath("/", "layout");
  redirect(back(form, "/dashboard"));
}

// ---------- team (admins only) ----------
// Logins are created by the `admin-users` edge function, which holds the Supabase
// service key on Supabase's side. It checks again that the caller is an admin.
async function adminUsers(body: Record<string, unknown>): Promise<string | null> {
  const sb = await supabaseServer();
  const { data: { session } } = await sb.auth.getSession();
  const { data, error } = await sb.functions.invoke("admin-users", {
    body,
    headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
  });
  if (error) {
    try {
      const j = await (error as { context?: Response }).context?.json();
      return j?.error ?? "Something went wrong.";
    } catch {
      return "Something went wrong.";
    }
  }
  return (data as { error?: string })?.error ?? null;
}

export async function createPerson(form: FormData) {
  await requireAdmin();
  const full_name = String(form.get("full_name") ?? "").trim();
  const phone = phoneDigits(String(form.get("phone") ?? ""));
  const role = String(form.get("role") ?? "engineer");
  const password = String(form.get("password") ?? "");
  if (!full_name || phone.length < 10 || password.length < 8 || !["engineer", "manager", "admin"].includes(role)) {
    redirect(withMsg("/team", "error", "Name, an 11-digit phone and a password of at least 8 characters are needed."));
  }
  const err = await adminUsers({ action: "create", full_name, phone, role, password });
  if (err) redirect(withMsg("/team", "error", err));
  revalidatePath("/team");
  redirect(withMsg("/team", "msg", `Login created for ${full_name}. Give them their phone number (${phone}) and the password you set.`));
}

export async function resetPassword(form: FormData) {
  await requireAdmin();
  const password = String(form.get("password") ?? "");
  if (password.length < 8) redirect(withMsg("/team", "error", "Password must be at least 8 characters."));
  const err = await adminUsers({ action: "reset_password", user_id: String(form.get("user_id")), password });
  redirect(withMsg("/team", err ? "error" : "msg", err ?? "Password changed. Give the new password to them."));
}

export async function setPersonActive(form: FormData) {
  const me = await requireAdmin();
  const id = String(form.get("user_id"));
  if (id === me.id) redirect(withMsg("/team", "error", "You can't turn off your own access."));
  const err = await adminUsers({ action: "set_active", user_id: id, active: form.get("active") === "1" });
  if (err) redirect(withMsg("/team", "error", err));
  revalidatePath("/team");
  redirect("/team");
}
