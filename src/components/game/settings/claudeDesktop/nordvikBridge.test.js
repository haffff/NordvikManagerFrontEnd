// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

// The bridge run as Claude Desktop runs it (node, stdin/stdout), against a fake game server.
const BRIDGE = fileURLToPath(new URL('./nordvik-bridge.cjs', import.meta.url));

let server;
let url;
const seen = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const message = JSON.parse(body);
      seen.push({ headers: req.headers, message });
      if (req.headers.authorization !== 'Bearer nmat_good') {
        res.writeHead(401).end();
      } else if (message.id === undefined) {
        res.writeHead(202).end();
      } else if (message.method === 'initialize') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ jsonrpc: '2.0', id: message.id, result: { protocolVersion: '2025-06-18', serverInfo: { name: 'nordvik' }, capabilities: {} } }));
      } else {
        // Streamable HTTP's other answer: server-sent events, split across writes.
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write('event: message\ndata: {"jsonrpc":"2.0",');
        res.end(`"id":${message.id},"result":{"tools":[{"name":"roll_dice"}]}}\n\n`);
      }
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${server.address().port}/mcp`;
});

afterAll(() => new Promise((resolve) => server.close(resolve)));

function runBridge(token, messages) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [BRIDGE], { env: { ...process.env, NORDVIK_URL: url, NORDVIK_TOKEN: token } });
    let out = '';
    child.stdout.on('data', (c) => (out += c));
    child.on('error', reject);
    child.on('exit', () => resolve(out.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))));
    // One after another, as a client does: the answer to initialize comes before the rest.
    (async () => {
      for (const m of messages) {
        child.stdin.write(JSON.stringify(m) + '\n');
        await new Promise((r) => setTimeout(r, 150));
      }
      child.stdin.end();
    })();
  });
}

describe('nordvik-bridge', () => {
  it('passes messages to the game and its answers back, JSON and event streams', async () => {
    seen.length = 0;
    const out = await runBridge('nmat_good', [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude' } } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    ]);

    expect(out).toEqual([
      { jsonrpc: '2.0', id: 1, result: { protocolVersion: '2025-06-18', serverInfo: { name: 'nordvik' }, capabilities: {} } },
      { jsonrpc: '2.0', id: 2, result: { tools: [{ name: 'roll_dice' }] } },
    ]);
    expect(seen[0].headers.accept).toBe('application/json, text/event-stream');
    // The agreed version goes with the requests after initialize.
    expect(seen[2].headers['mcp-protocol-version']).toBe('2025-06-18');
  }, 15000);

  it('answers a request with an error saying why when the token is refused', async () => {
    const out = await runBridge('nmat_revoked', [{ jsonrpc: '2.0', id: 7, method: 'tools/list' }]);

    expect(out).toHaveLength(1);
    expect(out[0].id).toBe(7);
    expect(out[0].error.message).toMatch(/refused the token/);
  }, 15000);
});
