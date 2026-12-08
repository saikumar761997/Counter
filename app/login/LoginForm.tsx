"use client";
import { useActionState } from "react";
import { signIn, type LoginState } from "./actions";

const initial: LoginState = { error: null };

export function LoginForm() {
  const [state, action, pending] = useActionState(signIn, initial);
  return (
    <form action={action} className="flex flex-col gap-5">
      <label className="flex flex-col gap-2">
        <span className="text-sm font-medium">Email or phone</span>
        <input
          name="id"
          autoComplete="username"
          autoCapitalize="none"
          required
          className="field"
          placeholder="(603) 555-0101"
        />
      </label>
      <label className="flex flex-col gap-2">
        <span className="text-sm font-medium">6-digit PIN</span>
        <input
          name="pin"
          type="password"
          inputMode="numeric"
          pattern="\d{6}"
          maxLength={6}
          autoComplete="current-password"
          required
          className="field tracking-[0.5em]"
        />
      </label>
      {state.error && (
        <p role="alert" className="text-warn font-medium">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className="btn-primary">
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
