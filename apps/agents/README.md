<h1 align="center">Tael</h1>

<p align="center"><b>Support that answers people and AI agents. And never guesses.</b></p>

<p align="center">
Train it once on your docs. People get a chat widget. Agents get an API.<br/>
If Tael can't back up an answer, it says so.
</p>

<p align="center">
<a href="https://taelprotocol.xyz"><img src="https://img.shields.io/badge/website-taelprotocol.xyz-000000.svg" alt="Website"></a>
<a href="https://discord.gg/MNdeYFaGJh"><img src="https://img.shields.io/badge/discord-join-5865F2.svg?logo=discord&logoColor=white" alt="Discord"></a>
<a href="https://x.com/taelprotocol"><img src="https://img.shields.io/badge/follow-@taelprotocol-000000.svg?logo=x" alt="Follow on X"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License"></a>
<a href="https://communityfund.stellar.org"><img src="https://img.shields.io/badge/supported%20by-Stellar%20Community%20Fund-7d00ff.svg" alt="Supported by the Stellar Community Fund"></a>
</p>

## Quickstart

You need Node.js 22+, pnpm 11+, and PostgreSQL with the [pgvector](https://github.com/pgvector/pgvector) extension.

### 1. Install

```bash
git clone https://github.com/tael-protocol/tael.git
cd tael
pnpm install
cp apps/agents/.env.example apps/agents/.env.local
createdb tael_dev
```

### 2. Configure

Set these in `apps/agents/.env.local`:

| Variable             | What to set                                                                   |
| -------------------- | ----------------------------------------------------------------------------- |
| `DATABASE_ADMIN_URL` | Your PostgreSQL owner connection. Replace `YOUR_USER` in the example          |
| `DATABASE_URL`       | Leave the example value for local use. The next step creates this role        |
| `ANTHROPIC_API_KEY`  | Your Anthropic key, used to write answers                                     |
| `BETTER_AUTH_SECRET` | A random string of 32+ characters, for example from `openssl rand -base64 32` |
| `ALLOW_SIGNUP`       | `1` while you create your first account in the next step, then back to `0`    |

Embeddings run on your machine by default, with no key needed. The model downloads on first use. To use Voyage AI instead, set `EMBED_PROVIDER=voyage` and `VOYAGE_API_KEY`.

### 3. Set up the database and your account

```bash
pnpm --filter @tael/agents db:auth-migrate
pnpm --filter @tael/agents db:migrate
pnpm --filter @tael/agents db:seed
pnpm --filter @tael/agents db:dev-user
```

The last command creates a local sign-in, `dev@tael.test`, and saves its password as `DEV_PASSWORD` in `.env.local`.

### 4. Run it

```bash
pnpm --filter @tael/agents dev
```

In a second terminal, start the worker. It does the crawling, so nothing is trained without it:

```bash
pnpm --filter @tael/agents worker
```

Sign in at **http://localhost:3005**, then add your website under **Train → Content**.

## What it's for

Your users don't only come to you anymore. They ask ChatGPT, Claude and other agents, and those agents come to your product for the answer. When they can't find it, they make one up. Your user gets bad advice, and your team never hears about it.

Tael fixes that:

- **One brain, two doors.** Train once. People ask in the widget, agents ask over HTTP. Same answers.
- **Checked, not just generated.** Every answer has to cite passages from your content, or it is returned as `unknown`.
- **Tickets instead of guesses.** No solid answer? An agent can open a ticket and check back for your team's reply.
- **Actions, not just words.** In the widget, Tael can run the API actions you set up, and asks the user first when one needs approval.
- **Easy for agents to find.** An `X-AI-Support` header on your errors points agents straight to Tael. `ai-support.json` and `openapi.json` do the rest.
- **See where agents get stuck.** Failed questions are grouped. You see "213 agents failed here", not 213 tickets.

## Use it

### On your site

```html
<script src="https://YOUR_TAEL_DOMAIN/widget/tael.js" data-tael-key="YOUR_PUBLIC_KEY" async></script>
```

A key belongs to one product and only works on the domains you allow. The dashboard can't create keys yet.

### From an agent

| Endpoint | Does |
|---|---|
| `/v1/{product}/ask` | Ask a question, get a validated answer with sources |
| `/v1/{product}/ticket` | Open a ticket |
| `/v1/{product}/ticket/{id}` | Check on a ticket |

The full schema lives at `openapi.json`.

## Tael on Stellar

Tael is supported by the **[Stellar Community Fund](https://communityfund.stellar.org)** through the Stellar Ambassador Instawards program.

On Stellar, a lot of what goes wrong is specific to the network. Today's assistants can explain it. They can't fix it. We're changing that:

- **Errors that come with a fix.** Missing trustline, unfunded account, low XLM reserve, expired Soroban data. Tael explains it in plain words and prepares the fix.
- **Official actions, on-chain.** A Soroban registry where each project lists what it really supports, so you know an action is genuine before you sign.
- **A check before you send.** Does the account exist? Can it hold this asset? Does it need a memo? Tael checks first.
- **Money waiting for you.** Tael finds claimable balances that are yours and prepares the claim.

**Tael never holds keys and never moves funds.** You sign every transaction in your own wallet.

## Good to know

It's early, and it's moving fast. Not there yet:

- The Stellar features above are being built now.
- This app has the widget and the API. For Discord and Telegram, use the Studio in the [live app](https://app.taelprotocol.xyz).
- Self-hosting works, but expect rough edges while we harden it.

Found something broken? [Open an issue](https://github.com/tael-protocol/tael/issues/new).

## Test it

```bash
pnpm --filter @tael/agents test                # tests that need no database
pnpm --filter @tael/agents test:integration    # tests that need Postgres
pnpm --filter @tael/agents eval                # answer quality
```

## Project layout

```
app/           Dashboard and public API (app/v1)
lib/           Training, retrieval, answering, evals, auth
widget/        Chat widget
db/            Schema and row-level security
```

## Contributing

Fork it, change it, make it better. For anything big, open an issue first so we can talk it through. Run `pnpm --filter @tael/agents test` before you send a PR.

## Support

- **Discord:** [discord.gg/MNdeYFaGJh](https://discord.gg/MNdeYFaGJh)
- **X:** [@taelprotocol](https://x.com/taelprotocol)

Found a security issue? Email us instead of opening a public issue.

## Team

Built by [Rahul Sain](https://x.com/Rahulsainlll), Mayank Dhokal and Yukti Mehra. Started at Stellar Build Station, Delhi.

## License

[MIT](LICENSE)
