import { requireEngineer } from "@/lib/auth";

export default async function EngineerLayout({ children }: { children: React.ReactNode }) {
  await requireEngineer();
  return <div className="min-h-dvh max-w-md mx-auto bg-paper">{children}</div>;
}
