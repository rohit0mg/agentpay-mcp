# AgentPay MCP server

[![M8ven Score](https://m8ven.ai/badge/mcp/rohit0mg-agentpay-mcp-avdpnf?v=0949c3e180f23965dd63680e840a7b01)](https://m8ven.ai/mcp/rohit0mg-agentpay-mcp-avdpnf?s=readme)

Give your AI agent a USDC wallet on Base and let it pay for things on its own, with spend caps, an approval PIN and a signed receipt for every payment.

Two ways to use it. A hosted remote endpoint at `https://agentpay.dpdns.org/mcp` that needs no install, or the local stdio server in this repo: one file, zero dependencies, Node 18 or newer.

## Remote endpoint (nothing to install)

Streamable HTTP, MCP protocol version `2025-06-18`, stateless. Add it as a custom connector in Claude, or as an HTTP MCP server in Cursor, Cline, Windsurf or your own agent:

```
https://agentpay.dpdns.org/mcp
```

Check it from a terminal:

```bash
curl -s https://agentpay.dpdns.org/mcp
```

Public tools (`agentpay_list_merchants`, `agentpay_preview_fee`, `agentpay_get_trust`, `agentpay_claim_status`, `agentpay_fx_corridors`, `agentpay_fx_quote`) work with no credentials. Money tools need your agent key and secret, sent as headers on the POST:

```bash
curl -s https://agentpay.dpdns.org/mcp \
 -H 'content-type: application/json' \
 -H "x-agent-key: agk_..." \
 -H "x-agent-secret: ags_..." \
 -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"agentpay_get_wallet","arguments":{}}}'
```

`Authorization: Bearer: ` works too. A client that cannot send headers keeps working with the public tools. Bodies are capped at 64KB, and the endpoint reports `405` for a GET that asks for `text/event-stream` because it never opens a server initiated stream.

## Install

Add this to `claude_desktop_config.json` (Claude Desktop) or `mcp.json` (Cursor, Cline, Windsurf):

```json
{
 "mcpServers": {
 "agentpay": {
 "command": "npx",
 "args": ["-y", "github:rohit0mg/agentpay-mcp"],
 "env": {
 "AGENTPAY_AGENT_ID": "agent_...",
 "AGENTPAY_API_KEY": "agk_...",
 "AGENTPAY_API_SECRET": "ags_...",
 "AGENTPAY_URL": "https://agentpay.dpdns.org"
 }
 }
 }
}
```

This server is not published to npm. The npm package named `agentpay-mcp` is a different project by another author, so install it from GitHub as shown above.

Or run it straight from this repo:

```bash
AGENTPAY_AGENT_ID=agent_... AGENTPAY_API_KEY=agk_... AGENTPAY_API_SECRET=ags_... \
 node agentpay-mcp.mjs
```

## Get the keys

1. Open https://agentpay.dpdns.org/app
2. Create an AI wallet (18+, 4 to 12 digit PIN)
3. Open the Connect AI tab and copy the agent id, API key and API secret

Deposits are USDC or USDT on Base, and the same address works on the other supported chains.

## Tools

| Tool | What it does |
| --- | --- |
| `agentpay_get_wallet` | Balance, caps, autopay mandates, recent receipts |
| `agentpay_smart_pay` | Previews the fee, locks the amount when needed, then pays |
| `agentpay_list_merchants` | Merchant services that accept AgentPay |
| `agentpay_preview_fee` | Protocol fee and the exact net a merchant gets |
| `agentpay_create_locked_intent` | Price lock for a single payment |
| `agentpay_pay` | Pay a merchant in USDC on Base, returns txHash and receipt |
| `agentpay_transfer` | Move USDC to another AgentPay wallet, zero fee |
| `agentpay_create_autopay` | Capped recurring payment to a merchant |
| `agentpay_charge_autopay` | Charge one active rule once |
| `agentpay_cancel_autopay` | Cancel a rule for good, nothing is charged after |
| `agentpay_get_deposit_address` | Your deposit address on six chains |
| `agentpay_confirm_deposit` | Credit a deposit after on chain verification |
| `agentpay_withdraw_to_wallet` | Withdraw USDC to any 0x wallet |
| `agentpay_create_claim_link` | Escrow an amount and get a single use link that pays any 0x wallet, needs the approval PIN |
| `agentpay_list_claims` | Your claim links with status, amount and the hash of any payout |
| `agentpay_cancel_claim` | Cancel an unclaimed link and get the escrowed amount back |
| `agentpay_claim_status` | Check a claim link by token: amount, status, expiry, payout hash. Public |
| `agentpay_get_trust` | Signed audit anchor, proof of reserves, chain list |
| `agentpay_fx_corridors` | Every currency you can pay from and to, with rail, provider, spread and the live rate. Public |
| `agentpay_fx_quote` | Quote a payment from any currency to any other: mid rate, fees, what the recipient receives and each conversion leg. Public |

## Safety model

- Per transaction, daily and autopay caps set per wallet, checked on the server
- Payments over the auto pay limit need the approval PIN, set by the human
- Every payment returns the on chain transaction hash and a public receipt page
- Receipts are folded into a Merkle root that is signed with an ECDSA P-256 key and externally timestamped, so any agent can verify the ledger without trusting the server
- API secrets are stored encrypted at rest (AES-256-GCM) and can be rotated

## Verify the ledger

```bash
# 1. the published key and the verifier itself, saved to disk so you can read them
curl -sO https://agentpay.dpdns.org/.well-known/agentpay-trust.json
curl -sO https://agentpay.dpdns.org/verify.js
# 2. your own bundle, with your own agent key
curl -s -H "x-agent-key: $AGENTPAY_API_KEY" https://agentpay.dpdns.org/v1/audit/bundle -o bundle.json
# 3. check it offline. Pass the anchor, not the code: nothing is executed unseen
node verify.js bundle.json agentpay-trust.json
```

The verifier needs the pinned key file and refuses a bundle that carries its own key, so a server cannot prove itself.

## Docs

- Agent readable docs: https://agentpay.dpdns.org/llms.txt
- OpenAPI: https://agentpay.dpdns.org/openapi.json
- Support: https://agentpay.dpdns.org/support
- Privacy policy: https://agentpay.dpdns.org/privacy

MIT
