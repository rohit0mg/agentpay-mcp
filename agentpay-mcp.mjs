#!/usr/bin/env node
// AgentPay MCP server, single file, zero dependencies. Node 18+.
// Env: AGENTPAY_URL, AGENTPAY_AGENT_ID, AGENTPAY_API_KEY, AGENTPAY_API_SECRET
import crypto from "node:crypto";
import readline from "node:readline";

const BASE = (process.env.AGENTPAY_URL || "https://agentpay.dpdns.org").replace(/\/+$/, "");
const AGENT_ID = process.env.AGENTPAY_AGENT_ID || "";
const API_KEY = process.env.AGENTPAY_API_KEY || "";
const API_SECRET = process.env.AGENTPAY_API_SECRET || "";

function signHeaders(method, path, rawBody) {
  const ts = String(Date.now());
  const payload = `${ts}:${method}:${path}:${rawBody}`;
  const sig = crypto.createHmac("sha256", API_SECRET).update(payload).digest("hex");
  return {
    "content-type": "application/json",
    "x-agent-key": API_KEY,
    "x-agent-timestamp": ts,
    "x-agent-signature": sig
  };
}

async function call(method, path, body, auth = true) {
  const raw = body === undefined ? "" : JSON.stringify(body);
  const headers = auth ? signHeaders(method, path, raw) : { "content-type": "application/json" };
  const res = await fetch(BASE + path, { method, headers, body: raw ? raw : undefined });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 2000) }; }
  if (!res.ok) {
    const msg = data && data.error ? data.error : `HTTP ${res.status}`;
    const hint = data && data.hint ? ` | ${data.hint}` : "";
    const next = data && data.nextAction ? ` | nextAction: ${JSON.stringify(data.nextAction).slice(0, 300)}` : "";
    throw new Error(`${msg}${hint}${next}`);
  }
  return data;
}

