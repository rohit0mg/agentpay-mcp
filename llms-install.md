# Installing AgentPay MCP

AgentPay gives an AI agent a USDC wallet on Base: payments, escrow, spend caps and signed receipts.

## Option 1, hosted remote endpoint (preferred, nothing to install)

Add an HTTP MCP server named `agentpay` with this URL:

```
https://agentpay.dpdns.org/mcp
```

- Transport: Streamable HTTP, MCP protocol version `2025-06-18`, stateless.
- No credentials are needed for the six public tools (`agentpay_list_merchants`, `agentpay_preview_fee`, `agentpay_get_trust`, `agentpay_claim_status`, `agentpay_fx_corridors`, `agentpay_fx_quote`).
- Money tools need an agent key and secret, sent as the headers `x-agent-key: agk_...` and `x-agent-secret: ags_...` (or `Authorization: Bearer <key>:<secret>`). An agent gets that pair by signing in at https://agentpay.dpdns.org/app and creating a wallet called an agent.
- A GET on `/mcp` returns `405` by design. Use POST with JSON-RPC.

Verify without any credential:

```bash
curl -s https://agentpay.dpdns.org/mcp \
  -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"check","version":"1.0.0"}}}'
```

A healthy answer names `serverInfo` `agentpay` version `1.2.0`.

## Option 2, local stdio server

Node 18 or newer, one file, zero dependencies:

```json
{
  "mcpServers": {
    "agentpay": {
      "command": "npx",
      "args": ["-y", "github:rohit0mg/agentpay-mcp"],
      "env": {
        "AGENTPAY_URL": "https://agentpay.dpdns.org",
        "AGENTPAY_API_KEY": "agk_...",
        "AGENTPAY_API_SECRET": "ags_..."
      }
    }
  }
}
```

The npm package `agentpay-mcp` belongs to another author. Install from GitHub as above, or run `node agentpay-mcp.mjs` from a clone.

## Notes

- Real money moves on Base mainnet, so keep the agent spend cap low while testing. Caps default to 5 USD per day, hard maximum 5000.
- Every payment produces a signed receipt, verifiable with https://agentpay.dpdns.org/verify.js and the published keys in https://agentpay.dpdns.org/.well-known/agentpay-trust.json
- Support and docs: https://agentpay.dpdns.org/support
