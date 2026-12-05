import * as React from "react";
import { Heading, Separator, Stack, Text } from "@chakra-ui/react";
import { Switch } from "../../ui/switch";
import { AiAssistantSettings } from "./AiAssistantSettings";
import { ConnectAiSettings } from "./ConnectAiSettings";
import { AI_PLAYERS, GAME_CHANGES, LLMS, useAiSwitches } from "./useAiSwitches";

/**
 * The AI tab of Game settings (forGm: the game's AI switches and its /ai assistant to set up)
 * and of your own Player settings (whether /ai works here): then connecting your own AI app.
 * Nothing about AI shows while the game's "Enable LLMs" switch is off.
 */
export const AiSettingsTab = ({ forGm = false }) => {
  const switches = useAiSwitches();

  return (
    <Stack gap={4} p={3} overflowY="auto" height="100%" className="nm_aiSettingsTab">
      {forGm && (
        <Stack gap={2}>
          <Heading size="sm">AI in this game</Heading>
          <Switch size="sm" checked={switches.llms} disabled={!switches.loaded}
            inputProps={{ "aria-label": "Enable LLMs" }}
            onCheckedChange={(e) => switches.set(LLMS, e.checked)}>
            Enable LLMs
          </Switch>
          <Text fontSize="xs" color="fg.muted">
            AI models may act in the game: the /ai assistant and AI apps connected over MCP. Off: none of them can,
            and existing connections stop working until it's back on.
          </Text>
          <Switch size="sm" checked={switches.aiPlayers} disabled={!switches.loaded || !switches.llms}
            inputProps={{ "aria-label": "Enable AI players" }}
            onCheckedChange={(e) => switches.set(AI_PLAYERS, e.checked)}>
            Enable AI players
          </Switch>
          <Text fontSize="xs" color="fg.muted">
            AI-driven players GMs add in the Players panel. Off: none can be added, and no AI acts as one.
          </Text>
          <Switch size="sm" checked={switches.gameChanges} disabled={!switches.loaded || !switches.llms}
            inputProps={{ "aria-label": "Allow changing the game" }}
            onCheckedChange={(e) => switches.set(GAME_CHANGES, e.checked)}>
            Allow changing the game
          </Switch>
          <Text fontSize="xs" color="fg.muted">
            AIs may build and change the game, as far as their player may: tokens, cards, maps, turn order, layouts,
            actions and settings. Off: they only play (chat, roll, move tokens, end turns, run actions).
          </Text>
        </Stack>
      )}
      {switches.loaded && !switches.llms && (
        <Text fontSize="sm" color="fg.muted">
          AI is off in this game.{forGm ? "" : " A GM turns it on in Game settings → AI."}
        </Text>
      )}
      {switches.llms && (
        <>
          {forGm && <Separator />}
          <Stack gap={2}>
            <Heading size="sm">AI assistant (/ai in chat)</Heading>
            <AiAssistantSettings readOnly={!forGm} />
          </Stack>
          <Separator />
          <Stack gap={2}>
            <Heading size="sm">Connect your own AI app</Heading>
            <ConnectAiSettings />
          </Stack>
        </>
      )}
    </Stack>
  );
};

export default AiSettingsTab;
