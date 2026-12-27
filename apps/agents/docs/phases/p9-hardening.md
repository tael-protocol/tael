# P9 — Production hardening ✅

**Not in the original plan.** Added before P8 because two pieces of the system
did not work outside a single dev process, and both are the kind of failure
that looks fine until it costs money or loses work.

## Rate limiting

**Was:** an in-process `Map`. N instances each granted the full limit, a deploy
reset every window, and concurrent requests could both take the last slot —
which is the normal case for agent callers, who arrive simultaneously by
definition.

**Now:** a `rate_window` table and one atomic upsert. Verified: 20 concurrent
requests against a limit of 5 allow exactly 5.

**Postgres, not Redis**, despite the stack doc naming Upstash. The counter is
already in the database it protects, the write is one statement, and it keeps a
service out of the critical path of every request. Redis wins at volumes this
is nowhere near.

The limiter **fails open** on a database error, loudly. It is a cost control,
not a security boundary — the boundaries are the API key, the Origin allowlist,
and RLS, none of which depend on it. Closing would trade a bounded billing risk
for a total outage.

`rate_window` is exempt from RLS and the migrate assertion knows it: the subject
is often an unauthenticated client address belonging to no workspace, and
scoping it would leave exactly the callers that most need bounding unbounded.

## Background jobs

**Was:** `void syncSource(...).catch(console.error)` from a route handler. A
restart mid-crawl stranded the source in `syncing` forever, with nothing to
retry it and a spinner that never resolved.

**Now:** pg-boss, with a separate worker process (`npm run worker`).

Verified: a job enqueued with no worker running sits in `created`, and is
picked up and completed when a worker starts.

| Queue | Policy | Why |
| --- | --- | --- |
| `sync-source` | `stately` | One crawl per source pending or running |
| `rebuild-clusters` | `stately` | One per workspace |
| `sweep-rate-windows` | `standard` | Scheduled housekeeping |

Schedules: rate-window sweep hourly, clustering nightly at 03:00.

### Two bugs found by testing, both of which lied in a comment

**`singletonKey` does nothing on a `standard` queue.** The uniqueness is a
partial index predicated on the queue's *policy*. A triple-click queued three
crawls while the code comment claimed it queued one. Fixed with `stately`.
Policy cannot be changed by `updateQueue` — the indexes depend on it — so
changing one means dropping and recreating the queue.

**Scheduling in a loop silently overwrote itself.** pg-boss keys a schedule by
queue name, not payload, so `for (ws of workspaces) schedule(queue, cron, {ws})`
leaves only the last workspace scheduled. The log said "scheduled for 2
workspaces"; one was. Now a single payload-free schedule fans out inside the
handler, which also covers workspaces created later.

### Permissions

pg-boss installs its schema during `npm run db:migrate`, as admin, and grants
DML on it to `tael_app`. The runtime starts with `migrate: false` because
`tael_app` has no CREATE — correctly, it is the tenant-scoped role. Without
this the worker fails on boot with "permission denied for database", which
reads like a queue bug rather than a permissions one.

## Running it

```
npm run dev       # the app
npm run worker    # crawls, clustering, housekeeping
```

The worker is now required: without it, a source added through the UI stays
`pending` forever.

## Still not done

- **No human handoff.** `escalated` is recorded and goes nowhere.
- **Fixed window, not sliding.** A caller can get up to 2× the limit across a
  window boundary. The bound that matters — no unbounded bill — holds.
- **Worker deployment is manual.** It needs a process manager, and a dead
  worker is currently invisible.

## Session secret

**`BETTER_AUTH_SECRET` was not set.** better-auth falls back to a published
default, signs every session cookie with it, warns once, and carries on — so
the only evidence was a line in a build log. With a known signing key, anyone
can mint a cookie for any account.

Fixed two ways: a secret generated into `.env.local`, and `requireSecret()` in
`lib/auth/auth.ts`, which **throws on boot in production** if the secret is
missing or under 32 characters. Development gets a loud warning and a clearly
labelled insecure fallback so a fresh clone still runs.

A comment saying "remember to set this" is what was already there, in
`.env.example`. The assertion is the fix.

## Human handoff

**Was:** the biggest functional gap. `answerTicket()` existed in the store with
no route and no UI, so an agent filed a ticket, polled forever, and no person
could ever reply. `escalated` was recorded and went nowhere at all.

**Now:** an **Inbox** (`/inbox`, top of the sidebar) holding both kinds, and
`/api/inbox` behind it.

The two arrive from opposite directions and the UI says so:

| | Direction | Who is waiting |
| --- | --- | --- |
| **Ticket** | pull | An agent is polling *right now* and picks the answer up automatically |
| **Escalation** | push | The conversation stopped dead; nobody is waiting |

Tickets sort first for that reason, and their badge is warm while an
escalation's is grey — the colour encodes urgency, not category.

Verified end to end over HTTP: agent files → polls (`open`) → appears in inbox
→ human answers → agent polls → `answered`, with `poll_after_s` gone as the
stop signal. Same for an escalation: surfaces with the question that caused it,
clears on reply.

### Decisions

**Only the latest outcome counts.** A conversation that escalated and then
recovered on a follow-up is handled. A plain `type = 'escalated'` filter would
keep listing it, and a queue full of already-done work teaches people to
ignore the queue.

**A human reply is appended as `resolved`, not a new event type.** From the
asker's point of view the question was answered; `answeredBy: "human"` in the
payload keeps the resolution metrics honest without splitting the transcript
into two systems.

**Replying to an escalation does not deliver.** A website visitor who closed
the tab is gone, and the UI says so rather than implying otherwise. Delivery
arrives with the email channel. Until then it is a record and a way to clear
the queue — still better than the nothing that was there.
