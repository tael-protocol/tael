"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/atoms/Button";
import { Field } from "@/components/atoms/Field";
import { signIn } from "@/lib/auth/client";

/**
 * Sign-in.
 *
 * Deliberately only a sign-in form: accounts are provisioned per workspace
 * (ALLOW_SIGNUP is off in production), so a registration link would send
 * people down a path that ends at "your account is not in a workspace yet".
 */
export default function SignInForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;

    setBusy(true);
    setError(null);

    const { error: authError } = await signIn.email({ email: email.trim(), password });

    if (authError) {
      /* Never distinguish "no such account" from "wrong password" — the
       * difference tells an attacker which emails are registered. */
      setError("That email and password don't match an account.");
      setBusy(false);
      return;
    }

    // replace, not push: the back button should not return to a sign-in form
    // the user has already cleared.
    router.replace("/");
    router.refresh();
  };

  return (
    <form onSubmit={submit} className="w-full max-w-[340px]">
      <h1 className="text-[16px] font-semibold tracking-[-0.01em] text-ink">Sign in</h1>
      <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">Continue to your workspace.</p>

      <div className="mt-5 flex flex-col gap-3">
        <Field
          label="Email"
          type="email"
          value={email}
          required
          autoComplete="email"
          autoFocus
          onChange={(e) => setEmail(e.currentTarget.value)}
        />
        <Field
          label="Password"
          type="password"
          value={password}
          required
          autoComplete="current-password"
          onChange={(e) => setPassword(e.currentTarget.value)}
        />
      </div>

      {error ? (
        <p role="alert" className="mt-3 text-[12.5px] text-ink-2">
          {error}
        </p>
      ) : null}

      <Button type="submit" variant="primary" size="sm" disabled={busy} className="mt-4 w-full">
        {busy ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
