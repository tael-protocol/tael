import type { Metadata } from "next";
import SignOutButton from "@/components/site/SignOutButton";

export const metadata: Metadata = { title: "No workspace — Tael Agents" };

/**
 * A signed-in account that belongs to no workspace.
 *
 * A real state, not an error: the account exists but has not been provisioned.
 * Bouncing these people back to sign-in would loop them forever, since signing
 * in again is exactly what they just did.
 */
export default function NoWorkspacePage() {
  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-canvas px-6 text-ink">
      <div className="w-full max-w-[380px]">
        <h1 className="text-[22px] font-semibold tracking-[-0.02em]">No workspace yet</h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-ink-2">
          You&rsquo;re signed in, but your account hasn&rsquo;t been added to a workspace.
          Ask whoever invited you to add you, then reload this page.
        </p>
        <div className="mt-5">
          <SignOutButton />
        </div>
      </div>
    </main>
  );
}
