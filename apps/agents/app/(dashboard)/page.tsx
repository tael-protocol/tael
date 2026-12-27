import type { Metadata } from "next";
import { Suspense } from "react";
import AgentHarness from "@/components/site/AgentHarness";

export const metadata: Metadata = {
  title: "Tael Agents",
  description:
    "Tael agent dashboard. Primitives stay the rendering layer; wire the Tael agent in the harness.",
};

export default function Home() {
  return (
    <Suspense>
      <AgentHarness />
    </Suspense>
  );
}
