"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/atoms/Button";
import { signOut } from "@/lib/auth/client";

export default function SignOutButton() {
  const router = useRouter();

  return (
    <Button
      variant="secondary"
      size="sm"
      onClick={async () => {
        await signOut();
        // refresh() so the server layout re-evaluates the (now absent) session
        // rather than serving a cached authenticated render.
        router.replace("/sign-in");
        router.refresh();
      }}
    >
      Sign out
    </Button>
  );
}
