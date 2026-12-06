"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdmin, requireStaff } from "@/lib/auth";
import { phoneDigits, phoneToLogin } from "@/lib/util";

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

// ---------- mistri ----------
export async function confirmMistri(form: FormData) {
  await requireStaff();
  const sb = await supabaseServer();
  await sb.from("mistri").update({ verified: true }).eq("id", String(form.get("mistri_id")));
  revalidatePath("/", "layout");
  redirect(back(form, "/dashboard"));
}

export async function saveMistri(form: FormData) {
  await requireStaff();
  const sb = await supabaseServer();
  const id = String(form.get("mistri_id") ?? "");
  const row = {
    name: String(form.get("name") ?? "").trim(),
    phone: phoneDigits(String(form.get("phone") ?? "")) || null,
    trade: String(form.get("trade") ?? "").trim() || null,
    current_project_id: String(form.get("current_project_id") ?? "") || null,
    is_active: form.get("is_active") === "on",
    verified: true,
  };
  const url = back(form, "/mistri");
  if (!row.name) redirect(withMsg(url, "error", "Name is required."));
  const { error } = id ? await sb.from("mistri").update(row).eq("id", id) : await sb.from("mistri").insert(row);
  if (error) redirect(withMsg(url, "error", error.code === "23505" ? "Another mistri already has this phone number." : "Could not save."));
  revalidatePath("/", "layout");
  redirect(withMsg(url, "msg", "Saved."));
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
    if (!name || !engineerId) redirect(withMsg("/assign", "error", "New site needs a name and a site engineer."));
    const { data, error } = await sb.from("projects").insert({ name, engineer_id: engineerId }).select("id").single();
    if (error || !data) redirect(withMsg("/assign", "error", "Could not create the site."));
    projectId = data.id;
  } else {
    if (!projectId) redirect(withMsg("/assign", "error", "Choose a site."));
    if (engineerId) await sb.from("projects").update({ engineer_id: engineerId }).eq("id", projectId);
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

export async function setSiteActive(form: FormData) {
  await requireStaff();
  const sb = await supabaseServer();
  await sb.from("projects").update({ is_active: form.get("active") === "1" }).eq("id", String(form.get("project_id")));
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
