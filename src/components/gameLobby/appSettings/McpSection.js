import * as React from "react";
import { Badge, Box, Heading, HStack, Stack, Text } from "@chakra-ui/react";

import WebHelper from "../../../helpers/WebHelper";
import { Switch } from "../../ui/switch";
import { showError } from "./serverErrors";

/**
 * Application Settings → Server → Connect your own AI app (MCP): whether users may connect their
 * own AI apps (Claude, Copilot, Cursor) to games here, and whether only GMs may. Each game's GM
 * still turns AI on in that game. Off, or GM-only for a player: their connections stop working,
 * and work again once allowed.
 */
export const McpSection = ({ mcp, canEdit, onSaved }) => {
  const [busy, setBusy] = React.useState(false);

  const save = async (patch) => {
    setBusy(true);
    try {
      const response = await WebHelper.putAsync("serversettings/mcp", { enabled: mcp.enabled, gmOnly: mcp.gmOnly, ...patch });
      if (!response?.ok) {
        await showError("Could not save the MCP settings", response);
        return;
      }
      onSaved(await response.json());
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box as="section" aria-label="Connect your own AI app">
      <Stack gap={3}>
        <Heading size="md">
          Connect your own AI app (MCP){" "}
          <Badge colorPalette={mcp.enabled ? "green" : "gray"} variant="subtle">
            {!mcp.enabled ? "Off" : mcp.gmOnly ? "GMs only" : "On"}
          </Badge>
        </Heading>
        <Text fontSize="sm" color="fg.muted">
          Users connect their own AI apps (Claude, Copilot in VS Code, Cursor) to a game here, in Settings → AI.
          The app acts as them, with their rights, in games whose GM turns AI on. It runs on their computer, with their
          own AI subscription: nothing goes through this server's AI provider.
        </Text>
        <HStack gap={3}>
          <Switch checked={mcp.enabled} disabled={!canEdit || busy} inputProps={{ "aria-label": "Allow connecting AI apps" }}
            onCheckedChange={(e) => save({ enabled: e.checked })} />
          <Text fontSize="sm">Allow connecting AI apps</Text>
        </HStack>
        <HStack gap={3}>
          <Switch checked={mcp.gmOnly} disabled={!canEdit || busy || !mcp.enabled} inputProps={{ "aria-label": "Only GMs may connect AI apps" }}
            onCheckedChange={(e) => save({ gmOnly: e.checked })} />
          <Text fontSize="sm" opacity={mcp.enabled ? 1 : 0.5}>Only GMs may connect AI apps</Text>
        </HStack>
        <Text fontSize="xs" color="fg.muted">
          GMs only: players don't see it, and their connections stop working. Safer when you don't know every player:
          an AI app acts much faster than a person.
        </Text>
      </Stack>
    </Box>
  );
};

export default McpSection;
