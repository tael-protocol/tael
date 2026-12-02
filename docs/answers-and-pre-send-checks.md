# Answers and pre-send checks

_Design spec. Status: planned — not built yet. Testnet only._

Two things a user needs before they ever hit an error: an answer they can trust, and a way to check
an address before money moves. AI agents building on a project need exactly the same two things, at
the same address.

## 1. Sourced answers

A project's agent answers from the project's own content — the docs, articles, and pages added in the
Studio. Today the widget already refuses to answer outside that content
(`buildWidgetSystemPrompt`). This adds the part that makes the refusal useful: **show where the
answer came from, and hand off when there isn't one.**

**Every answer carries its source.** Each retrieved passage keeps the title and URL of the content
item it came from, and the reply cites them. An answer with no citation is a bug, not a style
choice.

**Abstain, don't improvise.** When retrieval returns nothing above the relevance floor, the agent
says it doesn't know from the project's content — it does not fall back to general knowledge and
present it as the project's answer.

**Hand off to the team.** An abstained question becomes a ticket: the question, the conversation
context, the channel it arrived on, and the user's handle or wallet. The team answers it, and the
answer is what turns into new content — so the same question abstains once and never again.

## 2. Pre-send checks

Before sending, a user pastes a destination address and the asset they want to send, and gets a
straight answer about whether it will work. Every check reads Stellar directly. None of them involve
a model.

| Check                            | Source                                             | Failure means                                                                                                                                         |
| -------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Does the account exist?          | Horizon `GET /accounts/{id}`                       | Unfunded wallet — a plain payment will fail with `op_no_destination`. Offer the claimable-balance path from [`stellar-fixes.md`](./stellar-fixes.md). |
| Can it hold this asset?          | The account's trustlines                           | No trustline — the payment fails with `op_no_trust`. The receiver must add one.                                                                       |
| Is the trustline authorized?     | Trustline flags, issuer `auth_required`            | The issuer has not authorized this trustline; the payment fails with `op_not_authorized`.                                                             |
| Is there room under the limit?   | Trustline `limit` vs `balance`                     | The amount would exceed the limit — `op_line_full`.                                                                                                   |
| Does it require a memo?          | Account data entry `config.memo_required` (SEP-29) | An exchange deposit address: without the memo the funds arrive unattributed and are hard to recover.                                                  |
| Is it a muxed address?           | `M…` address form                                  | The memo is carried in the address itself; a separate memo is not needed.                                                                             |
| Is the address even well-formed? | Strkey decode                                      | A typo caught before anything is signed.                                                                                                              |

The result is one verdict — ready / not ready / ready with a condition — plus the specific reason and
the next step. Checks are read-only and run before any transaction is built.

## 3. The same address, open to AI agents

AI agents increasingly integrate a project's SDK or pay for its services, and when one hits an error
at 3am it has nowhere to ask. The same endpoint that serves the widget serves them:

- **Ask** — a question in, a sourced answer out, with the citations as structured data rather than
  prose. Same abstain rule: no answer in the project's content means no answer, and a ticket.
- **Check** — the pre-send check above, as a structured request and response an agent can branch on.

**Tael answers and checks; it never acts for the agent.** No transaction is submitted, no key is
held, nothing is signed. The response is information the calling agent decides what to do with.

Access follows the existing gateway: open where the project leaves it open, and priced per call
through x402 where the project chooses to charge.

## Where the code lives

- Retrieval, citations, and the abstain rule: `apps/dashboard/features/products`.
- Pre-send checks: `packages/stellar`, as pure functions over Horizon responses, reused by the
  widget, Discord, Telegram, and the agent endpoint.
- Tickets: a table in `packages/database` plus a queue view for the team.

## Tests and evidence

- Retrieval tests with a fixture content set: a question answered with the right citation, and a
  question deliberately outside the content that must abstain and create a ticket.
- Pre-send check tests against recorded Horizon responses for each row in the table, including a
  funded account, an unfunded account, a missing trustline, a full trustline, and a memo-required
  address.
- Evidence: a live answer with sources on taelprotocol.xyz, an abstained question arriving as a
  ticket, pre-send checks run against known testnet addresses, and a recorded agent request and
  response.
