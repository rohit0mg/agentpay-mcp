// Contract tests for the AgentPay MCP server.
// They spawn the real server over stdio and check what it actually answers,
// so a tool that loses a hint or a description fails here before release.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

function runServer(requests, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(root, 'agentpay-mcp.mjs')], {
      cwd: root,
      env: {
        ...process.env,
        AGENTPAY_AGENT_ID: 'agent_test',
        AGENTPAY_API_KEY: 'agk_test',
        AGENTPAY_API_SECRET: 'ags_test',
        AGENTPAY_URL: 'http://127.0.0.1:1',
      },
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    const out = [];
    let buf = '';
    let done = false;
    const finish = (fn, arg) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      child.kill();
      fn(arg);
    };
    const timer = setTimeout(() => finish(reject, new Error('the server did not answer in time')), timeoutMs);
    child.stdout.on('data', (d) => {
      buf += d.toString();
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        try { out.push(JSON.parse(line)); } catch { finish(reject, new Error('the server wrote a line that is not JSON: ' + line)); return; }
      }
      if (out.length >= requests.length) finish(resolve, out);
    });
    child.on('error', (e) => finish(reject, e));
    for (const r of requests) child.stdin.write(JSON.stringify(r) + '\n');
  });
}

const toolsReply = (replies) => {
  const miss = replies.find((r) => r.id === 'list');
  assert.ok(miss && miss.result, 'tools/list returns a result');
  assert.ok(Array.isArray(miss.result.tools), 'tools/list returns an array of tools');
  return miss.result.tools;
};

test('initialize reports the version in package.json', async () => {
  const [init] = await runServer([{ jsonrpc: '2.0', id: 'init', method: 'initialize', params: {} }]);
  assert.equal(init.result.serverInfo.name, 'agentpay-mcp');
  assert.equal(init.result.serverInfo.version, pkg.version);
  assert.equal(typeof init.result.protocolVersion, 'string');
});

test('tools/list answers every declared tool with a description and an object schema', async () => {
  const tools = toolsReply(await runServer([{ jsonrpc: '2.0', id: 'list', method: 'tools/list', params: {} }]));
  assert.ok(tools.length >= 14, 'at least 14 tools');
  const names = new Set();
  for (const t of tools) {
    assert.equal(typeof t.name, 'string');
    assert.ok(t.name.startsWith('agentpay_'), t.name + ' keeps the agentpay_ prefix');
    assert.ok(!names.has(t.name), 'duplicate tool name ' + t.name);
    names.add(t.name);
    assert.ok(typeof t.description === 'string' && t.description.length > 10, t.name + ' has a description');
    assert.equal(t.inputSchema && t.inputSchema.type, 'object', t.name + ' declares an object input schema');
  }
});

test('every tool carries all four boolean hints', async () => {
  const tools = toolsReply(await runServer([{ jsonrpc: '2.0', id: 'list', method: 'tools/list', params: {} }]));
  const keys = ['readOnlyHint', 'destructiveHint', 'idempotentHint', 'openWorldHint'];
  for (const t of tools) {
    assert.ok(t.annotations && typeof t.annotations === 'object', t.name + ' has annotations');
    for (const k of keys) {
      assert.equal(typeof t.annotations[k], 'boolean', t.name + ' is missing a boolean ' + k);
    }
  }
});

test('the hints do not contradict each other', async () => {
  const tools = toolsReply(await runServer([{ jsonrpc: '2.0', id: 'list', method: 'tools/list', params: {} }]));
  for (const t of tools) {
    if (t.annotations.readOnlyHint) {
      assert.equal(t.annotations.destructiveHint, false, t.name + ' is read only, so it cannot be destructive');
    }
  }
  const trust = tools.find((t) => t.name === 'agentpay_get_trust');
  assert.equal(trust.annotations.readOnlyHint, true, 'get_trust only reads');
  assert.equal(trust.annotations.destructiveHint, false, 'get_trust destroys nothing');
  assert.equal(trust.annotations.openWorldHint, true, 'get_trust reaches out over the network');
});

test('an unknown method answers with a JSON-RPC error, not silence', async () => {
  const [r] = await runServer([{ jsonrpc: '2.0', id: 7, method: 'no/such/method', params: {} }]);
  assert.equal(r.id, 7);
  assert.equal(r.error.code, -32601);
});
