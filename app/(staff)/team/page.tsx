import { requireAdmin } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import StaffShell from "@/components/StaffShell";
import { Badge } from "@/components/ui";
import { createPerson, resetPassword, setPersonActive } from "../actions";
import { listSites } from "@/lib/pms";

const ROLE_LABEL = { admin: "Admin", manager: "Manager", engineer: "Site engineer" } as const;

// Readable but hard to guess: 3 words + 2 digits, about 16 characters.
function suggestPassword() {
  const words = ["kath", "rong", "tiles", "board", "matha", "deyal", "jhal", "pani", "dorja", "janala", "chad", "mati", "lal", "nil", "sobuj", "holud"];
  const pick = () => words[crypto.getRandomValues(new Uint32Array(1))[0] % words.length];
  return `${pick()}-${pick()}-${pick()}-${10 + (crypto.getRandomValues(new Uint32Array(1))[0] % 90)}`;
}

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ msg?: string; error?: string }> }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const sb = await supabaseServer();
  const [{ data: people }, sites] = await Promise.all([
    sb.from("profiles").select("id, full_name, phone, role, active").order("role").order("full_name"),
    listSites(),
  ]);
  const siteNames = (id: string) => sites.filter((s) => s.engineer_id === id).map((s) => s.name).join(", ");

  return (
    <StaffShell me={me} active="/team">
      <div>
        <h1 className="text-[26px] font-bold">Team &amp; access</h1>
        <p className="text-sm text-ink2">Only admins (Pratik, Mitu) can add people and set passwords. Nobody can sign up on their own.</p>
      </div>
      {sp.msg && <p className="rounded-lg bg-ok-bg text-ok text-sm font-semibold px-3 py-2">{sp.msg}</p>}
      {sp.error && <p className="rounded-lg bg-warn-bg text-warn text-sm px-3 py-2" role="alert">{sp.error}</p>}

      <div className="flex flex-wrap gap-6 items-start">
        <section className="flex-[999_1_560px] min-w-0 card overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-sm">
            <thead><tr className="text-xs text-muted text-left">
              <th className="font-medium px-4 py-2.5 border-b border-line">Name</th>
              <th className="font-medium px-3 py-2.5 border-b border-line">Role</th>
              <th className="font-medium px-3 py-2.5 border-b border-line">Login phone</th>
              <th className="font-medium px-3 py-2.5 border-b border-line">Sites</th>
              <th className="font-medium px-3 py-2.5 border-b border-line">Access</th>
              <th className="border-b border-line" />
            </tr></thead>
            <tbody>
              {(people ?? []).map((p) => (
                <tr key={p.id} className="border-b border-line2 last:border-0 align-top">
                  <td className="px-4 py-3 font-semibold">{p.full_name}</td>
                  <td className="px-3 py-3 text-ink2">{ROLE_LABEL[p.role as keyof typeof ROLE_LABEL]}</td>
                  <td className="px-3 py-3 text-ink2">{p.phone ?? "email login"}</td>
                  <td className="px-3 py-3 text-ink2">{p.role === "engineer" ? siteNames(p.id) || "—" : "All sites"}</td>
                  <td className="px-3 py-3"><Badge tone={p.active ? "ok" : "plain"}>{p.active ? "Active" : "Off"}</Badge></td>
                  <td className="px-3 py-2 text-right">
                    <details className="inline-block text-left">
                      <summary className="list-none cursor-pointer btn btn-plain text-[13px]">Reset password</summary>
                      <form action={resetPassword} className="flex gap-2 mt-2">
                        <input type="hidden" name="user_id" value={p.id} />
                        <input name="password" defaultValue={suggestPassword()} aria-label="New password" className="input text-sm w-36" />
                        <button className="btn text-[13px]">Save</button>
                      </form>
                    </details>
                    {p.id !== me.id && (
                      <form action={setPersonActive} className="inline-block ml-1">
                        <input type="hidden" name="user_id" value={p.id} />
                        <input type="hidden" name="active" value={p.active ? "0" : "1"} />
                        <button className={`text-[13px] font-semibold px-2 py-2.5 ${p.active ? "text-warn" : "text-brand"}`}>{p.active ? "Turn off" : "Turn on"}</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <aside className="flex-[1_1_320px] flex flex-col gap-4">
          <form action={createPerson} className="card p-5 flex flex-col gap-3.5">
            <h2 className="text-base font-bold">Add a person</h2>
            <label className="label">Name<input name="full_name" required className="input font-normal" /></label>
            <label className="label">Phone (used to log in)<input name="phone" type="tel" inputMode="numeric" required placeholder="01XXXXXXXXX" className="input font-normal" /></label>
            <fieldset className="flex flex-col gap-1.5">
              <legend className="text-sm font-semibold mb-1.5">Role</legend>
              <div className="grid grid-cols-3 gap-1.5">
                {(["engineer", "manager", "admin"] as const).map((r) => (
                  <label key={r} className="cursor-pointer">
                    <input type="radio" name="role" value={r} defaultChecked={r === "engineer"} className="peer sr-only" />
                    <span className="flex items-center justify-center min-h-11 rounded-lg border border-field text-[13px] font-semibold peer-checked:bg-brand-soft peer-checked:border-brand peer-checked:text-brand">{ROLE_LABEL[r]}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="label">Password
              <input name="password" defaultValue={suggestPassword()} required minLength={8} className="input font-normal" />
              <span className="text-xs font-normal text-muted">Give this to them yourself. There is no option in the app to change it.</span>
            </label>
            <button className="btn">Create account</button>
          </form>
          <div className="card p-5 flex flex-col gap-2 text-sm leading-relaxed">
            <h2 className="text-base font-bold">Who can do what</h2>
            <p><b>Admin (Pratik, Mitu):</b> everything, including adding people, passwords and turning access off.</p>
            <p><b>Manager (Moon):</b> sees all sites, assigns tasks, puts engineers on sites, checks reports. Can&apos;t create logins.</p>
            <p><b>Site engineer:</b> sees only their own sites. Updates tasks, sends reports, writes problems.</p>
          </div>
        </aside>
      </div>
    </StaffShell>
  );
}
