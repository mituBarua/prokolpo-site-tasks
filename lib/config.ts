// Public Supabase settings (safe to ship to the browser; data is protected by RLS and
// role-checked functions). Env vars override them, e.g. for a test project.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://yvznvppjuyzlpdzgsqig.supabase.co";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "sb_publishable_ClhNBzgP9RiL-FZY-RDa7w_7wGH2JaO";
