import type { Metadata } from "next";
import SignInForm from "@/components/site/SignInForm";

export const metadata: Metadata = { title: "Sign in — Tael Agents" };

export default function SignInPage() {
  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-canvas px-6 text-ink">
      <SignInForm />
    </main>
  );
}
