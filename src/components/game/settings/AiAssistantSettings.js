import * as React from "react";
import { Badge, Button, Code, Field, Flex, Input, NativeSelect, Text } from "@chakra-ui/react";
import { Switch } from "../../ui/switch";
import { ActiveWebHelper as WebHelper } from "../../../helpers/transport";
import ClientMediator from "../../../ClientMediator";
import { isAvailable, useGameHostInfo } from "../../../host/hostInfo";
import { toaster } from "../../ui/toaster";
import { SettingCard, SettingsActions, SettingsGroup } from "./SettingsLayout";

// AssistantAccess on the server; it may come as a number or a name.
const GMS = 0;
const EVERYONE = 1;
const accessOf = (value) => (value === EVERYONE || value === "Everyone" ? EVERYONE : GMS);

const DOC_URL = "/user-guide/using-ai#the-ai-assistant-ai";
const TITLE = "AI assistant (/ai in chat)";

// Only a note: the group with one card saying it.
const Note = ({ id, label, text, color }) => (
  <SettingsGroup title={TITLE}>
    <SettingCard id={id} label={label} docUrl={DOC_URL}>
      {text && <Field.HelperText fontSize="xs" color={color ?? "gray.400"}>{text}</Field.HelperText>}
    </SettingCard>
  </SettingsGroup>
);

/**
 * The game's AI assistant (/ai in chat): whether it answers, who may ask, how often, and which AI
 * player it speaks as. The AI provider is the server owner's (Application Settings → Server);
 * every player sees whether /ai works here, GMs change it (in Game settings; readOnly elsewhere).
 * A group of setting cards, as every settings tab.
 */
