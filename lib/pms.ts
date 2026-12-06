import "server-only";
import { supabaseServer } from "./supabase/server";

// PMS tables (projects, labourers, project_labourers, clients) hold money data, so nothing
// reads them directly. These wrappers call role-checked database functions (st_*) that
// return only the columns this app needs. See supabase/migrations/*_pms_access.sql.

export type Site = { id: string; name: string; engineer_id: string | null; site_address: string | null; status: string };
export type Labourer = { id: string; name: string; phone: string | null; trade: string | null; verified: boolean; added_by: string | null };

export async function listSites(opts: { engineerId?: string } = {}): Promise<Site[]> {
  const sb = await supabaseServer();
  const { data } = await sb.rpc("st_sites", { p_engineer: opts.engineerId ?? null });
  return (data ?? []) as Site[];
}

export async function getSite(id: string): Promise<Site | null> {
  const sb = await supabaseServer();
  const { data } = await sb.rpc("st_site", { p_id: id });
  return ((data ?? []) as Site[])[0] ?? null;
}

export async function siteNames(ids: string[]): Promise<Map<string, string>> {
  const uniq = [...new Set(ids.filter(Boolean))];
  if (!uniq.length) return new Map();
  const sb = await supabaseServer();
  const { data } = await sb.rpc("st_site_names", { p_ids: uniq });
  return new Map(((data ?? []) as { id: string; name: string }[]).map((p) => [p.id, p.name]));
}

export async function listLabourers(): Promise<Labourer[]> {
  const sb = await supabaseServer();
  const { data } = await sb.rpc("st_labourers", { p_ids: null });
  return (data ?? []) as Labourer[];
}

export async function labourersByIds(ids: string[]): Promise<Labourer[]> {
  const uniq = [...new Set(ids.filter(Boolean))];
  if (!uniq.length) return [];
  const sb = await supabaseServer();
  const { data } = await sb.rpc("st_labourers", { p_ids: uniq });
  return (data ?? []) as Labourer[];
}

export async function siteLabourers(projectId: string): Promise<Labourer[]> {
  const sb = await supabaseServer();
  const { data } = await sb.rpc("st_site_labourers", { p_project: projectId });
  return (data ?? []) as Labourer[];
}

export async function labourerSiteIds(labourerId: string): Promise<string[]> {
  const sb = await supabaseServer();
  const { data } = await sb.rpc("st_labourer_sites", { p_labourer: labourerId });
  return ((data ?? []) as string[]);
}

export async function unverifiedLabourers(): Promise<{ id: string; name: string; phone: string | null; trade: string | null; added_by: string | null }[]> {
  const sb = await supabaseServer();
  const { data } = await sb.rpc("st_unverified_labourers");
  return data ?? [];
}

export async function findLabourerByPhone(digits: string): Promise<{ id: string; name: string; trade: string | null } | null> {
  if (!digits) return null;
  const sb = await supabaseServer();
  const { data } = await sb.rpc("st_find_labourer_by_phone", { p_digits: digits });
  return (data ?? [])[0] ?? null;
}
