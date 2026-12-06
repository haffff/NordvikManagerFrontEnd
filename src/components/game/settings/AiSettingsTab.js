import * as React from "react";
import { Field, Text } from "@chakra-ui/react";
import { Switch } from "../../ui/switch";
import { AiAssistantSettings } from "./AiAssistantSettings";
import { ConnectAiSettings } from "./ConnectAiSettings";
import { SettingCard, SettingsColumn, SettingsGroup } from "./SettingsLayout";
import { AI_PLAYERS, GAME_CHANGES, LLMS, useAiSwitches } from "./useAiSwitches";

const guide = (anchor) => `/user-guide/using-ai#${anchor}`;

const SWITCHES = [
  {
    name: LLMS,
    state: "llms",
    label: "Enable LLMs",
    help: "AI models may act in this game: the /ai assistant and AI apps connected over MCP. Off: none of them can, and connected apps stop working until it's back on.",
    docUrl: guide("turning-ai-on-in-a-game-gms"),
  },
  {
    name: AI_PLAYERS,
    state: "aiPlayers",
    label: "Enable AI players",
    help: "AI-driven players GMs add in the Players panel. Off: none can be added, and no AI acts as one.",
    docUrl: guide("ai-players"),
    needsLlms: true,
  },
  {
    name: GAME_CHANGES,
    state: "gameChanges",
    label: "Allow changing the game",
    help: "AIs may build and change the game, as far as their player may: tokens, cards, maps, turn order, layouts, actions and settings. Off: they only play (chat, roll, move tokens, end turns, run actions).",
    docUrl: guide("what-the-ai-can-do"),
    needsLlms: true,
  },
];

/**
 * The AI tab of Game settings (forGm: the game's AI switches and its /ai assistant to set up)
 * and of your own Player settings (whether /ai works here): then connecting your own AI app.
 * Laid out as every settings tab: titled groups of cards, one setting each.
 * Nothing about AI shows while the game's "Enable LLMs" switch is off.
 */
export const AiSettingsTab = ({ forGm = false }) => {
  const switches = useAiSwitches();

  return (
    <SettingsColumn className="nm_aiSettingsTab">
      {forGm && (
        <SettingsGroup title="AI in this game">
          {SWITCHES.map((s) => {
            const disabled = !switches.loaded || (s.needsLlms && !switches.llms);
            return (
              <SettingCard key={s.name} id={s.name} label={s.label} help={s.help} docUrl={s.docUrl} disabled={disabled}>
                <Switch
                  checked={switches[s.state]}
                  disabled={disabled}
                  inputProps={{ "aria-label": s.label }}
                  onCheckedChange={(e) => switches.set(s.name, e.checked)}
                />
              </SettingCard>
            );
          })}
        </SettingsGroup>
      )}
      {switches.loaded && !switches.llms && !forGm && (
        <SettingsGroup title="AI">
          <SettingCard id="aiOff" label="AI is off in this game" docUrl={guide("turning-ai-on-in-a-game-gms")}>
            <Field.HelperText fontSize="xs" color="gray.400">A GM turns it on in Game settings → AI.</Field.HelperText>
          </SettingCard>
        </SettingsGroup>
      )}
      {switches.loaded && !switches.llms && forGm && (
        <Text fontSize="xs" color="gray.400" px={3}>
          Turn on Enable LLMs to set up the AI assistant and connect AI apps.
        </Text>
      )}
      {switches.llms && (
        <>
          <AiAssistantSettings readOnly={!forGm} />
          <ConnectAiSettings />
        </>
      )}
    </SettingsColumn>
  );
};

export default AiSettingsTab;
