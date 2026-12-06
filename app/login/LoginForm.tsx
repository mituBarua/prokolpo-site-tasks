"use client";
import { useActionState } from "react";
import { login } from "./actions";

export default function LoginForm() {
  const [error, action, pending] = useActionState(login, null);
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="label">Phone number
        <input name="phone" type="tel" inputMode="numeric" autoComplete="username" placeholder="01XXXXXXXXX" className="input" required />
      </label>
      <label className="label">Password
        <input name="password" type="password" autoComplete="current-password" className="input" required />
      </label>
      {error && <p className="text-sm text-warn bg-warn-bg rounded-lg px-3 py-2" role="alert">{error}</p>}
      <button className="btn h-13 text-base" disabled={pending}>{pending ? "Logging in…" : "Log in"}</button>
    </form>
  );
}
