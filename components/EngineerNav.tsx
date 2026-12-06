import Link from "next/link";

export default function EngineerNav({ active, siteId }: { active: "tasks" | "report"; siteId?: string }) {
  const item = "flex flex-col items-center gap-1 py-1.5 text-xs";
  return (
    <nav className="fixed bottom-0 inset-x-0 bg-white border-t border-line">
      <div className="max-w-md mx-auto grid grid-cols-2 px-2 pt-2 pb-[max(env(safe-area-inset-bottom),12px)]">
        <Link href={siteId ? `/e?site=${siteId}` : "/e"} className={`${item} ${active === "tasks" ? "text-brand font-bold" : "text-muted"}`}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" /></svg>
          Tasks
        </Link>
        <Link href={siteId ? `/e/report/${siteId}` : "/e"} className={`${item} ${active === "report" ? "text-brand font-bold" : "text-muted"}`}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5M10 13h6M10 17h6" /></svg>
          Report
        </Link>
      </div>
    </nav>
  );
}
