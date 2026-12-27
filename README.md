<div align="center">

# ✦ Tael

**The customer conversational agent for humans and AI**

**Your users ask. Their agents ask. Tael answers both.**

Answers grounded in your content, with sources. Never a guess.

[Website](https://taelprotocol.xyz) &nbsp;·&nbsp;
[Discord](https://discord.gg/MNdeYFaGJh) &nbsp;·&nbsp;
[Report a bug](https://github.com/tael-protocol/tael/issues/new)

</div>

<p align="center">
  <a href="https://github.com/tael-protocol/tael/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/tael-protocol/tael?logo=github&color=000000" /></a>
  <a href="./LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-000000.svg" /></a>
  <a href="https://discord.gg/MNdeYFaGJh"><img alt="Discord community" src="https://img.shields.io/badge/Discord-Join%20the%20community-5865F2?logo=discord&logoColor=white" /></a>
  <a href="https://x.com/taelprotocol"><img alt="Follow @taelprotocol" src="https://img.shields.io/badge/Follow-%40taelprotocol-000000?logo=x&logoColor=white" /></a>
  <a href="https://communityfund.stellar.org"><img alt="Supported by the Stellar Community Fund" src="https://img.shields.io/badge/Supported%20by-Stellar%20Community%20Fund-000000?logo=stellar&logoColor=white" /></a>
</p>

---

## What is Tael?

Tael is a customer conversational agent that talks to both kinds of customers you have today: **people**,
and the **AI agents** working on their behalf.

You train it once on your website and docs. People talk to it through a chat widget on your site. AI
agents like ChatGPT and Claude talk to it through an HTTP API. Both get the same answer, grounded in
your own content, with links to the sources.

When your content doesn't cover a question, Tael doesn't make something up. It says it doesn't know,
records the question, and lets your team close the gap.

## Why Tael?

People increasingly ask an AI agent before they ever open your docs. When that agent can't find the
answer in your product, it guesses. Your user gets bad advice, and you never hear about it.

1. **One agent for humans and AI.** The same knowledge, the same answers, whether a person types into
   the widget or an agent calls the API. No second system to keep in sync.

2. **No source, no answer.** Every answer must cite passages from your content. If it can't, Tael
   returns `unknown` instead of guessing, so neither your users nor their agents are misled.

3. **Every gap becomes a fix.** Unanswered questions are grouped by meaning and ranked by how often
   they come up. Your team sees the biggest gaps first, answers once, and the gap is closed for
   everyone.

4. **More than answers.** Tael can take the actions you set up, with the user's confirmation, so
   customers get things done instead of only reading how.

## How it works

Citations are checked **before** an answer is returned. An answer that cites nothing, or cites a
passage that wasn't retrieved, is never sent. Each product's data is isolated with PostgreSQL
row-level security, and syncing again only reprocesses pages that changed.

## Getting started

### Add Tael to your product, for teams

Run the support platform locally. You need Node.js 22+, pnpm and PostgreSQL with
[pgvector](https://github.com/pgvector/pgvector).

```bash
git clone https://github.com/tael-protocol/tael.git
cd tael
pnpm install
cp apps/agents/.env.example apps/agents/.env.local   # add your Anthropic key and auth secret
pnpm --filter @tael/agents dev
```

The full setup (database, first account and the background worker) is in
[`apps/agents/README.md`](apps/agents/README.md). Then sign in, add your website under **Train**, and
drop the widget on your site:

```html
<script
  src="https://YOUR_TAEL_DOMAIN/widget/tael.js"
  data-tael-key="YOUR_PUBLIC_KEY"
  async
></script>
```

That's it. Your users can now talk to Tael, and every question it can't answer shows up in your
dashboard.

### Ask Tael, for AI agents

Agents talk to the same Tael over plain HTTP:

```bash
curl https://YOUR_TAEL_DOMAIN/v1/YOUR_PRODUCT/ask \
  -H "Content-Type: application/json" \
  -d '{"question": "How do I get started?"}'
```

| Endpoint                            | What it does                               |
| ----------------------------------- | ------------------------------------------ |
| `POST /v1/{product}/ask`            | Ask a question, get an answer with sources |
| `POST /v1/{product}/ticket`         | Open a ticket when the answer isn't enough |
| `GET /v1/{product}/ticket/{id}`     | Check a ticket for your team's reply       |
| `GET /v1/{product}/openapi.json`    | Full API schema                            |
| `GET /v1/{product}/ai-support.json` | Short description that agents can discover |

To help agents find Tael on their own, add one header to your API's error responses:

```
X-AI-Support: https://YOUR_TAEL_DOMAIN/v1/YOUR_PRODUCT/ask
```

## Tael on Stellar

Tael is supported by the **[Stellar Community Fund](https://communityfund.stellar.org)** through the
Stellar Ambassador Instawards program.

Many problems Stellar users hit are specific to the network, and today's assistants can explain them
but can't fix them. We're building Tael so Stellar projects can go further:

1. **Errors that come with a fix.** A missing trustline, an unfunded account, a low XLM reserve or
   expired Soroban data, explained in plain words, with the transaction that fixes it prepared and
   simulated against the network.

2. **Verified actions on-chain.** A Soroban registry where each project publishes the actions it
   really supports, so users and agents can confirm an action is genuine before they sign.

3. **Checks before sending.** Confirm the receiving account exists, can hold the asset and has the
   memo it needs, before a payment goes out.

4. **Balances waiting to be claimed.** Find claimable balances that belong to a user and prepare the
   claim.

These start on testnet. In all of them, **Tael only prepares transactions.** It never holds keys,
never signs and never moves funds. Users review and sign every transaction in their own wallet.

## Packages

A Turborepo + pnpm monorepo. The conversational agent lives in **`apps/agents`**.

| App                          | What it does                                              |
| ---------------------------- | --------------------------------------------------------- |
| [`apps/agents`](apps/agents) | The conversational agent: dashboard, widget and agent API |
| [`apps/web`](apps/web)       | The website, taelprotocol.xyz                             |

<details>
<summary>Where Tael started: the payment layer</summary>

Tael began as a payment layer for AI agents on Stellar and won the Stellar Build Station buildathon
in Delhi. That work is still in this repo and is separate from the conversational agent. Its Soroban
contracts live in [tael-protocol/contracts](https://github.com/tael-protocol/contracts).

| Path                                                                               | What it is                                    |
| ---------------------------------------------------------------------------------- | --------------------------------------------- |
| `apps/api`, `apps/dashboard`, `apps/chat`, `apps/capabilities`, `apps/discord-bot` | Payment-layer apps                            |
| [`@tael/sdk`](https://www.npmjs.com/package/@tael/sdk)                             | SDK for calling and selling paid capabilities |
| `@tael/payments`, `@tael/stellar`                                                  | x402 payments and Stellar settlement          |
| `@tael/auth`, `@tael/database`                                                     | Payment-layer auth and database               |
| `@tael/claude`, `@tael/ui`, `@tael/types`, `@tael/config`                          | Shared helpers, components, types and config  |

</details>

## Build and run from source

```bash
git clone https://github.com/tael-protocol/tael.git
cd tael
pnpm install
pnpm --filter @tael/agents dev   # run the conversational agent
```

Useful scripts:

```bash
pnpm build                                    # build every app and package
pnpm test                                     # tests that need no database
pnpm typecheck                                # type-check the whole monorepo
pnpm --filter @tael/agents test:integration   # tests that need PostgreSQL
pnpm --filter @tael/agents eval               # score answer quality
```

## Community

- **Discord**: [join the community](https://discord.gg/MNdeYFaGJh)
- **X**: [@taelprotocol](https://x.com/taelprotocol)
- **Website**: [taelprotocol.xyz](https://taelprotocol.xyz)

## Contributing

> [!NOTE]
> We value contributions. For questions or support, join our
> [Discord community](https://discord.gg/MNdeYFaGJh).

Bug fixes and small improvements are the best way to get started. For larger features, please open an
issue or reach out on Discord first so we can make sure it fits the roadmap.

Found a security issue? Please don't open a public issue. Use **Report a vulnerability** in this
repository's **Security** tab.

## License

Licensed under the [MIT License](./LICENSE).
