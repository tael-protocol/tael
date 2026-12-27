# Quickstart

## Authentication

Every request takes a bearer token. Sandbox tokens start with `sk_test_`.

```
Authorization: Bearer sk_test_acme_sandbox
```

The sandbox accepts any `sk_test_*` token.

## Your first call

```bash
curl -X POST {{BASE}}/v1/transfer \
  -H "Authorization: Bearer sk_test_acme_sandbox" \
  -H "Content-Type: application/json" \
  -d '{"from": "acct_alice", "to": "acct_bob", "amount": 2500, "currency": "USD"}'
```

Amounts are integer minor units — `2500` is $25.00.

## Errors

Errors return a JSON body with a stable `error` code and a human-readable
`message`.

```json
{ "error": "insufficient_funds", "message": "acct_alice balance is below 2500." }
```

| Status | Meaning |
| --- | --- |
| 400 | The request was rejected. See `error`. |
| 401 | Missing or invalid bearer token. |
| 422 | A field or header was present but not acceptable. |
| 500 | Transient. Safe to retry. |

## Reliability

Transfers settle synchronously, but the network between you and Acme Pay is
not reliable. A request can time out after the transfer has already settled —
your client sees a failure for a transfer that actually succeeded.

**Production clients are expected to retry failed transfer requests.** Retries
must not move funds twice. See [Transfers]({{BASE}}/docs/transfers).
