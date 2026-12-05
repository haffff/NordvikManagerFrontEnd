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
    where: "Settings → Developer → Edit Config (claude_desktop_config.json), then restart Claude. Needs Node.js:",
    snippet: (url, token) => JSON.stringify({
      mcpServers: {
        [MCP_SERVER_NAME]: {
          command: "npx",
          args: ["-y", "mcp-remote", url, "--header", `Authorization:Bearer ${token}`],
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
