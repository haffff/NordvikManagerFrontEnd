import * as React from "react";
import { Button, Code, Field, Input, NativeSelect, Text } from "@chakra-ui/react";
import { Switch } from "../../ui/switch";
import { ActiveWebHelper as WebHelper } from "../../../helpers/transport";
import ClientMediator from "../../../ClientMediator";
import { isAvailable, useGameHostInfo } from "../../../host/hostInfo";
import { toaster } from "../../ui/toaster";
import { SettingCard, SettingsActions, SettingsGroup, SettingsNotice } from "./SettingsLayout";

// AssistantAccess on the server; it may come as a number or a name.
const GMS = 0;
const EVERYONE = 1;
const accessOf = (value) => (value === EVERYONE || value === "Everyone" ? EVERYONE : GMS);

const DOC_URL = "/user-guide/using-ai#the-ai-assistant-ai";
const TITLE = "AI assistant (/ai in chat)";

// What a game hosted in a browser shows: the settings as they'd be, greyed out.
const NO_SERVER = { enabled: false, access: GMS, dailyLimitPerPlayer: 20, actAsPlayerId: null, canEdit: true, serverConfigured: false };

const draftOf = (value) => ({
  enabled: Boolean(value.enabled),
  access: accessOf(value.access),
  dailyLimitPerPlayer: String(value.dailyLimitPerPlayer ?? 20),
  actAsPlayerId: value.actAsPlayerId ?? "",
});

const Helper = ({ children, color }) => (
  <Field.HelperText fontSize="xs" color={color ?? "gray.400"}>{children}</Field.HelperText>
);

/**
 * The game's AI assistant (/ai in chat): whether it answers, who may ask, how often, and which AI
 * player it speaks as. The AI provider is the server owner's (Application Settings → Server);
 * every player sees whether /ai works here, GMs change it (in Game settings; readOnly elsewhere).
 * What the server can't do here (no GM server, no AI provider) is greyed out, with why above it.
 */
export const AiAssistantSettings = ({ readOnly = false }) => {
  // A game hosted in a browser has no AI provider to set (its "no-ai" limitation); the server-only
  // agent routes tell the two hosts apart.
  const onGmServer = isAvailable(useGameHostInfo(), "api/Agent/tokens");
  const [settings, setSettings] = React.useState(onGmServer ? undefined : NO_SERVER);
  const [agents, setAgents] = React.useState(null); // null until loaded
  const [draft, setDraft] = React.useState(onGmServer ? null : draftOf(NO_SERVER));
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    const value = (await WebHelper.getAsync("assistant/settings")) ?? null;
    setSettings(value);
    if (value) setDraft(draftOf(value));
  }, []);

  React.useEffect(() => {
    if (!onGmServer) return;
    load().catch(() => setSettings(null));
    ClientMediator.sendCommandWaitForRegisterAsync("Game", "GetPlayers", { uniqueKey: "aiassistant_players" }, true)
      .then((players) => setAgents((players ?? []).filter((p) => p.isAgent)))
      .catch(() => setAgents([]));
  }, [load, onGmServer]);

  if (settings === undefined)
    return (
      <SettingsGroup title={TITLE}>
        <Text fontSize="xs" color="gray.400" px={3}>Loading…</Text>
      </SettingsGroup>
    );
  if (settings === null || !draft)
    return (
      <SettingsGroup title={TITLE}>
        <SettingsNotice status="error">Couldn't load the AI assistant's settings.</SettingsNotice>
      </SettingsGroup>
    );

  // Why the server can't answer /ai here, if it can't: everything below is then greyed out.
  const unavailable = !onGmServer
    ? { title: "Not available in this game", text: "The AI assistant needs a GM server: a game hosted in a browser can't use one." }
    : !settings.serverConfigured
      ? {
          title: "No AI provider on this server",
          text: "The GM server has no AI provider, so /ai can't answer. Its owner sets one in Application Settings → Server → AI assistant.",
        }
      : null;
  const off = Boolean(unavailable);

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

  const model = !off && settings.model ? <Helper>Answers with {settings.model}.</Helper> : null;
  const help =
    "Ask the AI in chat: /ai answers you and the GMs, /ai! answers everyone. It reads the game and can act in it, with the rights of the player it speaks as. What it posts in chat is marked AI.";

  return (
    <SettingsGroup title={TITLE}>
      {unavailable && <SettingsNotice title={unavailable.title}>{unavailable.text}</SettingsNotice>}

      {canEdit ? (
        <form onSubmit={(e) => { e.preventDefault(); save(); }} className="nm_aiAssistant">
          <SettingCard id="aiAssistantEnabled" label="Answer /ai in this game" docUrl={DOC_URL} disabled={off}
            help={`${help} Off: /ai is refused in this game, whoever asks.`}>
            <Switch checked={draft.enabled} disabled={off} inputProps={{ "aria-label": "Answer /ai in this game" }}
              onCheckedChange={(e) => set({ enabled: e.checked })} />
            {model}
            {!off && (
              <Helper>Try <Code fontSize="xs">/ai who's next in turn order?</Code> in chat.</Helper>
            )}
          </SettingCard>
          <SettingCard id="aiAssistantAccess" label="Who may ask" help="GMs may always ask." disabled={off}>
            <NativeSelect.Root disabled={off}>
              <NativeSelect.Field aria-label="Who may ask" value={String(draft.access)} onChange={(e) => set({ access: Number(e.target.value) })}>
                <option value={String(GMS)}>Only GMs may ask</option>
                <option value={String(EVERYONE)}>Every player may ask</option>
              </NativeSelect.Field>
              <NativeSelect.Indicator />
            </NativeSelect.Root>
          </SettingCard>
          {draft.access === EVERYONE && (
            <SettingCard id="aiAssistantLimit" label="Questions per player a day" disabled={off}
              error={validLimit ? undefined : "A whole number from 0 to 1000."}
              help="0: no limit. GMs have none. The count starts over when the server restarts.">
              <Helper>Min: 0  ·  Max: 1000</Helper>
              <Input type="number" min={0} max={1000} aria-label="Questions per player a day" disabled={off}
                value={draft.dailyLimitPerPlayer} onChange={(e) => set({ dailyLimitPerPlayer: e.target.value })} />
            </SettingCard>
          )}
          <SettingCard id="aiAssistantActAs" label="Speaks and acts as" disabled={off}
            help="As an AI player (add one in Players), it can do only what you let that player do, whoever asks.">
            <NativeSelect.Root disabled={off}>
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
            <Helper>Each question, and what it reads to answer, goes to the server's AI provider.</Helper>
          </SettingCard>
          <SettingsActions>
            <Button size="sm" variant="outline" type="submit" loading={busy} disabled={off || !validLimit}>Save</Button>
          </SettingsActions>
        </form>
      ) : (
        <SettingCard id="aiAssistantWho" label="Who may ask" docUrl={DOC_URL} help={help} disabled={off}>
          <Text fontSize="sm" className="nm_aiAssistant">
            {off
              ? "/ai doesn't work in this game."
              : settings.enabled
                ? accessOf(settings.access) === EVERYONE
                  ? `Every player may ask${settings.dailyLimitPerPlayer ? `, ${settings.dailyLimitPerPlayer} questions a day` : ""}.`
                  : "Only the GMs may ask."
                : "The GM hasn't turned it on in this game."}
          </Text>
          {settings.enabled && model}
          {settings.canEdit && <Helper>You change this in Game settings → AI.</Helper>}
        </SettingCard>
      )}
    </SettingsGroup>
  );
};

export default AiAssistantSettings;
