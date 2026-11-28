"use client";

import { useState } from "react";
import { supabase } from "@/data/cloud/client";

/** Email + password sign-in. There is no sign-up here: accounts are created in the Supabase dashboard. */
export function SignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    const { error } = await supabase().auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setError(error.status === 400 ? "Wrong email or password." : error.message);
  }

  const field =
    "mt-2 block w-full border-b border-border-strong bg-transparent pb-2 text-base outline-none transition-colors placeholder:text-fg-faint focus:border-accent";

  return (
    <main className="grid min-h-dvh place-items-center px-6">
      <form
        className="w-full max-w-sm"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <p className="anim-rise flex items-baseline gap-3">
          <span className="wordmark text-[18px]">SHYFT</span>
          <span className="font-serif text-[21px] italic text-fg-muted">Board</span>
        </p>
        <p className="eyebrow anim-rise mt-10" style={{ ["--d" as string]: "80ms" }}>
          Sign in
        </p>
        <label className="anim-rise mt-8 block" style={{ ["--d" as string]: "140ms" }}>
          <span className="label-caps text-fg-faint">Email</span>
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={field}
          />
        </label>
        <label className="anim-rise mt-6 block" style={{ ["--d" as string]: "200ms" }}>
          <span className="label-caps text-fg-faint">Password</span>
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={field}
          />
        </label>
        <p role="alert" aria-live="polite" className="mt-4 min-h-5 text-sm text-danger">
          {error}
        </p>
        <button
          disabled={busy}
          className="anim-rise label-caps mt-4 h-11 w-full rounded-[var(--radius)] bg-brand text-white transition-[background-color,transform] duration-300 ease-cine hover:bg-brand-hover active:scale-[0.98] disabled:opacity-60"
          style={{ ["--d" as string]: "260ms" }}
        >
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}
