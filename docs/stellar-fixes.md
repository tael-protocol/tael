# Stellar fixes

_Design spec. Status: planned — not built yet. Testnet only._

Most Stellar support tickets don't need an explanation — they need something done. A user sees
`op_no_trust` and has no next step. This spec covers how Tael turns a failed transaction into a fix
the user can sign.

## Shape of the flow

```
User pastes a tx hash, an error code, or just describes the problem
        │
        ▼
Read Stellar            ← Horizon: the account, its trustlines, balances,
        │                 liabilities, data entries, the failed tx result
        ▼
Diagnose                ← plain code: result codes → a known condition
        │
        ▼
Explain                 ← the model writes the plain-words explanation
        │                 from the diagnosis, never from raw guesswork
        ▼
Build the fix           ← plain code: an unsigned XDR transaction
        │
        ▼
Check the registry      ← plain code: is this action project-approved?
        │
        ▼
User signs in their wallet   ← Stellar Wallets Kit; user pays the fee
```

**The model explains. Code diagnoses, builds, and checks.** A language model never constructs a
transaction, never picks an amount, and never chooses a destination. It receives a structured
diagnosis and writes prose about it.

## Non-negotiables

- Tael holds no keys, signs nothing, and submits nothing on the user's behalf.
- Every transaction is returned as unsigned XDR with a human-readable summary of each operation.
- The user signs in their own wallet and pays their own fee.
- Testnet for the whole sprint.

## Error catalogue

Every condition below is diagnosed and explained. The four marked **Fix** also produce a ready-to-sign
transaction.

| Condition                   | Result codes                                             | What's actually wrong                                            | Response                                            |
| --------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------- | --------------------------------------------------- |
| Missing trustline           | `op_no_trust`, `op_no_issuer`                            | The destination (or sender) never opted in to the asset          | **Fix** — `changeTrust`                             |
| Destination doesn't exist   | `op_no_destination`                                      | The wallet has never been funded, so there is no account yet     | **Fix** — `createClaimableBalance`                  |
| Funds waiting unclaimed     | — (no error; user asks)                                  | Someone sent a claimable balance and the receiver never knew     | **Fix** — `claimClaimableBalance`                   |
| Archived Soroban data       | `entry archived` / simulation returns a restore preamble | Persistent contract state passed its TTL and was archived        | **Fix** — restore inside the user's own transaction |
| Below minimum reserve       | `op_underfunded`, `tx_insufficient_balance`              | Base reserve plus subentries exceed the balance                  | Explain: how much XLM is locked and why             |
| Funds locked in offers      | `op_underfunded` with selling liabilities                | Open DEX offers reserve part of the balance                      | Explain: which offers, how much they hold           |
| Trustline limit reached     | `op_line_full`                                           | The incoming amount would exceed the trustline limit             | Explain: raise the limit with `changeTrust`         |
| Stale transaction           | `tx_too_late`, `tx_bad_seq`                              | Timebound expired, or the sequence number moved on               | Explain: rebuild and resubmit                       |
| Underpriced transaction     | `tx_insufficient_fee`                                    | Fee below the ledger's surge-pricing floor                       | Explain: current fee stats, what to bid             |
| Missing exchange memo       | `op_*` + destination requires a memo (SEP-29)            | Deposit addresses need a memo to credit the right customer       | Explain, and surface it in the pre-send check       |
| Asset needs issuer approval | `op_not_authorized`                                      | The asset has `auth_required` and the trustline isn't authorized | Explain: the issuer must authorize                  |

## The four fixes

### 1. Missing trustline

**Diagnosis.** The account has no trustline for `(code, issuer)`, or the payment failed with
`op_no_trust`.

**Build.** One `changeTrust` operation for the asset, with the default limit.

**Checks before building.** The account must be able to afford one more subentry — each trustline
raises the minimum balance by one base reserve (0.5 XLM). If it can't, Tael explains the reserve
shortfall instead of handing over a transaction that will fail.

### 2. Payment to an account that doesn't exist

A Stellar account only exists once it holds XLM. Paying a wallet that has never been funded fails
with `op_no_destination`.

**Build.** A `createClaimableBalance` operation: the asset and amount the user wanted to send, with
the intended recipient as the sole claimant under an unconditional predicate. The funds sit on
Stellar until that wallet is funded and the recipient claims them.

**Checks before building.**

- The sender needs a trustline for the asset (native XLM excepted) and enough available balance.
- Creating the balance adds a subentry to the sender's account for the reserve — surface this, since
  the sender's minimum balance rises until the balance is claimed.
- The recipient will need a trustline for the asset before they can claim it. Say so up front.

**Why this is the right fix.** The alternative — `createAccount` — means the sender funds a stranger's
account with their own XLM. A claimable balance moves exactly the value the user intended, and it is
reclaimable by the sender if the recipient never shows up.

### 3. Money waiting to be claimed

**Diagnosis.** Query Horizon for claimable balances where the user's account is a claimant, filtering
to predicates that are currently satisfiable.

**Build.** One `claimClaimableBalance` operation per balance the user chooses, preceded by a
`changeTrust` in the same transaction when the user has no trustline for that asset yet.

**Presentation.** Show amount, asset, who created it, and when — a claimable balance from an unknown
sender is not automatically good news, and the user should be able to tell.

### 4. Archived Soroban data

Persistent contract entries have a TTL. Once it lapses the entry is archived and calls against it
fail. Since Protocol 23, archived state can be restored and used inside the same user transaction.

**Diagnosis.** Simulate the user's intended invocation against Soroban RPC. If simulation returns a
restore preamble, the call needs a restore.

**Build.** Emit the `restoreFootprint` transaction from the preamble, then the original invocation
with the simulated footprint and resource fee applied. Present both as one flow: the user signs, and
pays the restore fee, which Tael states up front in XLM.

**Checks before building.** Re-simulate after restore to confirm the invocation now succeeds. Never
present a restore whose follow-up call still fails.

## Registry check

Before the signing step, every prepared transaction is checked against the
[Verified Actions Registry](./verified-actions-registry.md). The four fixes above are standard
Stellar operations and are labelled as such. A project's custom contract call is labelled with the
name the project published on-chain, or flagged with a warning when there is no verified match.

## Where the code lives

- `packages/stellar` — diagnosis and transaction building. Pure functions over Horizon and RPC
  responses; no model involvement, no network side effects beyond reads.
- `apps/dashboard/features/products` — the agent action that calls the above and returns the
  unsigned XDR plus the summary to the widget, Discord, or Telegram.
- Signing stays client-side, in the surface the user is already in.

## Tests and evidence

- Unit tests per condition against recorded Horizon and RPC fixtures, including the failure paths
  (reserve too low to add a trustline, unsatisfiable claim predicate, restore that doesn't help).
- One end-to-end run per fix on testnet, signed by a test wallet, recorded as a transaction hash and
  a Stellar Expert link.
- One recorded failed transaction per catalogue row, with the explanation Tael produced for it.
