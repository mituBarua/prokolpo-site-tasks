import Link from "next/link";

export function Brand({ small = false }: { small?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <img src="/logo-mark.png" alt="" className={small ? "h-6 w-auto" : "h-7 w-auto"} />
      <span className={`font-extrabold tracking-wider text-wordmark ${small ? "text-[15px]" : "text-[17px]"}`}>PROKOLPO</span>
      {!small && <span className="text-sm text-muted">Site Tasks</span>}
    </span>
  );
}

type Tone = "ok" | "warn" | "half" | "plain" | "brand";
const tones: Record<Tone, string> = {
  ok: "bg-ok-bg text-ok",
  warn: "bg-warn-bg text-warn",
  half: "bg-half-bg text-half",
  plain: "bg-line2 text-ink2",
  brand: "bg-brand-soft text-brand",
};

export function Badge({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return <span className={`inline-block whitespace-nowrap text-xs font-semibold px-2.5 py-1 rounded-full ${tones[tone]}`}>{children}</span>;
}

export function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={`inline-flex items-center min-h-11 px-4 rounded-full text-sm font-semibold border whitespace-nowrap ${
        active ? "bg-brand border-brand text-white" : "bg-white border-field text-ink"
      }`}
    >
      {children}
    </Link>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted py-6 text-center">{children}</p>;
}
