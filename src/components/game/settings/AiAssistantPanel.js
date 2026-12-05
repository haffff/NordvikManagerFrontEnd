import * as React from "react";
import * as Dockable from "@hlorenzi/react-dockable";
import { Badge, Button, Code, Flex, Heading, Input, NativeSelect, Stack, Text } from "@chakra-ui/react";
import { Switch } from "../../ui/switch";
import { BasePanel } from "../../uiComponents/base/BasePanel";
import { ActiveWebHelper as WebHelper } from "../../../helpers/transport";
import ClientMediator from "../../../ClientMediator";
import { isAvailable, useGameHostInfo } from "../../../host/hostInfo";
import { toaster } from "../../ui/toaster";

// AssistantAccess on the server; it may come as a number or a name.
const GMS = 0;
const EVERYONE = 1;
const accessOf = (value) => (value === EVERYONE || value === "Everyone" ? EVERYONE : GMS);

/**
 * The game's AI assistant (/ai in chat): whether it answers, who may ask, how often, and which AI
 * player it speaks as. The AI provider is the server owner's (Application Settings → Server);
 * every player sees whether /ai works here, GMs change it.
 */
export const AiAssistantPanel = () => {
  const ctx = Dockable.useContentContext();
  ctx.setTitle("AI assistant");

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
    return (
      <BasePanel>
        <Text p={3} fontSize="sm">The AI assistant needs a GM server: a game hosted in a browser can't use one.</Text>
      </BasePanel>
    );
  if (settings === undefined) return <BasePanel><Text p={3} fontSize="sm">Loading…</Text></BasePanel>;
  if (settings === null || !draft)
    return <BasePanel><Text p={3} fontSize="sm" color="red.300">Couldn't load the AI assistant's settings.</Text></BasePanel>;

  const canEdit = Boolean(settings.canEdit);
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
    <BasePanel>
      <Stack gap={3} p={3} overflowY="auto" height="100%" className="nm_aiAssistant">
        <Text fontSize="sm">
          Ask the AI in chat: <Code>/ai who's next in turn order?</Code> answers you and the GMs, <Code>/ai!</Code> answers
          everyone. It looks at the game and can act in it, with the rights of the player it speaks as; what it posts
          is marked <Badge colorPalette="purple" size="xs">AI</Badge>.
        </Text>

        <Flex align="center" gap={2}>
          <Badge colorPalette={works ? "green" : "gray"} className="nm_aiAssistantState">
            {works ? "On" : "Off"}
          </Badge>
          <Text fontSize="xs" color="gray.400">
            {!settings.serverConfigured
              ? "The GM server has no AI provider: its owner sets one in Application Settings → Server → AI assistant."
              : `Answers with ${settings.model}.`}
          </Text>
        </Flex>

        {canEdit ? (
          <Stack gap={2} as="form" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <Heading size="xs">Settings (GMs)</Heading>
            <Switch size="sm" checked={draft.enabled} inputProps={{ "aria-label": "Answer /ai in this game" }}
              onCheckedChange={(e) => set({ enabled: e.checked })}>
              Answer /ai in this game
            </Switch>
            <NativeSelect.Root size="xs">
              <NativeSelect.Field aria-label="Who may ask" value={String(draft.access)} onChange={(e) => set({ access: Number(e.target.value) })}>
                <option value={String(GMS)}>Only GMs may ask</option>
                <option value={String(EVERYONE)}>Every player may ask</option>
              </NativeSelect.Field>
              <NativeSelect.Indicator />
            </NativeSelect.Root>
            {draft.access === EVERYONE && (
              <Flex align="center" gap={2}>
                <Input size="xs" width="20" type="number" min={0} max={1000} aria-label="Questions per player a day"
                  value={draft.dailyLimitPerPlayer} onChange={(e) => set({ dailyLimitPerPlayer: e.target.value })} />
                <Text fontSize="xs">questions per player a day (0: no limit; GMs have none)</Text>
              </Flex>
            )}
            <NativeSelect.Root size="xs">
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
            <Text fontSize="2xs" color="gray.400">
              As an AI player (add one in Players), it can do only what you let that player do, whoever asks.
              Each question, and what it reads to answer, goes to the server's AI provider.
            </Text>
            <Button size="xs" type="submit" alignSelf="flex-start" loading={busy} disabled={!validLimit}>Save</Button>
          </Stack>
        ) : (
          <Text fontSize="xs" color="gray.400">
            {settings.enabled
              ? accessOf(settings.access) === EVERYONE
                ? `Every player may ask${settings.dailyLimitPerPlayer ? `, ${settings.dailyLimitPerPlayer} questions a day` : ""}.`
                : "Only the GMs may ask."
              : "The GM hasn't turned it on in this game."}
          </Text>
        )}
      </Stack>
    </BasePanel>
  );
};

export default AiAssistantPanel;
