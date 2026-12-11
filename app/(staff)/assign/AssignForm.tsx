"use client";
import { useState } from "react";
import { assignTasks } from "../actions";

type Site = { id: string; name: string; engineer_id: string | null };
type Engineer = { id: string; full_name: string; sites: number };

export default function AssignForm({ sites, engineers, initialSite }: { sites: Site[]; engineers: Engineer[]; initialSite?: string }) {
  const [mode, setMode] = useState<"old" | "new">("old");
  const [siteId, setSiteId] = useState(initialSite ?? "");
  const [changeEng, setChangeEng] = useState(false);
  const [rows, setRows] = useState([{ k: 1 }, { k: 2 }]);
  const [next, setNext] = useState(3);
  const site = sites.find((s) => s.id === siteId);
  const eng = engineers.find((e) => e.id === site?.engineer_id);
  const needEngineer = mode === "old" && site && !site.engineer_id;
  const showEngSelect = mode === "new" || changeEng || needEngineer;
  const engName = mode === "old" && !changeEng ? eng?.full_name : null;

  const tab = (m: "old" | "new", label: string) => (
    <button type="button" onClick={() => setMode(m)} aria-pressed={mode === m}
      className={`min-h-11 rounded-lg text-sm font-semibold ${mode === m ? "bg-white shadow-sm" : ""}`}>{label}</button>
  );

  return (
    <form action={assignTasks} className="flex flex-col gap-5">
      <input type="hidden" name="mode" value={mode} />
      <section className="card p-5 flex flex-col gap-4">
        <h2 className="text-base font-bold">1. Site</h2>
        <div className="grid grid-cols-2 gap-1.5 bg-line2 p-1 rounded-xl">{tab("old", "Existing site")}{tab("new", "New site")}</div>

        {mode === "old" ? (
          <label className="label">Choose site
            <select name="project_id" value={siteId} onChange={(e) => { setSiteId(e.target.value); setChangeEng(false); }} required className="input font-normal">
              <option value="">Choose…</option>
              {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="label">Site name
              <input name="site_name" required placeholder="e.g. Khulshi flat" className="input font-normal" />
            </label>
            <label className="label">Client name
              <input name="client_name" required placeholder="Client's name" className="input font-normal" />
            </label>
            <p className="text-[13px] text-muted sm:col-span-2">This also creates the project in the PMS. Fill in the contract amount there.</p>
          </div>
        )}

        {mode === "old" && site && !showEngSelect && (
          <div className="flex items-center gap-3 bg-brand-tint rounded-xl px-4 py-3">
            <div>
              <p className="text-xs text-ink2">Site engineer (already on this site)</p>
              <p className="font-bold">{engName}</p>
            </div>
            <button type="button" onClick={() => setChangeEng(true)} className="btn btn-plain ml-auto text-[13px]">Change</button>
          </div>
        )}

        {showEngSelect && (
          <label className="label">Site engineer
            <select name="engineer_id" required defaultValue={changeEng ? site?.engineer_id ?? "" : ""} className="input font-normal">
              <option value="">Choose engineer</option>
              {engineers.map((e) => <option key={e.id} value={e.id}>{e.full_name} · {e.sites} site{e.sites === 1 ? "" : "s"} now</option>)}
            </select>
            <span className="text-[13px] font-normal text-muted">This engineer stays on the site for all future tasks.</span>
          </label>
        )}
      </section>

      <section className="card p-5 flex flex-col gap-3">
        <h2 className="text-base font-bold">2. Tasks</h2>
        <div className="hidden sm:flex gap-2 text-xs text-muted"><span className="flex-1">What needs to be done</span><span className="w-40">Finish by</span><span className="w-11" /></div>
        {rows.map((r, i) => (
          <div key={r.k} className="flex flex-wrap sm:flex-nowrap gap-2 items-center pb-2 sm:pb-0 border-b sm:border-0 border-line2">
            <input name="title" required={i === 0} placeholder={`Task ${i + 1}: what needs to be done`} aria-label={`Task ${i + 1}`} className="input flex-1 min-w-[12rem] basis-full sm:basis-auto" />
            <input name="due" type="date" aria-label={`Task ${i + 1} finish by`} className="input w-auto flex-1 sm:flex-none sm:w-40" />
            <button type="button" aria-label="Remove task" disabled={rows.length === 1}
              onClick={() => setRows(rows.filter((x) => x.k !== r.k))}
              className="w-11 h-11 shrink-0 rounded-lg border border-line bg-white text-lg text-muted disabled:opacity-40">×</button>
          </div>
        ))}
        <button type="button" onClick={() => { setRows([...rows, { k: next }]); setNext(next + 1); }}
          className="min-h-12 rounded-xl border border-dashed border-brand bg-brand-tint text-brand text-sm font-semibold">+ Add another task</button>
      </section>

      <div className="flex justify-end gap-2.5">
        <a href="/dashboard" className="btn btn-plain">Cancel</a>
        <button className="btn">Assign {rows.length} task{rows.length === 1 ? "" : "s"}{engName ? ` to ${engName}` : ""}</button>
      </div>
    </form>
  );
}
