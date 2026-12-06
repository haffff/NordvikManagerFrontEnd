// Copy-paste setup for the AI apps a player may connect to the game's MCP endpoint, with
// their token. Each app keeps it in its own config; the token works until revoked or expired.

export const MCP_SERVER_NAME = "nordvik";

export const AI_APPS = [
  {
    id: "claude-code",
    name: "Claude Code",
    where: "Run in a terminal:",
    snippet: (url, token) =>
      `claude mcp add --transport http ${MCP_SERVER_NAME} ${url} --header "Authorization: Bearer ${token}"`,
  },
  {
    id: "claude-desktop",
    name: "Claude Desktop",
    // The menus moved between versions (Settings → Developer → Edit Config; newer ones under
    // Extensions), so the file itself. Not "Add custom connector": Anthropic's servers reach
    // those, so they need a public https address, and they sign in with OAuth, not a token.
    where:
      "Put this in claude_desktop_config.json (create it if it's missing): %APPDATA%\\Claude\\ on Windows, " +
      "~/Library/Application Support/Claude/ on macOS (or Claude's own Settings → Developer → Edit Config). " +
      "Then quit Claude completely (on Windows also from the tray) and start it again. Needs Node.js. " +
      "\"Add custom connector\" won't work for this: it needs a public https address.",
    snippet: (url, token) => JSON.stringify({
      mcpServers: {
        [MCP_SERVER_NAME]: {
          command: "npx",
          // mcp-remote refuses plain http unless told (it allows it only for localhost).
          args: ["-y", "mcp-remote", url, "--header", `Authorization:Bearer ${token}`, ...(/^http:/i.test(url) ? ["--allow-http"] : [])],
        },
      },
    }, null, 2),
  },
  {
    id: "vscode",
    name: "VS Code (Copilot)",
    where: "In .vscode/mcp.json (or MCP: Open User Configuration):",
    snippet: (url, token) => JSON.stringify({
      servers: {
        [MCP_SERVER_NAME]: { type: "http", url, headers: { Authorization: `Bearer ${token}` } },
      },
    }, null, 2),
  },
  {
    id: "cursor",
    name: "Cursor",
    where: "In ~/.cursor/mcp.json:",
    snippet: (url, token) => JSON.stringify({
      mcpServers: {
        [MCP_SERVER_NAME]: { url, headers: { Authorization: `Bearer ${token}` } },
      },
    }, null, 2),
  },
];

/** The address to put in the snippets: the server's first, or a placeholder the user fills in. */
export const mcpUrlOf = (connection) => connection?.urls?.[0] ?? "<GM server address>/mcp";