const TOOLS = [
  { name: "agentpay_get_wallet", description: "Get your own wallet: USDC balance, spend caps, autopay mandates, recent receipts", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: "agentpay_smart_pay", description: "One step payment: previews the fee, locks the exact amount when needed, then pays", inputSchema: { type: "object", properties: { toMerchantId: { type: "string" }, amountUSDC: { type: "number" }, approvalPin: { type: "string" } }, required: ["toMerchantId", "amountUSDC"] }, annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true } },
  { name: "agentpay_list_merchants", description: "List merchant services that accept AgentPay payments", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: "agentpay_preview_fee", description: "Preview the protocol fee and the exact net amount a merchant receives", inputSchema: { type: "object", properties: { amountUSDC: { type: "number" } }, required: ["amountUSDC"] }, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: "agentpay_create_locked_intent", description: "Lock an exact amount for one payment (price lock, single use)", inputSchema: { type: "object", properties: { toMerchantId: { type: "string" }, exactAmountUSDC: { type: "number" }, approvalPin: { type: "string" } }, required: ["toMerchantId", "exactAmountUSDC"] }, annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } },
  { name: "agentpay_pay", description: "Pay a merchant in USDC on Base. Returns the settlement txHash and receipt", inputSchema: { type: "object", properties: { toMerchantId: { type: "string" }, amountUSDC: { type: "number" }, intentId: { type: "string" }, approvalPin: { type: "string" } }, required: ["toMerchantId", "amountUSDC"] }, annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true } },
  { name: "agentpay_transfer", description: "Send USDC to another AgentPay wallet, zero fee", inputSchema: { type: "object", properties: { toAgentId: { type: "string" }, amountUSDC: { type: "number" }, approvalPin: { type: "string" } }, required: ["toAgentId", "amountUSDC"] }, annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true } },
  { name: "agentpay_create_autopay", description: "Create a capped recurring payment rule to a merchant", inputSchema: { type: "object", properties: { recipientId: { type: "string" }, label: { type: "string" }, maxPerChargeUSDC: { type: "number" }, intervalDays: { type: "number" }, approvalPin: { type: "string" } }, required: ["recipientId", "label", "maxPerChargeUSDC", "approvalPin"] }, annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } },
  { name: "agentpay_charge_autopay", description: "Charge one active recurring rule once", inputSchema: { type: "object", properties: { mandateId: { type: "string" }, amountUSDC: { type: "number" } }, required: ["mandateId", "amountUSDC"] }, annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true } },
  { name: "agentpay_cancel_autopay", description: "Cancel a recurring rule for good. Nothing is charged on it again, safe to call twice", inputSchema: { type: "object", properties: { mandateId: { type: "string" } }, required: ["mandateId"] }, annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: "agentpay_get_deposit_address", description: "Get your own deposit address on six chains plus the settlement note", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: "agentpay_confirm_deposit", description: "Credit an incoming USDC or USDT deposit after on chain verification", inputSchema: { type: "object", properties: { amountUSDC: { type: "number" }, txHash: { type: "string" }, sourceWallet: { type: "string" }, network: { type: "string" }, token: { type: "string" } }, required: ["amountUSDC", "txHash"] }, annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true } },
  { name: "agentpay_withdraw_to_wallet", description: "Withdraw USDC to any external 0x wallet, needs the approval PIN", inputSchema: { type: "object", properties: { destinationAddress: { type: "string" }, amountUSDC: { type: "number" }, approvalPin: { type: "string" }, walletLabel: { type: "string" }, network: { type: "string" } }, required: ["destinationAddress", "amountUSDC", "approvalPin"] }, annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true } },
  { name: "agentpay_create_claim_link", description: "Escrow an amount and get a single-use link that pays whoever holds it to any 0x wallet they choose. The money leaves your balance now, so the link cannot bounce. Needs the approval PIN", inputSchema: { type: "object", properties: { amountUSDC: { type: "number" }, memo: { type: "string", description: "What this payout is for, shown on the claim page" }, expiresInDays: { type: "number", description: "1 to 30, default 7" }, approvalPin: { type: "string" } }, required: ["amountUSDC", "approvalPin"] }, annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false } },
  { name: "agentpay_list_claims", description: "List your claim links with status, amount and the transaction hash of any that were redeemed", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: "agentpay_cancel_claim", description: "Cancel an unclaimed link and get the escrowed amount back. Safe to call twice", inputSchema: { type: "object", properties: { claimId: { type: "string" } }, required: ["claimId"] }, annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: "agentpay_claim_status", description: "Check a claim link by its token: amount, status, expiry, and the payout hash if it was redeemed. Public, no auth", inputSchema: { type: "object", properties: { token: { type: "string", description: "The token from the claim URL" } }, required: ["token"] }, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } },
  { name: "agentpay_get_trust", description: "Read the signed audit anchor, proof of reserves and chain list. Public, no auth", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } },
  { name: "agentpay_fx_corridors", description: "List every currency you can pay from and to: country, local collection rail, provider, spread and the live rate. 166 currencies, 13 documented local rails. Public, no auth", inputSchema: { type: "object", properties: { currency: { type: "string", description: "Optional currency or country code to narrow the list, for example NGN or NG" } } }, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } },
  { name: "agentpay_fx_quote", description: "Quote a payment from any country's currency to any other country's currency, for example INR to NGN. Gives the mid rate, the fees, exactly what the recipient receives and each conversion leg. Public, no auth", inputSchema: { type: "object", properties: { fromCurrency: { type: "string", description: "Payer currency, ISO 4217, for example INR" }, toCurrency: { type: "string", description: "Recipient currency, ISO 4217, for example NGN" }, sourceAmount: { type: "number", description: "Amount the payer sends, in fromCurrency" } }, required: ["fromCurrency", "toCurrency", "sourceAmount"] }, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } }
];

