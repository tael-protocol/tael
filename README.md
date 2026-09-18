# Tael Agents

Private agent dashboard for Tael, based on the Keizerworks dashboard kit.

The design system and primitives come from [Beautiful UI](https://github.com/slev12397/beautiful-ui) (MIT). This repo is **not a GitHub fork**.

PostHog is wired in. Copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` plus `NEXT_PUBLIC_POSTHOG_HOST`. Without those, the app still runs and analytics stays off.

- **Dashboard:** agent chat harness — `/`
- **Gallery:** every primitive as a live demo — `/gallery`

## Quick start

```bash
npm install
npm run dev
```

Open http://localhost:3000.

Stack: Next.js (App Router) · React · Tailwind CSS v4 · TypeScript.

## What to keep vs replace

Keep intact:

- `components/primitives/*` — thinking, streaming, approvals, tools, tables, prompt bar
- `app/globals.css` — `:root`, `.dark`, `@theme` tokens
- radii: chip 6 / control 8 / card 10 / window 14
- hairline borders and restrained shadows
- fonts: Inter + JetBrains Mono in `app/layout.tsx`

Replace when wiring the Tael agent:

| Demo seam | Replace with |
| --- | --- |
| `SCENARIOS` / `matchScenario` in `components/site/AgentHarness.tsx` | Tael agent request per user message |
| `StreamingText` / `StreamLine` | token stream |
| `ThinkingState` | reasoning / step events |
| `ToolChips` | tool-call events |
| `ApprovalCard` | human-in-the-loop confirmations |

## License

MIT. Original Beautiful UI copyright is preserved in `LICENSE`.
