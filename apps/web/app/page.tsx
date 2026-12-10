import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono } from "next/font/google";
import { AgentCanvas } from "./_components/landing/agent-canvas";
import { Signup } from "./_components/landing/signup";

const mono = IBM_Plex_Mono({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

const TITLE = "Tael — Conversational agents for human and AI";
const DESCRIPTION = "Tael builds conversational agents for human and AI. Apply for early access.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  openGraph: {
    type: "website",
    url: "/",
    siteName: "Tael",
    title: TITLE,
    description: DESCRIPTION,
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

// This page has one look. It doesn't follow the visitor's light or dark system
// setting, so browser-drawn parts (the field, scrollbars) stay light too.
export const viewport: Viewport = { colorScheme: "only light" };

export default function HomePage() {
  return (
    <main
      className={`${mono.variable} relative isolate grid min-h-[max(800px,100svh)] w-full place-items-center overflow-hidden bg-white text-[#0C0A08] [color-scheme:only_light] py-6 max-[600px]:min-h-[max(780px,100svh)]`}
    >
      <AgentCanvas />
      <Signup />
    </main>
  );
}
