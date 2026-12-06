"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdmin, requireStaff } from "@/lib/auth";
import { phoneDigits, phoneToLogin } from "@/lib/util";
import { addLabourerToSite, findLabourerByPhone, getSite } from "@/lib/pms";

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
    await sb.from("report_comments").insert({ report_id: String(form.get("report_id")), author_id: me.id, body });
  }
  revalidatePath("/", "layout");
  redirect(back(form, "/reports"));
}

// ---------- mistri (PMS labourers) ----------
export async function confirmMistri(form: FormData) {
  await requireStaff();
  await supabaseAdmin().from("labourers").update({ verified: true }).eq("id", String(form.get("mistri_id")));
  revalidatePath("/", "layout");
  redirect(back(form, "/dashboard"));
}

export async function saveMistri(form: FormData) {
  const me = await requireStaff();
  const admin = supabaseAdmin();
  const id = String(form.get("mistri_id") ?? "");
  const url = back(form, "/mistri");
  const row = {
    name: String(form.get("name") ?? "").trim(),
    phone: phoneDigits(String(form.get("phone") ?? "")) || null,
    trade: String(form.get("trade") ?? "").trim() || null,
    active: form.get("is_active") === "on",
    verified: true,
  };
  if (!row.name) redirect(withMsg(url, "error", "Name is required."));
  if (row.phone) {
    const dup = await findLabourerByPhone(row.phone);
    if (dup && dup.id !== id) redirect(withMsg(url, "error", `${dup.name} already has this phone number.`));
  }
  let labourerId = id;
  if (id) {
    const { error } = await admin.from("labourers").update(row).eq("id", id);
    if (error) redirect(withMsg(url, "error", "Could not save."));
  } else {
    const { data, error } = await admin.from("labourers").insert({ ...row, added_by: me.id }).select("id").single();
    if (error || !data) redirect(withMsg(url, "error", "Could not save."));
    labourerId = data.id;
  }
  // Which site they work at now: one active site in this app; PMS keeps the history.
  const siteId = String(form.get("current_project_id") ?? "");
  const { data: links } = await admin.from("project_labourers").select("id, project_id").eq("labourer_id", labourerId).eq("active", true);
  for (const l of links ?? []) {
    if (l.project_id !== siteId) await admin.from("project_labourers").update({ active: false }).eq("id", l.id);
  }
  if (siteId) await addLabourerToSite(labourerId, siteId);
  revalidatePath("/", "layout");
  redirect(withMsg(id ? url : `/mistri?m=${labourerId}`, "msg", "Saved."));
}

// ---------- tasks & sites ----------
export async function assignTasks(form: FormData) {
  const me = await requireStaff();
  const sb = await supabaseServer();
  const admin = supabaseAdmin();
  const mode = String(form.get("mode"));
  const engineerId = String(form.get("engineer_id") ?? "") || null;
  let projectId = String(form.get("project_id") ?? "");

  if (mode === "new") {
    const name = String(form.get("site_name") ?? "").trim();
    const clientName = String(form.get("client_name") ?? "").trim();
    if (!name || !clientName || !engineerId) redirect(withMsg("/assign", "error", "New site needs a site name, client name and a site engineer."));
    // A PMS project always belongs to a client. Contract amount etc. are filled in the PMS.
    const { data: client, error: cErr } = await admin.from("clients").insert({ name: clientName }).select("id").single();
    if (cErr || !client) redirect(withMsg("/assign", "error", "Could not create the client."));
    const { data, error } = await admin.from("projects")
      .insert({ name, client_id: client.id, status: "ongoing", engineer_id: engineerId }).select("id").single();
    if (error || !data) redirect(withMsg("/assign", "error", "Could not create the site."));
    projectId = data.id;
  } else {
    if (!projectId || !(await getSite(projectId))) redirect(withMsg("/assign", "error", "Choose a site."));
    if (engineerId) await admin.from("projects").update({ engineer_id: engineerId }).eq("id", projectId);
  }

  const titles = form.getAll("title").map((t) => String(t).trim());
  const dues = form.getAll("due").map(String);
  const rows = titles
    .map((title, i) => ({ project_id: projectId, title, due_date: dues[i] || null, created_by: me.id }))
    .filter((r) => r.title);
  if (rows.length) {
    const { error } = await sb.from("tasks").insert(rows);
    if (error) redirect(withMsg("/assign", "error", "Could not save the tasks."));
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
export async function createPerson(form: FormData) {
  await requireAdmin();
  const full_name = String(form.get("full_name") ?? "").trim();
  const phone = phoneDigits(String(form.get("phone") ?? ""));
  const role = String(form.get("role") ?? "engineer");
  const password = String(form.get("password") ?? "");
  if (!full_name || phone.length < 10 || password.length < 6 || !["engineer", "manager", "admin"].includes(role)) {
    redirect(withMsg("/team", "error", "Name, an 11-digit phone and a password of at least 6 characters are needed."));
  }
  const admin = supabaseAdmin();
  const { data, error } = await admin.auth.admin.createUser({ email: phoneToLogin(phone), password, email_confirm: true });
  if (error || !data.user) redirect(withMsg("/team", "error", error?.message.includes("already") ? "This phone number already has a login." : "Could not create the login."));
  const { error: pErr } = await admin.from("profiles").insert({ id: data.user.id, full_name, phone, role });
  if (pErr) {
    await admin.auth.admin.deleteUser(data.user.id);
    redirect(withMsg("/team", "error", "Could not save the person."));
  }
  revalidatePath("/team");
  redirect(withMsg("/team", "msg", `Login created for ${full_name}. Give them their phone number (${phone}) and the password you set.`));
}

export async function resetPassword(form: FormData) {
  await requireAdmin();
  const id = String(form.get("user_id"));
  const password = String(form.get("password") ?? "");
  if (password.length < 6) redirect(withMsg("/team", "error", "Password must be at least 6 characters."));
  const { error } = await supabaseAdmin().auth.admin.updateUserById(id, { password });
  redirect(withMsg("/team", error ? "error" : "msg", error ? "Could not reset the password." : "Password changed. Give the new password to them."));
}

export async function setPersonActive(form: FormData) {
  const me = await requireAdmin();
  const id = String(form.get("user_id"));
  const active = form.get("active") === "1";
  if (id === me.id) redirect(withMsg("/team", "error", "You can't turn off your own access."));
  const admin = supabaseAdmin();
  await admin.auth.admin.updateUserById(id, { ban_duration: active ? "none" : "876000h" });
  await admin.from("profiles").update({ active }).eq("id", id);
  revalidatePath("/team");
  redirect("/team");
}
