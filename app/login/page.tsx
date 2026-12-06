import { redirect } from "next/navigation";
import { getMe } from "@/lib/auth";
import LoginForm from "./LoginForm";

export default async function LoginPage() {
  if (await getMe()) redirect("/");
  return (
    <main className="min-h-dvh max-w-sm mx-auto px-6 pt-16 pb-8 flex flex-col gap-7">
      <div className="flex flex-col items-center gap-3">
        <img src="/logo.png" alt="Prokolpo" className="w-32 h-auto" />
        <p className="text-muted">Site Tasks</p>
      </div>
      <LoginForm />
      <p className="card px-4 py-3 text-sm text-ink2 leading-relaxed">
        Your phone number and password are given by Pratik. Forgot your password? Call Pratik.
      </p>
    </main>
  );
}
