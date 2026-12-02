# Architecture

This document explains how the Tael monorepo is structured and _why_. It is the reference for every
engineer working here: what each folder is for, where new code belongs, and the conventions that keep
the codebase coherent as the team grows past 20 engineers.

> **Status:** six apps and nine packages, all with real consumers. The payment rail (x402, Stellar
> settlement, the gateway, the SDK) is live on mainnet; the dashboard, the product agents, and the
> first-party capability service are in production. We deliberately have **no placeholder packages**:
> a workspace exists only when it has a single nameable responsibility and at least one consumer.
> Work that is designed-for but not built is listed under
> [Deferred workspaces](#deferred-workspaces), never scaffolded.

---

## Table of contents

1. [Principles](#principles)
2. [Why Turborepo + pnpm](#why-turborepo--pnpm)
3. [Repository layout](#repository-layout)
4. [Folder-by-folder](#folder-by-folder)
5. [Package boundaries & dependency graph](#package-boundaries--dependency-graph)
6. [Domain-Driven Design & feature modules](#domain-driven-design--feature-modules)
7. [Dashboard architecture](#dashboard-architecture)
8. [Product agents & delivery channels](#product-agents--delivery-channels)
9. [Just-in-Time packages (build & DX)](#just-in-time-packages-build--dx)
10. [Environment variables](#environment-variables)
11. [Deployment](#deployment)
12. [Testing](#testing)
13. [Linting & formatting](#linting--formatting)
14. [CI/CD](#cicd)
15. [Release workflow](#release-workflow)
16. [Coding standards & naming conventions](#coding-standards--naming-conventions)
17. [Deferred workspaces](#deferred-workspaces)
18. [Recreate from scratch](#recreate-from-scratch)

---

## Principles

- **Clear package boundaries.** Every package has one nameable responsibility. If you can't say what
  a package is _for_ in a sentence, it shouldn't exist.
- **Domain-driven, feature-first.** Business logic is organized by domain (wallets, payments), not by
  technical layer. A domain owns its schema, service, and persistence in one folder.
- **Minimal abstractions.** No indirection until a second consumer forces it. We extract shared code
  when duplication is real, not anticipated.
- **Separation of concerns.** Infrastructure, blockchain, payments, SDKs, frontend, and business logic
  live in distinct, independently-testable units.
- **Modular monolith, not microservices.** Domains are modules inside one deployable API. We add
  services only when scaling _demands_ it, never by default.
- **Great DX & fast local dev.** Zero build step for local development (see
  [Just-in-Time packages](#just-in-time-packages-build--dx)); one command runs everything.

## Why Turborepo + pnpm

- **pnpm workspaces** give content-addressed, disk-efficient installs and strict, non-flat
  `node_modules` (a package can only import what it declares). A single **catalog** in
  `pnpm-workspace.yaml` pins every third-party version once, eliminating drift across workspaces.
- **Turborepo** provides task orchestration with content-hash caching and correct topological
  ordering. `turbo run build` only rebuilds what changed; CI caching makes PRs fast.

## Repository layout

```text
tael-protocol/
├─ apps/                     # Deployable applications (not published to npm)
│  ├─ api/                   # @tael/api     — Hono + tRPC modular monolith; the paid gateway
│  ├─ capabilities/          # capabilities  — Tael's own first-party Stellar capabilities
│  ├─ chat/                  # chat          — chat.taelprotocol.xyz, the signed-in assistant
│  ├─ dashboard/             # dashboard     — Next.js 15 product console + Studio
│  ├─ discord-bot/           # discord-bot   — calls capabilities from Discord
│  └─ web/                   # web           — Next.js 15 marketing site + site agent
├─ packages/                 # Published libraries + shared config (@tael/*)
│  ├─ auth/                  # @tael/auth     — Sign-In-With-Stellar sessions (edge-safe)
│  ├─ claude/                # @tael/claude   — Anthropic client + AI helpers
│  ├─ config/                # @tael/config   — tsconfig/eslint/prettier/tailwind presets
│  ├─ database/              # @tael/database — Drizzle schema + encrypted secrets
│  ├─ payments/              # @tael/payments — x402 / HTTP-402 protocol
│  ├─ sdk/                   # @tael/sdk      — the tael() developer SDK
│  ├─ stellar/               # @tael/stellar  — USDC settlement + payment verification
│  ├─ types/                 # @tael/types    — shared domain kernel (value objects, zod, errors)
│  └─ ui/                    # @tael/ui       — shared React components (shadcn/ui)
├─ docs/                     # Engineering design specs for planned work
├─ .changeset/               # Versioning & changelog (Changesets)
├─ .github/                  # CI, release workflows, keep-warm ping
├─ .vscode/                  # Recommended extensions + workspace settings
├─ ARCHITECTURE.md           # This document
├─ CONTRIBUTING.md           # How to work in this repo
├─ package.json              # Root scripts (delegate to turbo) + repo-wide devDeps
├─ pnpm-workspace.yaml       # Workspace globs + dependency catalog
├─ railway.json              # Build/start config for the API as a Node service
└─ turbo.json                # Task pipeline (build/dev/test/typecheck/clean) + globalEnv
```

## Folder-by-folder

### `apps/`

- **Why it exists:** Runnable, deployable products. Each app is a composition root — it wires
  `packages/*` together and owns its own configuration and lifecycle.
- **Belongs here:** Next.js/Node applications; app-specific routes, pages, servers, and env schemas.
- **Never here:** Reusable library code (extract to `packages/*`); anything another app would import.
  Apps never import each other.

### `apps/api`

- **Why:** The backend — a **modular monolith** on Hono (HTTP) + tRPC (typed RPC) — and the **paid
  gateway** that fronts every capability call.
- **Belongs:** Feature modules under `src/modules/*` (`capabilities`, `gateway`, `keys`, `payments`,
  `wallets`), the tRPC router, the composition root (`container.ts`), env validation (`env.ts`).
- **Never:** Chain-specific code (belongs in `@tael/stellar`), payment-protocol wire format (belongs
  in `@tael/payments`), or shared domain types (belong in `@tael/types`).

### `apps/capabilities`

- **Why:** Tael's own first-party capabilities — a small service of Stellar-native endpoints
  published to the marketplace like any third-party one. It proves the SDK against real traffic.
- **Belongs:** One folder per capability under `src/capabilities/`, collected into
  `registry.generated.ts` by `assemble.ts`, plus the `publish.ts` script that lists them on-chain.
- **Never:** Gateway, billing, or settlement logic. It is a supplier that happens to be ours, and it
  earns through the same `@tael/sdk` wrapper every publisher uses.

### `apps/chat`

- **Why:** The signed-in assistant, where a user talks to Tael itself and can search the marketplace,
  inspect capabilities, and mint API keys in conversation. Built and runnable locally; intended for
  `chat.taelprotocol.xyz` but **not deployed yet**.
- **Belongs:** Feature modules (`features/{auth,chat,keys,threads}`), the streaming chat route, the
  system prompt.
- **Never:** Product-agent logic (that is the dashboard's Studio) or payment internals.

### `apps/dashboard`

- **Why:** The primary product surface (Next.js 15 App Router) — wallets, capabilities, agents,
  revenue, and the **Studio** where a project builds its own agent. See
  [Dashboard architecture](#dashboard-architecture).
- **Belongs:** Route groups, layouts, feature modules (`features/*`), app-shell components, the auth
  middleware shell.
- **Never:** Reusable components (those go in `@tael/ui`).

### `apps/discord-bot`

- **Why:** Brings capability calls into Discord — slash commands, DM wallet connect, and paid actions
  confirmed before they run.
- **Belongs:** Command definitions, rate limiting, the thin Tael client.
- **Never:** Business logic. It is a transport; the dashboard and gateway own behaviour.

### `apps/web`

- **Why:** The public marketing site (Next.js 15 App Router), plus the site agent that answers
  visitors' questions.
- **Belongs:** Pages, layouts, marketing components, the agent route and its knowledge file.
- **Never:** Business logic or direct database access. It intentionally depends on **no** `@tael/*`
  package, so it stays deployable and fast on its own.

### `packages/`

- **Why it exists:** Reusable, independently-versioned libraries and shared tooling. This is where the
  system's real capabilities live.
- **Belongs here:** Code imported by more than one workspace, or published to npm as `@tael/*`.
- **Never here:** App-specific code, or a "utils"/"common" junk drawer. Each package earns its place.

### `packages/config`

- **Why:** One source of truth for tooling so every workspace lints, formats, and compiles identically.
- **Belongs:** `tsconfig` presets, the flat ESLint config, the Prettier config, the Tailwind preset.
- **Never:** Runtime code or business logic. It ships config, nothing else.

### `packages/types`

- **Why:** The **shared domain kernel** — the vocabulary every layer agrees on.
- **Belongs:** Value objects (`Money`), zod schemas + inferred types (wallet, capability, payment,
  policy), and the `TaelError` taxonomy.
- **Never:** I/O, side effects, framework code, or an import of any other `@tael/*` package. It is the
  root of the dependency graph and depends only on `zod`.

### `packages/payments`

- **Why:** The x402 / HTTP-402 payment protocol, typed end to end.
- **Belongs:** 402 challenge construction, `X-PAYMENT` encode/decode, and verification _orchestration_
  through a `PaymentVerifier` port.
- **Never:** Blockchain calls, HTTP framework code, persistence. It owns the protocol envelope, not
  settlement.

### `packages/stellar`

- **Why:** Stellar/Soroban settlement primitives — the blockchain layer.
- **Belongs:** USDC asset construction, network config, hot-wallet provisioning, payment submission,
  DEX swaps, wallet-signature verification, and the hardened on-chain payment verifier.
- **Never:** x402 logic or HTTP. It knows nothing about payments as a protocol — the API composes the
  two.

### `packages/sdk`

- **Why:** The developer-facing SDK: wrap any handler with payments in one call, and buy or publish
  capabilities from code.
- **Belongs:** The `tael()` wrapper and the `Tael` client, over the Web `Request`/`Response` standard.
- **Never:** Chain-specific settlement (injected via a verifier) or protocol internals (owned by
  `@tael/payments`). It depends on **no** other `@tael/*` package, so npm consumers install one thing.

### `packages/database`

- **Why:** Persistence — the Drizzle schema and Postgres client behind the API's repository ports.
- **Belongs:** Table definitions (`src/schema/*`: users, wallets, capabilities, payments, agents,
  api-keys, products, channel-links, chat, reviews, pending-action-confirms), relations, the client,
  migrations, and AES-256-GCM encryption for stored secrets.
- **Never:** Business logic. It returns rows; services decide what they mean.

### `packages/auth`

- **Why:** Sign-In-With-Stellar primitives — challenge generation + session tokens (JWT via `jose`).
  The wallet is the identity; no passwords.
- **Belongs:** `createChallenge` / `verifyChallengeToken`, `createSessionToken` / `verifySessionToken`.
- **Never:** the Stellar SDK. It is deliberately **`jose`-only and edge-safe** so `verifySessionToken`
  can run in Next.js middleware. Wallet-**signature** verification lives in `@tael/stellar`
  (`verifySignedMessage`); the dashboard's `/api/auth/verify` route composes the two on Node.

### `packages/claude`

- **Why:** One place that knows how to talk to Anthropic, so model choice and usage accounting aren't
  scattered across apps.
- **Belongs:** The lazily-constructed client and the pinned model id (`client.ts`), AI helpers such as
  capability FAQ generation (`faq.ts`), and usage accounting (`usage.ts`).
- **Never:** Prompts that belong to a product surface. A site or product agent owns its own prompt;
  this package owns the transport.

### `packages/ui`

- **Why:** Shared React components (shadcn/ui: Radix + Tailwind + CVA) for every frontend. Justified
  once a second frontend needed the same components.
- **Belongs:** Reusable presentational components, the `cn()` helper, and the theme tokens
  (`globals.css`). Ships **source**; consumers compile it via Next's `transpilePackages`.
- **Never:** Data fetching, business logic, or app-specific composition (those live in an app's
  `features/`).

## Package boundaries & dependency graph

Dependencies flow **one way**: apps → libraries → the shared kernel. There are no cycles, and
`exports` maps forbid deep imports (`@tael/x/src/...`), so refactors inside a package never leak.

```mermaid
graph TD
  types["@tael/types<br/><i>domain kernel</i>"]
  payments["@tael/payments<br/><i>x402 protocol</i>"]
  stellar["@tael/stellar<br/><i>blockchain</i>"]
  database["@tael/database<br/><i>Drizzle + Postgres</i>"]
  auth["@tael/auth<br/><i>SIWS (jose)</i>"]
  claude["@tael/claude<br/><i>Anthropic</i>"]
  sdk["@tael/sdk<br/><i>developer SDK</i>"]
  ui["@tael/ui<br/><i>shared UI</i>"]
  api["apps/api<br/><i>gateway + domains</i>"]
  dashboard["apps/dashboard<br/><i>console + Studio</i>"]
  chat["apps/chat<br/><i>assistant</i>"]
  capabilities["apps/capabilities<br/><i>first-party supply</i>"]
  discord["apps/discord-bot<br/><i>Discord transport</i>"]
  web["apps/web<br/><i>marketing + site agent</i>"]

  payments --> types
  stellar --> types
  database --> types
  auth --> types
  claude --> types

  api --> payments
  api --> stellar
  api --> database
  api --> sdk
  api --> types

  dashboard --> ui
  dashboard --> auth
  dashboard --> claude
  dashboard --> database
  dashboard --> stellar
  dashboard --> types

  chat --> ui
  chat --> auth
  chat --> claude
  chat --> database
  chat --> stellar
  chat --> types

  capabilities --> sdk
  discord --> sdk
```

`@tael/config` is a **dev-only** dependency of every workspace (tooling presets), so it's omitted from
the runtime graph above. `apps/web` has no `@tael/*` runtime dependency at all. Key rules enforced by
this shape:

- `types` never imports another `@tael/*` package.
- `payments` and `stellar` are **siblings** — neither depends on the other. Their composition (making a
  Stellar-backed `PaymentVerifier`) happens once, in `apps/api/src/container.ts`.
- `sdk` depends on no `@tael/*` package, so publishing it to npm pulls in nothing internal.
- `database` is a leaf over `types`: it exposes rows and a client, never services.
- `apps/*` are sinks: nothing imports them, and they never import each other.

## Domain-Driven Design & feature modules

Business logic in `apps/api` is organized by **domain**, not by technical layer. Everything for a
domain lives in one folder:

```text
apps/api/src/modules/<domain>/
  <domain>.schema.ts       # zod input schemas (re-use @tael/types)
  <domain>.repository.ts   # a persistence PORT (interface) + its adapters
  <domain>.service.ts      # business logic — pure, framework-free, unit-testable
  <domain>.router.ts       # tRPC router — thin: validate, delegate, return
```

- **Depend on ports, not stores.** Services take a `*Repository` _interface_. This is the part of the
  original design that earned its keep: when `@tael/database` arrived, Postgres adapters
  (`DbPaymentRepository`, `DbCapabilityRepository`, `DbApiKeyRepository`) slotted in beside the
  in-memory ones with **no change to any service**. Both still exist, and `container.ts` picks per
  domain — in-memory remains the default where persistence isn't needed yet (`wallets`).
- **The composition root is the only place concretes meet.** `container.ts` builds repositories,
  services, and the Stellar→payment adapter. Everything else depends on abstractions.
- **Routers stay thin.** They validate input and delegate to a service. No logic in routers.

Implemented domains: `capabilities`, `gateway`, `keys`, `payments`, `wallets` (plus a `/health`
route). New domains follow the same four-file shape.

**The gateway** (`modules/gateway`) is the hot path and the one module that isn't a tRPC domain: it
takes an inbound capability call, issues the 402 challenge, verifies payment on-chain, forwards to the
upstream, and settles. It owns idempotency, rate limiting, metered billing, and **serve-then-settle**
— the upstream must answer `2xx` before anything is submitted to Stellar, so a failed capability is
never charged.

## Dashboard architecture

`apps/dashboard` is the primary product surface. It mirrors the API's philosophy — thin routing,
domain logic in feature modules — adapted to the Next.js App Router.

- **Route groups split the shells.** `app/(auth)/*` is the unauthenticated shell (login/signup);
  `app/(dashboard)/*` is the authenticated shell, whose shared `layout.tsx` wraps every section in the
  sidebar + top bar. `app/connect/*` is the wallet-connect flow used by the bots.
- **Feature modules, not layers.** `features/<domain>/` holds a domain's components and server
  actions; pages under `app/(dashboard)/<section>` stay thin and compose them. App-shell pieces
  (sidebar, top bar) and generic blocks (`PageHeader`, `EmptyState`, `StatCard`) live in `components/`.
- **Auth is Sign-In-With-Stellar.** The login page connects a Stellar wallet (Stellar Wallets Kit) and
  signs a server challenge; `app/api/auth/*` route handlers verify the signature (`@tael/stellar`) and
  set an httpOnly session JWT (`@tael/auth`). `middleware.ts` verifies that JWT on the edge runtime —
  using only `@tael/auth` (jose), never the Stellar SDK. The wallet is the identity: there are no
  passwords, though user and session data is persisted through `@tael/database`.
- **Shared UI comes from `@tael/ui`.** The dashboard consumes the design system (compiled via Next's
  `transpilePackages`); tokens ship from `@tael/ui/globals.css` and the `@tael/config` Tailwind preset.

Sections: Overview, Wallet, Marketplace, Capabilities, Agents, **Studio**, Analytics, Payments,
Reviews, Organizations, API Keys, Settings — driven from `features/navigation/nav.config.ts`.

## Product agents & delivery channels

The **Studio** (`features/products`, surfaced at `app/(dashboard)/studio`) is where a project builds
its own agent, and it is the largest feature module in the repo. The shape is worth knowing before
working anywhere near it:

- **Knowledge is data, not code.** A product is trained by adding content rows; `buildWidgetSystemPrompt`
  assembles them into the system prompt under a character budget. The agent is instructed to answer
  **only** from that content and to say so when it can't — so a missing answer is a content gap, not a
  prompt bug.
- **Actions are proposed, never executed by the model.** The model emits a tool call; the client shows
  a confirm card; only an explicit confirmation runs it. An action can call a Tael capability (paid
  through the gateway) or a plain HTTP endpoint.
- **Who pays is a product setting.** Either the product funds the call itself (the bot payer) or the
  user connects a wallet and pays from their own card.
- **One brain, several transports.** The same product definition drives the embeddable website widget,
  the Discord bot, and Telegram. Channel code (`discord.ts`, `telegram.ts`, `widget-chat.ts`) formats
  and delivers; it does not decide behaviour.

The site agent on `taelprotocol.xyz` is deliberately **not** a Studio product — it is a standalone
route in `apps/web` with its knowledge in a committed file, so the marketing site has no database
dependency.

## Just-in-Time packages (build & DX)

Workspace packages export their **TypeScript source** directly:

```jsonc
// packages/*/package.json
"exports":       { ".": { "types": "./src/index.ts", "default": "./src/index.ts" } },
"publishConfig": { "exports": { ".": { "types": "./dist/index.d.ts", "import": "./dist/index.js" } } }
```

- **Local dev needs no build.** `tsx` (api) and Next (frontends) consume package source directly; `tsc`
  and Vitest resolve types from source. Edit a package, see it live in its consumers immediately.
- **Publishing uses `dist`.** `publishConfig.exports` swaps to built output, so npm consumers get
  compiled JS + `.d.ts`. Packages build with **tsup** (ESM + declarations).
- **The API bundles for production.** `apps/api` builds a self-contained `dist/` with tsup, inlining
  `@tael/*` source and keeping npm deps (Hono, tRPC, Stellar SDK) external.

## Environment variables

- **`.env.example` is the human contract** (documented at the repo root). Copy it to `.env`; never
  commit real secrets (`.env*` is gitignored except the example).
- **Each app validates its own env at boot** with zod (`apps/api/src/env.ts`). The schema — not the
  example file — is the source of truth: a misconfigured deploy fails fast and loudly.
- **Turborepo must know about them too.** Any variable read at build time belongs in `globalEnv` in
  `turbo.json`, or Turbo's cache will serve a build that was made with different values.
- **`NEXT_PUBLIC_*`** values are browser-exposed; never put secrets behind that prefix.

The API's schema is the canonical list: `NODE_ENV`, `API_PORT`, `API_PUBLIC_URL`, `STELLAR_NETWORK`,
`STELLAR_HORIZON_URL`, `USDC_ISSUER`, `DATABASE_URL`, `ENCRYPTION_KEY`, `TAEL_FEE_ADDRESS`,
`TAEL_FEE_BPS`, `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX`, `IDEMPOTENCY_TTL_MS`,
`PARTNER_HMAC_SECRET`. Frontends add their own (`NEXT_PUBLIC_*`, `ANTHROPIC_API_KEY`,
`OPENROUTER_API_KEY`, `RESEND_API_KEY`).

## Deployment

- **Next.js apps** deploy to Vercel, one project each: `web` and `dashboard` today. `chat` has no
  Vercel project yet.
- **Long-lived Node services** (`api`, `capabilities`) run as always-on services;
  `.github/workflows/keep-warm.yml` pings both every 10 minutes so a cold start never meets a paying
  call. `railway.json` holds the build and start commands for the API, with `/health` as the
  healthcheck.
- **Migrations** are applied as part of the feature PR that introduces them, against the dev database
  first.

## Testing

- **Vitest** everywhere. Unit tests live beside the code as `*.test.ts`.
- **Test the seams:** value objects (`Money`), protocol round-trips (x402 encode/decode/verify),
  payment verification against recorded Stellar responses, domain services (against the in-memory
  repository), and the API (`app.request()` — no port binding).
- Run all: `pnpm test`. A single package: `pnpm --filter @tael/payments test`.

## Linting & formatting

- **ESLint (flat config)** and **Prettier**, both centralized in `@tael/config` and applied
  repo-wide from the root (`pnpm lint`, `pnpm format`) — simpler and more robust than per-package
  linting, and still cached by CI.
- Rules favor signal over noise: `no-explicit-any` and unused vars are **warnings**; `import type` is
  enforced (`consistent-type-imports`) to pair with `verbatimModuleSyntax`.

## CI/CD

`.github/workflows/ci.yml` runs on every PR and push to `main`:

1. Install with a frozen lockfile (`pnpm install --frozen-lockfile`).
2. `pnpm format:check` → `pnpm lint` → `pnpm typecheck` → `pnpm test` → `pnpm build`.

Turbo caches each task by content hash, so unaffected work is skipped. Concurrency cancels superseded
runs. `esbuild`/`sharp` are allow-listed to run install scripts (`onlyBuiltDependencies`).

## Release workflow

`.github/workflows/release.yml` uses **Changesets**:

1. A PR that changes a published package includes a changeset (`pnpm changeset`).
2. Merging to `main` opens/updates a **"Version Packages"** PR (bumps versions + changelogs).
3. Merging _that_ PR builds and publishes the affected `@tael/*` packages to npm.

Apps deploy rather than publish: they are private, and `@tael/api` / `web` are explicitly `ignore`d in
`.changeset/config.json`.

## Coding standards & naming conventions

- **Packages:** scoped `@tael/<name>`; apps are lowercase (`web`, `chat`) or `@tael/<name>` if private.
- **Files:** kebab-case (`wallet.service.ts`); React components PascalCase (`HomePage`). Feature-module
  files are `<domain>.<role>.ts`.
- **TypeScript:** `strict` + `noUncheckedIndexedAccess` + `verbatimModuleSyntax`. No deep imports —
  import from a package's entry only. Prefer `import type` for types.
- **Validation at boundaries:** zod at every external edge (HTTP input, env). Internal code trusts
  its types.
- **Errors:** throw `TaelError` (or a subclass) with a `code`, never a bare `Error`.
- **Commits:** Conventional Commits (`feat:`, `fix:`, `chore:`, `refactor:`, `docs:`).

## Deferred workspaces

Designed-for but intentionally **not** scaffolded (no empty packages). Each has a clear trigger for
creation:

| Future workspace                   | Type    | Create it when…                                                |
| ---------------------------------- | ------- | -------------------------------------------------------------- |
| `apps/docs`                        | app     | public docs outgrow the marketing site                         |
| `apps/explorer`, `apps/playground` | app     | a capability explorer / payment sandbox is built               |
| `packages/mcp`                     | library | the MCP bridge ships — point Tael at a server, price its tools |
| `packages/policy-engine`           | library | spending policies grow beyond the `policy` schema              |
| `packages/analytics`               | library | a second surface needs the dashboard's aggregation queries     |
| `contracts/`                       | Rust    | the Verified Actions Registry is built (see `docs/`)           |

`contracts/` will be a Cargo workspace. Its first occupant is the **Verified Actions Registry** — a
Soroban contract where a project publishes the actions it officially supports, specified in
[`docs/verified-actions-registry.md`](./docs/verified-actions-registry.md). It is testnet-only until
an independent audit, and Tael has no write path to it. Cargo is already present locally, so this is
purely additive.

## Recreate from scratch

The commands below reproduce the skeleton (structure + tooling). Application code is authored on top.

```bash
# 1. Init the workspace
mkdir tael-protocol && cd tael-protocol && git init
corepack enable && corepack prepare pnpm@11.5.2 --activate

# 2. Root files
pnpm init                      # then set "private": true, "type": "module"
#   add: pnpm-workspace.yaml (apps/*, packages/*, catalog), turbo.json,
#        .npmrc, .node-version, .gitignore, .editorconfig, .env.example,
#        eslint.config.js, prettier.config.js, .changeset/config.json
pnpm add -Dw turbo typescript eslint prettier @changesets/cli

# 3. Directory skeleton
mkdir -p apps/{api,capabilities,chat,dashboard,discord-bot,web}/src \
         packages/{auth,claude,config,database,payments,sdk,stellar,types,ui}/src

# 4. Shared config first (everything else extends it)
#   packages/config: tsconfig/{base,library,react-library,nextjs}.json, eslint/, prettier/, tailwind/

# 5. Libraries, in dependency order
#   types → {payments, stellar, database, auth, claude} ; sdk, ui (no internal deps)
#   (each: package.json exports src, tsup.config.ts where published, tsconfig.json)

# 6. Apps
#   api (Hono + tRPC + DDD modules), the Next.js 15 frontends, the Node services

# 7. Wire it up
pnpm install
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```