export const AiAssistantSettings = ({ readOnly = false }) => {
  const [settings, setSettings] = React.useState(undefined);
  const [agents, setAgents] = React.useState(null); // null until loaded
  const [draft, setDraft] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  // A game hosted in a browser has no AI provider to set (its "no-ai" limitation); the server-only
  // agent routes tell the two hosts apart.
  const onGmServer = isAvailable(useGameHostInfo(), "api/Agent/tokens");

  const load = React.useCallback(async () => {
    const value = (await WebHelper.getAsync("assistant/settings")) ?? null;
    setSettings(value);
    if (value)
      setDraft({
        enabled: Boolean(value.enabled),
        access: accessOf(value.access),
        dailyLimitPerPlayer: String(value.dailyLimitPerPlayer ?? 20),
        actAsPlayerId: value.actAsPlayerId ?? "",
      });
  }, []);

  React.useEffect(() => {
    load().catch(() => setSettings(null));
    ClientMediator.sendCommandWaitForRegisterAsync("Game", "GetPlayers", { uniqueKey: "aiassistant_players" }, true)
      .then((players) => setAgents((players ?? []).filter((p) => p.isAgent)))
      .catch(() => setAgents([]));
  }, [load]);

  if (!onGmServer)
    return <Note id="aiAssistantHost" label="Not available" text="The AI assistant needs a GM server: a game hosted in a browser can't use one." />;
  if (settings === undefined) return <Note id="aiAssistantLoading" label="Loading…" />;
  if (settings === null || !draft)
    return <Note id="aiAssistantError" label="Couldn't load the AI assistant's settings." color="red.300" />;

  const canEdit = Boolean(settings.canEdit) && !readOnly;
  const validLimit = /^\d{1,4}$/.test(draft.dailyLimitPerPlayer.trim()) && Number(draft.dailyLimitPerPlayer) <= 1000;
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));

  const save = async () => {
    setBusy(true);
    try {
      const response = await WebHelper.postAsync("assistant/settings", {
        gameId: WebHelper.GameId,
        enabled: draft.enabled,
        access: draft.access,
        dailyLimitPerPlayer: Number(draft.dailyLimitPerPlayer.trim()),
        actAsPlayerId: draft.actAsPlayerId || null,
      });
      if (response?.status === 200) {
        toaster.create({ type: "success", description: "Saved." });
        await load();
      } else {
        toaster.create({ type: "error", description: `Couldn't save: ${response?.body?.error ?? "the server refused it"}` });
      }
    } catch {
      toaster.create({ type: "error", description: "Couldn't save: the GM server didn't answer." });
    } finally {
      setBusy(false);
    }
  };

  const works = settings.serverConfigured && settings.enabled;

  return (
    <SettingsGroup title={TITLE}>
      <SettingCard id="aiAssistantStatus" label="Status" docUrl={DOC_URL}
        help="Ask the AI in chat: /ai answers you and the GMs, /ai! answers everyone. It looks at the game and can act in it, with the rights of the player it speaks as.">
        <Flex align="center" gap={2} className="nm_aiAssistant">
          <Badge colorPalette={works ? "green" : "gray"} className="nm_aiAssistantState">
            {works ? "On" : "Off"}
          </Badge>
          <Text fontSize="sm">
            {!settings.serverConfigured
              ? "The GM server has no AI provider: its owner sets one in Application Settings → Server → AI assistant."
              : `Answers with ${settings.model}.`}
          </Text>
        </Flex>
        <Field.HelperText fontSize="xs" color="gray.400">
          Try <Code fontSize="xs">/ai who's next in turn order?</Code> in chat. What it posts is marked{" "}
          <Badge colorPalette="purple" size="xs">AI</Badge>.
        </Field.HelperText>
      </SettingCard>

      {canEdit ? (
        <form onSubmit={(e) => { e.preventDefault(); save(); }}>
          <SettingCard id="aiAssistantEnabled" label="Answer /ai in this game" help="Off: /ai is refused in this game, whoever asks.">
            <Switch checked={draft.enabled} inputProps={{ "aria-label": "Answer /ai in this game" }}
              onCheckedChange={(e) => set({ enabled: e.checked })} />
          </SettingCard>
          <SettingCard id="aiAssistantAccess" label="Who may ask" help="GMs may always ask.">
            <NativeSelect.Root>
              <NativeSelect.Field aria-label="Who may ask" value={String(draft.access)} onChange={(e) => set({ access: Number(e.target.value) })}>
                <option value={String(GMS)}>Only GMs may ask</option>
                <option value={String(EVERYONE)}>Every player may ask</option>
              </NativeSelect.Field>
              <NativeSelect.Indicator />
            </NativeSelect.Root>
          </SettingCard>
          {draft.access === EVERYONE && (
            <SettingCard id="aiAssistantLimit" label="Questions per player a day"
              error={validLimit ? undefined : "A whole number from 0 to 1000."}
              help="0: no limit. GMs have none. The count starts over when the server restarts.">
              <Field.HelperText fontSize="xs" color="gray.400">Min: 0  ·  Max: 1000</Field.HelperText>
              <Input type="number" min={0} max={1000} aria-label="Questions per player a day"
                value={draft.dailyLimitPerPlayer} onChange={(e) => set({ dailyLimitPerPlayer: e.target.value })} />
            </SettingCard>
          )}
          <SettingCard id="aiAssistantActAs" label="Speaks and acts as"
            help="As an AI player (add one in Players), it can do only what you let that player do, whoever asks.">
            <NativeSelect.Root>
              <NativeSelect.Field aria-label="Speaks as" value={draft.actAsPlayerId} onChange={(e) => set({ actAsPlayerId: e.target.value })}>
                <option value="">Speaks and acts as whoever asks</option>
                {(agents ?? []).map((a) => <option key={a.id} value={a.id}>{`Speaks and acts as ${a.name} (AI player)`}</option>)}
                {/* the chosen AI player is gone: /ai refuses until a GM picks again */}
                {draft.actAsPlayerId && agents && !agents.some((a) => a.id === draft.actAsPlayerId) && (
                  <option value={draft.actAsPlayerId} disabled>A removed AI player: choose another</option>
                )}
              </NativeSelect.Field>
              <NativeSelect.Indicator />
            </NativeSelect.Root>
            <Field.HelperText fontSize="xs" color="gray.400">
              Each question, and what it reads to answer, goes to the server's AI provider.
            </Field.HelperText>
          </SettingCard>
          <SettingsActions>
            <Button size="sm" variant="outline" type="submit" loading={busy} disabled={!validLimit}>Save</Button>
          </SettingsActions>
        </form>
      ) : (
        <SettingCard id="aiAssistantWho" label="Who may ask">
          <Text fontSize="sm">
            {settings.enabled
              ? accessOf(settings.access) === EVERYONE
                ? `Every player may ask${settings.dailyLimitPerPlayer ? `, ${settings.dailyLimitPerPlayer} questions a day` : ""}.`
                : "Only the GMs may ask."
              : "The GM hasn't turned it on in this game."}
          </Text>
          {settings.canEdit && (
            <Field.HelperText fontSize="xs" color="gray.400">You change this in Game settings → AI.</Field.HelperText>
          )}
        </SettingCard>
      )}
    </SettingsGroup>
  );
};

export default AiAssistantSettings;
