# Verified Actions Registry

_Design spec. Status: planned — not built yet. Soroban, Stellar testnet only._

A wallet asked to sign a contract call usually shows a contract address and a function name. The user
cannot tell what the call does, or whether the project behind it actually supports that action.

This contract is where a project publishes the actions it officially supports, authorized by its own
address and bound to its domain. Anyone can read it — Tael, a wallet, a block explorer, another
support tool. Tael has no write path.

## Non-negotiables

- **Only the project writes its own list.** Enforced by `require_auth` on the project address. There
  is no admin, no owner, no Tael key, and no upgrade path that would let anyone else edit an entry.
- **A domain claim is verified off-chain, both ways.** The contract stores the claim; it cannot fetch
  a URL. Readers verify it.
- **Reading is free and open.** No allowlist, no fee, no registration with Tael.
- **Testnet only** until an independent audit.

## Data model

```rust
/// One action a project officially supports.
pub struct Action {
    pub id: Symbol,          // stable, project-scoped, e.g. `claim_rewards`
    pub label: String,       // what the user sees: "Claim staking rewards"
    pub summary: String,     // one sentence: what signing this does
    pub contract: Address,   // the contract the action invokes
    pub function: Symbol,    // the function invoked on it
}

/// A project's registry entry.
pub struct Project {
    pub owner: Address,      // the only address that may write this entry
    pub home_domain: String, // the SEP-1 domain this entry claims
    pub actions: Vec<Action>,
    pub updated_at: u64,     // ledger timestamp of the last write
}
```

## Interface

```rust
/// Create or replace the calling project's entry. Requires the owner's signature.
fn set_project(env: Env, owner: Address, home_domain: String, actions: Vec<Action>);

/// Remove the calling project's entry entirely. Requires the owner's signature.
fn remove_project(env: Env, owner: Address);

/// Read one project's entry.
fn get_project(env: Env, owner: Address) -> Option<Project>;

/// Every project claiming to own (contract, function). Usually one; may be
/// empty, and may be more than one if two projects claim the same call.
fn resolve(env: Env, contract: Address, function: Symbol) -> Vec<Address>;

/// Extend the TTL of a project's entry so it is not archived.
fn bump_project(env: Env, owner: Address, ledgers: u32);
```

`set_project` replaces the whole action list rather than patching it, so an entry is always exactly
what its owner last published — there is no partial state to reason about.

**Events.** `set_project` emits `("project", owner)` with the domain and action count;
`remove_project` emits `("removed", owner)`. Indexers and wallets can follow changes without
polling.

**Storage and TTL.** Entries live in persistent storage. Soroban archives persistent entries whose
TTL lapses, so `set_project` extends the entry's TTL on every write and `bump_project` lets a project
extend it without republishing. An archived entry is restorable — it is not lost — but Tael treats an
archived or missing entry as _unverified_, never as _approved_.

## Domain binding (SEP-1)

An entry claims a `home_domain`. On its own, that claim is worth nothing — anyone can type
`stellar.org`. A reader verifies it in both directions before trusting the label:

1. **Domain → address.** Fetch `https://<home_domain>/.well-known/stellar.toml` and confirm the
   owner address is listed in `ACCOUNTS` (or is the `SIGNING_KEY`). Only someone who controls the
   domain can put an address there.
2. **Address → domain.** Read the owner account's `home_domain` field from Horizon and confirm it
   matches the claimed domain. Only someone who controls the key can set that field.

Both must pass. One direction alone is forgeable by whoever controls the other side.

**Key loss.** If a project loses its key, it publishes a new entry from a new address and updates its
`stellar.toml` to list that address instead. The old entry stops verifying as soon as the toml drops
it, with no action required from Tael.

**Caching.** Verification results are cached with a short TTL. A failed fetch is _unverified_, never
_approved_ — a site being down must never upgrade trust.

## How Tael uses it

Before the signing step of any prepared action:

1. Read `resolve(contract, function)`.
2. Verify the domain binding for each returned owner.
3. Render:
   - **exactly one verified owner** → show the published `label` and `summary`, plus the domain it
     is bound to.
   - **no entry, or none verifying** → show the raw contract address and function with a plain
     warning that no project has published this action.
   - **more than one verified owner** → show the warning and list the claimants. Do not guess.

This is plain code. No model is involved in deciding whether something is verified, and a verified
label is a statement about publication, not an endorsement of safety.

## Standard Stellar operations

The registry covers _custom contract calls_. The four fixes in
[`stellar-fixes.md`](./stellar-fixes.md) are native Stellar operations — `changeTrust`,
`createClaimableBalance`, `claimClaimableBalance`, `restoreFootprint` — and are labelled from a
built-in table, not from the registry. A project never needs to register them.

## Registration script

A CLI a project runs itself:

```bash
pnpm registry:publish --network testnet --file actions.toml
```

It reads an `actions.toml`, prints a diff of what will change on-chain, builds the `set_project`
invocation, and asks the project to sign with its own wallet. The script never holds a key.

Before submitting, it runs the same two-way domain check a reader would run and refuses to publish on
failure — the project finds out its `stellar.toml` is wrong at publish time, not when a user sees an
unverified warning.

## Tests and evidence

- Unit tests: authorization (a non-owner's `set_project` and `remove_project` must fail), replacement
  semantics, `resolve` with zero, one, and several claimants, TTL extension, event emission.
- Domain-binding tests against fixture `stellar.toml` files, including the one-sided-pass cases that
  must be rejected.
- Deployed to testnet: contract address, a project publishing its actions with its own wallet, a
  verified action rendered with its published label, and an unregistered call rendered with the
  warning — each with transaction hashes.
- Published open source with the test suite.
