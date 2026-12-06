"use client";
import { useState } from "react";

export default function ProgressStepper({ initial }: { initial: number }) {
  const [v, setV] = useState(initial);
  const set = (n: number) => setV(Math.max(0, Math.min(100, n)));
  return (
    <div className="flex flex-col gap-3.5">
      <input type="hidden" name="progress" value={v} />
      <div className="flex items-center gap-3">
        <button type="button" aria-label="Less" onClick={() => set(v - 10)} className="w-14 h-14 rounded-xl border border-field bg-white text-2xl">−</button>
        <output className="flex-1 text-center text-[34px] font-extrabold text-brand" aria-live="polite">{v}%</output>
        <button type="button" aria-label="More" onClick={() => set(v + 10)} className="w-14 h-14 rounded-xl border border-field bg-white text-2xl">+</button>
      </div>
      <div className="h-2.5 rounded-full bg-line2"><div className="h-2.5 rounded-full bg-brand transition-all" style={{ width: `${v}%` }} /></div>
      <button type="button" onClick={() => set(100)} className="min-h-11 rounded-xl border border-ok bg-ok-bg text-ok font-semibold text-sm">Task finished (100%)</button>
    </div>
  );
}
