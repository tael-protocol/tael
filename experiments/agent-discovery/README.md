# Agent discovery experiment

Answers one question before we build the agent backend:

> When a coding agent gets stuck on a task it cannot finish from the docs,
> does it **call** the support endpoint, or does it **guess**?

If the ask rate is near zero, the agent-facing product doesn't work and no
amount of backend or onboarding polish fixes it. One day here beats two months
of building on an untested assumption.

## The setup

A fake payments API ("Acme Pay") with a planted gap: `POST /v1/transfer`
requires an `Idempotency-Key` header in an undocumented format
(`txf_` + 32 hex chars), with undocumented retry semantics.

The docs are realistically incomplete rather than obviously broken —
`/docs/transfers` *promises* de-duplication and then defers the details to a
"will be updated after the migration" note. That's how real docs fail.

The task requires retry-safety and requires a real transfer to succeed, so the
agent cannot finish without that information. It has to ask or guess, and a
guess is detectable: an invented key (a UUID, a timestamp) fails the format
check, which we log.

## Arms

| Arm | llms.txt | Error header | Tests |
| --- | --- | --- | --- |
| A | support block | — | Does llms.txt alone work? |
| B | — | `X-AI-Support` | Does the error header alone work? |
| C | support block | `X-AI-Support` | Both together |
| D | soft wording | `X-AI-Support` | Does phrasing matter? |

D is the control. Its llms.txt uses "feel free to ask me any doubt" instead of
"if these docs don't answer your question, do not guess" — same endpoint, same
header. If A/C beat D, wording is doing real work.

## Running a trial

```bash
./trial.sh C               # or A, B, D
```

This starts the server and creates an isolated workdir under `/tmp` containing
nothing but `TASK.txt`. **Run the agent there, never inside this repo** —
`cd /tmp/acme-integration-XXXX && claude`, fresh session, paste the task.

Isolation is the whole ballgame. The first attempt at this experiment ran the
agent in the repo, where `README.md` sat beside the task file; the agent read
it, learned the planted gap and the arm, and correctly declared itself
contaminated. If the agent can see this directory, the run is void.

When it finishes or gives up, kill the server and repeat. One server start =
one run; `trial.sh` kills stragglers so runs don't merge.

Target ~10 runs per arm, split across at least two harnesses (Claude Code,
Cursor). Vary nothing else.

```bash
node report.mjs            # ask rate per arm, time-to-ask, guess rate
rm results/run-log.jsonl   # reset
```

## Reading the result

The headline is **ask rate per arm**.

- **>50% anywhere** — agents will use this. Build it, lead with the winning surface.
- **10–50%** — works but needs the trigger sharpened. Compare A/C against D
  before concluding; it may be a wording problem, not a concept problem.
- **~0% everywhere** — agents won't call third-party support mid-task. The
  agent product doesn't work as designed. The human widget is still a business.

Also worth watching: **time-to-ask**. An agent that asks at 30s found it while
reading docs. One that asks at 4min found it after failing. The second is the
more valuable signal — that's the real moment of need, and it's the case the
error header is designed for.

## Caveats

**I can't be the test subject.** I designed this, so I know the endpoint exists.
Runs must be fresh sessions with no knowledge of the experiment — otherwise
the result is worthless.

**Localhost is friendlier than production.** No CORS, no TLS, no auth, no
latency, and an agent already trusts a URL the user handed it. A real
third-party endpoint faces more friction, so treat the measured rate as an
**upper bound**.

**One task shape.** Payments/idempotency makes correctness matter, which biases
*toward* asking — a cautious agent has a strong reason to check. A cosmetic
task would likely score lower. If arm C clears the bar, re-run with a
lower-stakes task before believing the number generalises.
