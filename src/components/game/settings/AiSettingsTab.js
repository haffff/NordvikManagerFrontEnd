import * as React from "react";
import { Heading, Separator, Stack } from "@chakra-ui/react";
import { AiAssistantSettings } from "./AiAssistantSettings";
import { ConnectAiSettings } from "./ConnectAiSettings";

/**
 * The AI tab of Game settings (forGm: the game's /ai assistant to set up) and of your own
 * Player settings (whether /ai works here): then connecting your own AI app to the game.
 */
export const AiSettingsTab = ({ forGm = false }) => (
  <Stack gap={4} p={3} overflowY="auto" height="100%" className="nm_aiSettingsTab">
    <Stack gap={2}>
      <Heading size="sm">AI assistant (/ai in chat)</Heading>
      <AiAssistantSettings readOnly={!forGm} />
    </Stack>
    <Separator />
    <Stack gap={2}>
      <Heading size="sm">Connect your own AI app</Heading>
      <ConnectAiSettings />
    </Stack>
  </Stack>
);

export default AiSettingsTab;
