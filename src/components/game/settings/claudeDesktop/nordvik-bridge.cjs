#!/usr/bin/env node
// NordvikManager's Claude Desktop extension (see claudeDesktopExtension.js, which packs this
// file): Claude Desktop runs it with its own Node.js and talks MCP to it over stdin/stdout,
// one JSON-RPC message per line; it passes each message to the game's MCP endpoint
// (Streamable HTTP) with the connection's token, and writes back what the server answers.
// No dependencies: Node 18+ (fetch). NORDVIK_URL is the endpoint, NORDVIK_TOKEN the token.
"use strict";

const url = process.env.NORDVIK_URL;
const token = (process.env.NORDVIK_TOKEN || "").trim();
let sessionId = null;
let protocolVersion = null;

const log = (...parts) => process.stderr.write(`[nordvik] ${parts.join(" ")}\n`);
const write = (message) => process.stdout.write(JSON.stringify(message) + "\n");

// A request (it has an id) gets an error answer when the server can't be reached or refuses.
const fail = (message, text) => {
  log(text);
  if (message && message.id !== undefined && message.method !== undefined)
    write({ jsonrpc: "2.0", id: message.id, error: { code: -32000, message: text } });
};

// What the server sent back: one JSON-RPC message or a batch. The protocol version the
// server agreed to (its answer to initialize) goes with every later request.
const writeAll = (body) => {
  for (const message of Array.isArray(body) ? body : [body]) {
    if (message?.result?.serverInfo && typeof message.result.protocolVersion === "string")
      protocolVersion = message.result.protocolVersion;
    write(message);
  }
};

// text/event-stream: each event's data lines make one JSON-RPC message.
async function readEvents(response) {
  const decoder = new TextDecoder();
  let buffer = "";
  let data = [];
  const flush = () => {
    if (!data.length) return;
    const text = data.join("\n");
    data = [];
    try {
      writeAll(JSON.parse(text));
    } catch {
      log("Ignored an event that isn't JSON:", text.slice(0, 200));
    }
  };
  const line = (raw) => {
    const text = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    if (text === "") flush();
    else if (text.startsWith("data:")) data.push(text.slice(5).replace(/^ /, ""));
  };
  for await (const chunk of response.body) {
    buffer += decoder.decode(chunk, { stream: true });
    let end;
    while ((end = buffer.indexOf("\n")) >= 0) {
      line(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
    }
  }
  if (buffer) line(buffer);
  flush();
}

async function forward(message) {
  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    Authorization: `Bearer ${token}`,
  };
  if (sessionId) headers["Mcp-Session-Id"] = sessionId;
  if (protocolVersion) headers["MCP-Protocol-Version"] = protocolVersion;

  let response;
  try {
    response = await fetch(url, { method: "POST", headers, body: JSON.stringify(message) });
  } catch (error) {
    return fail(message, `Can't reach the game at ${url} (${error.cause?.code || error.message}). Is the GM's server running and reachable from this computer?`);
  }

  const session = response.headers.get("mcp-session-id");
  if (session) sessionId = session;

  if (response.status === 401 || response.status === 403) {
    return fail(message, "The game refused the token: it may be revoked or expired, or AI may be off for this game. Make a new connection in the game and update the token in Claude's extension settings.");
  }
  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 300);
    return fail(message, `The game answered ${response.status}${detail ? `: ${detail}` : ""}`);
  }
  if (response.status === 202) return; // a notification or a response: nothing comes back

  const type = response.headers.get("content-type") || "";
  try {
    if (type.includes("text/event-stream")) {
      await readEvents(response);
    } else {
      const text = await response.text();
      if (text.trim()) writeAll(JSON.parse(text));
    }
  } catch (error) {
    fail(message, `Couldn't read the game's answer: ${error.message}`);
  }
}

if (!url || !token) {
  log(!url ? "NORDVIK_URL isn't set." : "No token: set it in Claude's settings for this extension.");
}

const pending = new Set();
let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  input += chunk;
  let end;
  while ((end = input.indexOf("\n")) >= 0) {
    const line = input.slice(0, end).trim();
    input = input.slice(end + 1);
    if (!line) continue;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      log("Ignored a line that isn't JSON.");
      continue;
    }
    if (!url || !token) {
      fail(message, !url ? "The extension has no game address." : "No token: open Claude's settings for this extension and paste the connection's token.");
      continue;
    }
    const task = forward(message).finally(() => pending.delete(task));
    pending.add(task);
  }
});
process.stdin.on("end", async () => {
  await Promise.allSettled([...pending]);
  process.exit(0);
});