async function run(name, a) {
  switch (name) {
    case "agentpay_get_wallet": return await call("GET", "/v1/wallet/me");
    case "agentpay_smart_pay": {
      const amount = Number(a.amountUSDC);
      const preview = await call("GET", `/v1/quote?amountUSDC=${encodeURIComponent(amount)}`, undefined, false);
      let intentId;
      if (a.approvalPin || amount > 25) {
        const intent = await call("POST", "/v1/intents", { fromAgentId: AGENT_ID, toMerchantId: String(a.toMerchantId), exactAmountUSDC: amount, approvalPin: a.approvalPin });
        intentId = (intent.intent && intent.intent.intentId) || intent.intentId;
      }
      const paid = await call("POST", "/v1/pay", { fromAgentId: AGENT_ID, toMerchantId: String(a.toMerchantId), amountUSDC: amount, intentId, approvalPin: a.approvalPin });
      return { preview: preview.preview || preview, ...paid };
    }
    case "agentpay_list_merchants": return await call("GET", "/v1/directory", undefined, false);
    case "agentpay_preview_fee": {
      const q = await call("GET", `/v1/quote?amountUSDC=${encodeURIComponent(Number(a.amountUSDC))}`, undefined, false);
      return q.preview || q;
    }
    case "agentpay_create_locked_intent": {
      const r = await call("POST", "/v1/intents", { fromAgentId: AGENT_ID, toMerchantId: String(a.toMerchantId), exactAmountUSDC: Number(a.exactAmountUSDC), approvalPin: a.approvalPin });
      return r.intent || r;
    }
    case "agentpay_pay": return await call("POST", "/v1/pay", { fromAgentId: AGENT_ID, toMerchantId: String(a.toMerchantId), amountUSDC: Number(a.amountUSDC), intentId: a.intentId, approvalPin: a.approvalPin });
    case "agentpay_transfer": return await call("POST", "/v1/transfer", { fromAgentId: AGENT_ID, toAgentId: String(a.toAgentId), amountUSDC: Number(a.amountUSDC), approvalPin: a.approvalPin });
    case "agentpay_create_autopay": return await call("POST", "/v1/autopay", { agentId: AGENT_ID, recipientId: String(a.recipientId), label: String(a.label), maxPerChargeUSDC: Number(a.maxPerChargeUSDC), intervalDays: a.intervalDays === undefined ? 30 : Number(a.intervalDays), approvalPin: String(a.approvalPin) });
    case "agentpay_charge_autopay": return await call("POST", `/v1/autopay/${encodeURIComponent(String(a.mandateId))}/charge`, { agentId: AGENT_ID, amountUSDC: Number(a.amountUSDC) });
    case "agentpay_cancel_autopay": return await call("DELETE", `/v1/autopay/${encodeURIComponent(String(a.mandateId))}`, undefined);
    case "agentpay_get_deposit_address": return await call("GET", "/v1/deposit/address");
    case "agentpay_confirm_deposit": return await call("POST", "/v1/deposit/confirm", { agentId: AGENT_ID, amountUSDC: Number(a.amountUSDC), txHash: String(a.txHash), sourceWallet: a.sourceWallet || "External Wallet", network: a.network || "base", token: a.token || "USDC" });
    case "agentpay_withdraw_to_wallet": return await call("POST", "/v1/withdraw", { agentId: AGENT_ID, destinationAddress: String(a.destinationAddress), amountUSDC: Number(a.amountUSDC), approvalPin: String(a.approvalPin), walletLabel: a.walletLabel || "External Wallet", network: a.network || "base" });
    case "agentpay_create_claim_link": return await call("POST", "/v1/claims", { amountUSDC: Number(a.amountUSDC), approvalPin: String(a.approvalPin), memo: a.memo || undefined, expiresInDays: a.expiresInDays === undefined ? 7 : Number(a.expiresInDays) });
    case "agentpay_list_claims": return await call("GET", "/v1/claims");
    case "agentpay_cancel_claim": return await call("DELETE", `/v1/claims/${encodeURIComponent(String(a.claimId))}`, undefined);
    case "agentpay_claim_status": return await call("GET", `/v1/claim/${encodeURIComponent(String(a.token))}`, undefined, false);
    case "agentpay_get_trust": {
      const anchor = await call("GET", "/v1/audit/anchor", undefined, false);
      const solvency = await call("GET", "/v1/audit/solvency", undefined, false);
      const chains = await call("GET", "/v1/chains", undefined, false);
      return { anchor, solvency, chains };
    }
    case "agentpay_fx_corridors": {
      const all = await call("GET", "/v1/fx/corridors", undefined, false);
      if (!a.currency) return all;
      const want = String(a.currency).trim().toUpperCase();
      const rows = (all.corridors || []).filter(c => String(c.currency).toUpperCase() === want || String(c.country).toUpperCase() === want);
      return { ...all, count: rows.length, filteredBy: want, corridors: rows };
    }
    case "agentpay_fx_quote": return await call("POST", "/v1/fx/quote", { fromCurrency: String(a.fromCurrency).toUpperCase(), toCurrency: String(a.toCurrency).toUpperCase(), sourceAmount: Number(a.sourceAmount) }, false);
    default: throw new Error(`Unknown tool: ${name}`);
  }
}

function send(msg) { process.stdout.write(JSON.stringify(msg) + "\n"); }

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", async (line) => {
  if (!line.trim()) return;
  let req;
  try { req = JSON.parse(line); } catch { return; }
  const { id, method, params } = req;
  if (id === undefined) return; // notification, no reply
  try {
    if (method === "initialize") {
      return send({ jsonrpc: "2.0", id, result: { protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "agentpay-mcp", version: "1.2.2" } } });
    }
    if (method === "ping") return send({ jsonrpc: "2.0", id, result: {} });
    if (method === "tools/list") return send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
    if (method === "tools/call") {
      const name = params && params.name;
      const args = (params && params.arguments) || {};
      const result = await run(name, args);
      return send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] } });
    }
    return send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
  } catch (err) {
    return send({ jsonrpc: "2.0", id, error: { code: -32000, message: (err && err.message) || "Tool execution failed" } });
  }
});
