<h1 align="center">Tael</h1>

<p align="center"><b>Support that answers people and AI agents. And never guesses.</b></p>

<p align="center">
Train it once on your docs. People get a chat widget. Agents get an API.<br/>
If Tael can't back up an answer, your team gets a ticket instead.
</p>

<p align="center">
<a href="https://taelprotocol.xyz"><img src="https://img.shields.io/badge/website-taelprotocol.xyz-000000.svg" alt="Website"></a>
<a href="https://discord.gg/MNdeYFaGJh"><img src="https://img.shields.io/badge/discord-join-5865F2.svg?logo=discord&logoColor=white" alt="Discord"></a>
<a href="https://x.com/taelprotocol"><img src="https://img.shields.io/badge/follow-@taelprotocol-000000.svg?logo=x" alt="Follow on X"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License"></a>
<a href="https://communityfund.stellar.org"><img src="https://img.shields.io/badge/supported%20by-Stellar%20Community%20Fund-7d00ff.svg" alt="Supported by the Stellar Community Fund"></a>
</p>

## Quickstart

```bash
git clone https://github.com/tael-protocol/tael.git
cd tael
pnpm install
cp apps/agents/.env.example apps/agents/.env.local    # your Postgres URL and API keys
pnpm --filter @tael/agents dev
```

Run background jobs in a second terminal:

```bash
pnpm --filter @tael/agents worker
```

Open the dashboard, add your site, and Tael starts learning.

## What it's for

Your users don't only come to you anymore. They ask ChatGPT, Claude and other agents, and those agents come to your product for the answer. When they can't find it, they make one up. Your user gets bad advice, and your team never hears about it.

Tael fixes that:

- **One brain, two doors.** Train once. People ask in the widget, agents ask over HTTP. Same answers.
- **Checked, not just generated.** Every answer is validated against your sources before it goes out.
- **Tickets instead of guesses.** No solid answer? Your team gets a ticket. Answer it once, and Tael knows it for everyone.
- **Actions, not just words.** Tael can prepare the real actions your product supports.
- **Easy for agents to find.** An `X-AI-Support` header on your errors points agents straight to Tael. `ai-support.json` and `openapi.json` do the rest.
- **See where agents get stuck.** Failed questions are grouped. You see "213 agents failed here", not 213 tickets.

## Use it

### On your site

```html
<script src="https://YOUR_TAEL_DOMAIN/widget/tael.js" async></script>
```

Your exact snippet is in the dashboard under **Deploy → Humans**.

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
- Email, Discord and Telegram channels are coming. Today it's the widget and the API.
- Self-hosting works, but expect rough edges while we harden it.

Found something broken? [Open an issue](../../issues/new).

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
