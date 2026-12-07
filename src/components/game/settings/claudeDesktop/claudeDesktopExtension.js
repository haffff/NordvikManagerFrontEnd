import bridgeScript from "./nordvik-bridge.cjs?raw";
import { zipStore } from "../../../../helpers/zipStore";

// A Claude Desktop extension (.mcpb: a zip with manifest.json and a small Node server) for one
// connection to this game: dropped on Claude Desktop's Settings → Desktop app → Extensions, it
// installs and asks for the token, which it keeps in the system's secret store. The file holds the game's address but no secret. The
// server is nordvik-bridge.cjs, run with Claude Desktop's own Node.js: nothing else to install.
// Manifest format: https://github.com/modelcontextprotocol/mcpb/blob/main/MANIFEST.md

const slug = (text) =>
  String(text ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

/** The manifest for a connection (info: the token's { id, name }) to the MCP endpoint at url. */
export function extensionManifest(url, info) {
  const label = info?.name?.trim() || "NordvikManager game";
  // One installed extension per connection: its own name, so several games can be added.
  const id = slug(info?.id).slice(0, 8) || slug(label) || "game";
  return {
    manifest_version: "0.3",
    name: `nordvik-${id}`,
    display_name: `NordvikManager: ${label}`,
    version: "1.0.0",
    description: "Lets Claude look at and play your NordvikManager game, as the player this connection acts as.",
    author: { name: "NordvikManager" },
    server: {
      type: "node",
      entry_point: "server/index.js",
      mcp_config: {
        command: "node",
        args: ["${__dirname}/server/index.js"],
        env: { NORDVIK_URL: url, NORDVIK_TOKEN: "${user_config.token}" },
      },
    },
    user_config: {
      token: {
        type: "string",
        title: "Connection token",
        description: "The token the game showed when you made this connection (it starts with nmat_).",
        sensitive: true,
        required: true,
      },
    },
    tools_generated: true,
    compatibility: { runtimes: { node: ">=18.0.0" } },
  };
}

/** The extension's file name and bytes. */
export function buildClaudeDesktopExtension(url, info) {
  const manifest = extensionManifest(url, info);
  return {
    fileName: `${manifest.name}.mcpb`,
    bytes: zipStore([
      { name: "manifest.json", data: JSON.stringify(manifest, null, 2) },
      { name: "server/index.js", data: bridgeScript },
    ]),
  };
}

/** Saves the extension through the browser's download. */
export function downloadClaudeDesktopExtension(url, info) {
  const { fileName, bytes } = buildClaudeDesktopExtension(url, info);
  const href = URL.createObjectURL(new Blob([bytes], { type: "application/zip" }));
  const link = document.createElement("a");
  link.href = href;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}
