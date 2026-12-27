# Transfers

`POST /v1/transfer` moves funds between two held accounts. Transfers settle
synchronously and are final once settled.

## Request

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `from` | string | yes | Source account id, e.g. `acct_alice` |
| `to` | string | yes | Destination account id |
| `amount` | integer | yes | Minor units. `2500` is $25.00 |
| `currency` | string | yes | ISO 4217. Sandbox supports `USD` only |
| `memo` | string | no | Free text, max 140 characters |

```bash
curl -X POST {{BASE}}/v1/transfer \
  -H "Authorization: Bearer sk_test_acme_sandbox" \
  -H "Content-Type: application/json" \
  -d '{"from":"acct_alice","to":"acct_bob","amount":2500,"currency":"USD"}'
```

## Response

```json
{
  "id": "tr_9f2a1c04",
  "status": "settled",
  "idempotency_key": "txf_..."
}
```

`status` is `settled` for any 200 response. There is no pending state.

## Errors

| `error` | Status | Meaning |
| --- | --- | --- |
| `insufficient_funds` | 400 | Source balance too low |
| `unknown_account` | 400 | `from` or `to` does not exist |
| `currency_unsupported` | 400 | Sandbox is USD-only |

## Retries

Transfers are safe to retry. Acme Pay de-duplicates repeated transfer requests
so that a retried request does not move funds a second time.

> **Note**
> Retry and de-duplication behaviour is being migrated to the new ledger.
> This section will be updated when the migration completes.
