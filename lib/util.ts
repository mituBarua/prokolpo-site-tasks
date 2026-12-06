// Dates are Bangladesh time throughout.
const TZ = "Asia/Dhaka";

export function bdToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}

export function addDays(iso: string, n: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Pay week runs Saturday to Friday.
export function weekStart(iso: string): string {
  const d = new Date(iso + "T00:00:00Z");
  const back = (d.getUTCDay() + 1) % 7; // Sat=0
  return addDays(iso, -back);
}

export function fmtDay(iso: string): string {
  return new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

export function fmtTime(ts: string): string {
  return new Date(ts).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: TZ });
}

export function phoneDigits(phone: string): string {
  return phone.replace(/\D/g, "");
}

// Phone number is the login. Stored in Supabase Auth as an email-style id.
export function phoneToLogin(phone: string): string {
  return `${phoneDigits(phone)}@prokolpo.app`;
}

export type Role = "admin" | "manager" | "engineer";
