# @tael/agents

Next.js 15 + React 19 + Tailwind v4 dashboard. Dev server: `pnpm --filter @tael/agents dev` (port 3005).

## Design work

When the user raises anything about design — UI polish, component styling,
spacing, color, typography, animation, motion, or "does this feel right" —
**invoke the `emil-design-eng` skill via the Skill tool before proposing or
writing changes**, and ground the recommendation in its guidance.

Read the existing implementation first and follow the pattern already in the
repo. Match it rather than introducing a new approach.

## Theming rules

The app has light and dark themes, switched by a `.dark` class on an ancestor
(`@custom-variant dark` in `app/globals.css`). Every visual change must work in
both. Dark mode is easy to break and easy to miss, because the dev server and
most screenshots default to light.

- **Never hardcode a hex color in a component.** Color belongs in
  `app/globals.css`, referenced from the component by a semantic class name.
- **Never pair a theme token with a fixed color.** `text-ink` on a hardcoded
  light background is the classic failure: `--ink` inverts in dark mode, the
  background does not, and the text disappears. This exact bug shipped in
  `ContentStatusPill`.
- Prefer the existing tokens (`--ink`, `--surface`, `--line`, `--field`, …) and
  the `--tag-base` + `color-mix()` derivation used by `.records-tag` and
  `.filter-status-*`. A derived color adapts to both themes for free.
- When a component genuinely needs its own palette, give it a
  `COMPONENT-SPECIFIC — <Component>` block in `globals.css` with explicit light
  rules and a matching `.dark` override. See the ContentLibrary block.

## globals.css layout

Organized as a generic foundation (tokens, `@theme`, base rules) followed by
`COMPONENT-SPECIFIC` blocks, each with a banner comment saying it should be
copied only alongside its component. Keep new component styles in that form and
do not add component styles to the foundation section.

## Verifying

`pnpm --filter @tael/agents dev` is the app. Check a change in **both** themes before calling it
done — toggling the theme is the only way to catch the class of bug above.
