import "server-only";
import { supabaseAdmin } from "./supabase/admin";

// PMS tables (projects, labourers, project_labourers, clients) hold money data, so the
// browser never reads them. Server code reads them with the service role, after the
// page has checked who is logged in, and only picks the columns this app needs.

export const ACTIVE_STATUSES = ["ongoing", "on_hold"];

export type Site = { id: string; name: string; engineer_id: string | null; site_address: string | null; status: string };
export type Labourer = { id: string; name: string; phone: string | null; trade: string | null; verified: boolean; added_by: string | null };

const SITE_COLS = "id, name, engineer_id, site_address, status";
const LAB_COLS = "id, name, phone, trade, verified, added_by";

export async function listSites(opts: { engineerId?: string } = {}): Promise<Site[]> {
  let q = supabaseAdmin().from("projects").select(SITE_COLS).is("voided_at", null).in("status", ACTIVE_STATUSES).order("name");
  if (opts.engineerId) q = q.eq("engineer_id", opts.engineerId);
  const { data } = await q;
  return (data ?? []) as Site[];
}

export async function getSite(id: string): Promise<Site | null> {
  const { data } = await supabaseAdmin().from("projects").select(SITE_COLS).eq("id", id).is("voided_at", null).maybeSingle();
  return (data as Site) ?? null;
}

export async function siteNames(ids: string[]): Promise<Map<string, string>> {
  const uniq = [...new Set(ids)];
  if (!uniq.length) return new Map();
  const { data } = await supabaseAdmin().from("projects").select("id, name").in("id", uniq);
  return new Map((data ?? []).map((p) => [p.id, p.name]));
}

export async function listLabourers(): Promise<Labourer[]> {
  const { data } = await supabaseAdmin().from("labourers").select(LAB_COLS).eq("active", true).is("voided_at", null).order("name");
  return (data ?? []) as Labourer[];
}

export async function labourersByIds(ids: string[]): Promise<Labourer[]> {
  const uniq = [...new Set(ids)];
  if (!uniq.length) return [];
  const { data } = await supabaseAdmin().from("labourers").select(LAB_COLS).in("id", uniq);
  return (data ?? []) as Labourer[];
}

// Mistri currently working at a site (PMS project_labourers, active rows).
export async function siteLabourers(projectId: string): Promise<Labourer[]> {
  const { data } = await supabaseAdmin().from("project_labourers").select("labourer_id").eq("project_id", projectId).eq("active", true);
  const ids = (data ?? []).map((r) => r.labourer_id);
  const labs = await labourersByIds(ids);
  return labs.filter((l) => l).sort((a, b) => a.name.localeCompare(b.name));
}

export async function labourerSiteIds(labourerId: string): Promise<string[]> {
  const { data } = await supabaseAdmin().from("project_labourers").select("project_id").eq("labourer_id", labourerId).eq("active", true);
  return (data ?? []).map((r) => r.project_id);
}

// Put a mistri on a site (adds or re-activates the PMS project_labourers row).
export async function addLabourerToSite(labourerId: string, projectId: string) {
  const admin = supabaseAdmin();
  const { data } = await admin.from("project_labourers").select("id, active").eq("project_id", projectId).eq("labourer_id", labourerId).maybeSingle();
  if (data) {
    if (!data.active) await admin.from("project_labourers").update({ active: true }).eq("id", data.id);
  } else {
    await admin.from("project_labourers").insert({ project_id: projectId, labourer_id: labourerId, active: true });
  }
}

export async function findLabourerByPhone(phoneDigits: string): Promise<Labourer | null> {
  if (!phoneDigits) return null;
  const all = await listLabourers();
  return all.find((l) => (l.phone ?? "").replace(/\D/g, "") === phoneDigits) ?? null;
}
