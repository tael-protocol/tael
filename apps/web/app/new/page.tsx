import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono } from "next/font/google";
import { AgentCanvas } from "./agent-canvas";
import { Signup } from "./signup";

const mono = IBM_Plex_Mono({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

// Work-in-progress landing page; keep it out of search until it replaces "/".
export const metadata: Metadata = {
  title: "New landing (WIP)",
  robots: { index: false, follow: false },
};

// This page has one look. It doesn't follow the visitor's light or dark system
// setting, so browser-drawn parts (the field, scrollbars) stay light too.
export const viewport: Viewport = { colorScheme: "only light" };

export default function NewLandingPage() {
  return (
    <main
      className={`${mono.variable} relative isolate grid min-h-[max(800px,100svh)] w-full place-items-center overflow-hidden bg-white text-[#0C0A08] [color-scheme:only_light] py-6 max-[600px]:min-h-[max(780px,100svh)]`}
    >
      <AgentCanvas />
      <Signup />
    </main>
  );
}
