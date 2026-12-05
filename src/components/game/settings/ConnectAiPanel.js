import * as React from "react";
import * as Dockable from "@hlorenzi/react-dockable";
import { Badge, Box, Button, Code, Flex, Heading, Input, NativeSelect, Separator, Stack, Tabs, Text } from "@chakra-ui/react";
import { FaCopy } from "@react-icons/all-files/fa/FaCopy";
import { BasePanel } from "../../uiComponents/base/BasePanel";
import { ActiveWebHelper as WebHelper } from "../../../helpers/transport";
import { isAvailable, useGameHostInfo } from "../../../host/hostInfo";
import { toaster } from "../../ui/toaster";
import { AI_APPS, mcpUrlOf } from "./aiConnectionSnippets";

const LIFETIMES = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: null, label: "Until I revoke it" },
];

const errorOf = (response, fallback) => response?.body?.error ?? fallback;
const when = (iso) => (iso ? new Date(iso).toLocaleString() : null);

const copy = (text) => {
  navigator.clipboard?.writeText?.(text);
  toaster.create({ type: "success", description: "Copied." });
};

const CopyBlock = ({ text, label }) => (
  <Box position="relative">
    <Code display="block" whiteSpace="pre-wrap" wordBreak="break-all" p={2} pr={10} fontSize="xs" width="100%">{text}</Code>
    <Button size="2xs" variant="ghost" position="absolute" top={1} right={1} aria-label={label ?? "Copy"} title="Copy" onClick={() => copy(text)}>
      <FaCopy />
    </Button>
  </Box>
);

/** The token just made, once, with each AI app's setup. */
const NewConnection = ({ created, url, onDone }) => (
  <Stack gap={2} className="nm_aiNewToken">
    <Text fontSize="sm" fontWeight="semibold">
      Connection "{created.info.name}" made. Copy it now: the token can't be shown again.
    </Text>
    <CopyBlock text={created.token} label="Copy token" />
    <Tabs.Root defaultValue={AI_APPS[0].id} size="sm" variant="enclosed">
      <Tabs.List>
        {AI_APPS.map((app) => <Tabs.Trigger key={app.id} value={app.id}>{app.name}</Tabs.Trigger>)}
      </Tabs.List>
      {AI_APPS.map((app) => (
        <Tabs.Content key={app.id} value={app.id}>
          <Text fontSize="xs" mb={1}>{app.where}</Text>
          <CopyBlock text={app.snippet(url, created.token)} label={`Copy ${app.name} setup`} />
        </Tabs.Content>
      ))}
    </Tabs.Root>
    <Text fontSize="xs" color="gray.400">
      Then ask it, for example, "What's happening in my game?" or "Roll initiative for me".
    </Text>
    <Button size="xs" alignSelf="flex-start" onClick={onDone}>Done</Button>
  </Stack>
);

/**
 * Connect your own AI app (Claude, Copilot in VS Code, Cursor) to this game: it acts as you,
 * or as an AI player you may drive, through the GM server's MCP endpoint, and can do exactly
 * what that player may. Only on a GM server: a game hosted in a browser can't take connections.
 */
export const ConnectAiPanel = () => {
  const ctx = Dockable.useContentContext();
  ctx.setTitle("Connect an AI");

  const hostInfo = useGameHostInfo();
  const available = isAvailable(hostInfo, "api/Agent/tokens");

  const [players, setPlayers] = React.useState([]);
  const [tokens, setTokens] = React.useState([]);
  const [connection, setConnection] = React.useState(null);
  const [actAs, setActAs] = React.useState("");
  const [name, setName] = React.useState("");
  const [days, setDays] = React.useState("30");
  const [busy, setBusy] = React.useState(false);
  const [created, setCreated] = React.useState(null);

  const loadTokens = React.useCallback(async () => {
    setTokens((await WebHelper.getAsync("agent/tokens")) ?? []);
  }, []);

  React.useEffect(() => {
    if (!available) return;
    (async () => {
      const [drivable, conn] = await Promise.all([
        WebHelper.getAsync("agent/players"),
        WebHelper.getAsync("agent/connection"),
      ]);
      // The user's own player first, then the AI players they may drive.
      const list = [...(drivable ?? [])].sort((a, b) => Number(Boolean(a.isAgent)) - Number(Boolean(b.isAgent)));
      setPlayers(list);
      setActAs((current) => current || (list[0]?.id ?? ""));
      setConnection(conn ?? null);
      await loadTokens();
    })().catch(console.error);
  }, [available, loadTokens]);

  const url = mcpUrlOf(connection);

  const create = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const response = await WebHelper.postAsync("agent/tokens", {
        gameId: WebHelper.GameId,
        actAsPlayerId: actAs || null,
        name: name.trim() || null,
        expiresInDays: days ? Number(days) : null,
      });
      if (response?.status === 200 && response.body?.token) {
        setCreated(response.body);
        setName("");
        await loadTokens();
      } else {
        toaster.create({ type: "error", description: `Couldn't make the connection: ${errorOf(response, "the server refused it")}` });
      }
    } catch {
      toaster.create({ type: "error", description: "Couldn't make the connection: the GM server didn't answer." });
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (token) => {
    if (!window.confirm(`Disconnect "${token.name}"? The AI app using it stops working in this game.`)) return;
    const response = await WebHelper.postAsync("agent/tokens/revoke", { id: token.id }).catch(() => null);
    if (response?.status !== 200)
      toaster.create({ type: "error", description: `Couldn't disconnect it: ${errorOf(response, "the server didn't answer")}` });
    await loadTokens();
  };

  if (!available) {
    return (
      <BasePanel>
        <Text p={3} fontSize="sm">
          Connecting your own AI app needs a GM server: this game is hosted in a browser, which can't take connections from other apps.
        </Text>
      </BasePanel>
    );
  }

  return (
    <BasePanel>
      <Stack gap={3} p={3} overflowY="auto" height="100%" className="nm_connectAi">
        <Text fontSize="sm">
          Let your own AI app (Claude, Copilot in VS Code, Cursor) play in this game as you, or as an AI player the GM
          added. It can do only what that player may, and what it posts in chat is marked <Badge colorPalette="purple" size="xs">AI</Badge>.
        </Text>

        {created ? (
          <NewConnection created={created} url={url} onDone={() => setCreated(null)} />
        ) : (
          <Flex as="form" direction="column" gap={2} onSubmit={create}>
            <Heading size="xs">New connection</Heading>
            <NativeSelect.Root size="xs">
              <NativeSelect.Field aria-label="Act as" value={actAs} onChange={(e) => setActAs(e.target.value)}>
                {players.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.isAgent ? `As ${p.name} (AI player)` : `As ${p.name} (you)`}
                  </option>
                ))}
              </NativeSelect.Field>
              <NativeSelect.Indicator />
            </NativeSelect.Root>
            <Input size="xs" placeholder="Name, e.g. Claude on my laptop" aria-label="Connection name" maxLength={100}
              value={name} onChange={(e) => setName(e.target.value)} />
            <NativeSelect.Root size="xs">
              <NativeSelect.Field aria-label="Works for" value={days} onChange={(e) => setDays(e.target.value)}>
                {LIFETIMES.map((l) => <option key={l.label} value={l.days ?? ""}>{`Works for ${l.label.toLowerCase()}`}</option>)}
              </NativeSelect.Field>
              <NativeSelect.Indicator />
            </NativeSelect.Root>
            <Button size="xs" type="submit" alignSelf="flex-start" loading={busy} disabled={players.length === 0}>
              Make connection
            </Button>
          </Flex>
        )}

        <Box>
          <Text fontSize="xs" mb={1}>Address your AI app connects to:</Text>
          <CopyBlock text={url} label="Copy address" />
          {!connection?.public && (
            <Text fontSize="xs" color="gray.400" mt={1} className="nm_aiAddressNote">
              This is where the GM server listens, which works on the GM's own computer. To connect from elsewhere,
              the GM server must be reachable from your computer: the GM sets its public address (Mcp:PublicUrl).
            </Text>
          )}
        </Box>

        <Separator />
        <Heading size="xs">Your connections in this game</Heading>
        {tokens.length === 0 ? (
          <Text fontSize="xs" color="gray.400">None yet.</Text>
        ) : (
          <Stack gap={1}>
            {tokens.map((t) => (
              <Flex key={t.id} align="center" gap={2} className="nm_aiToken">
                <Box flex={1} minW={0}>
                  <Text fontSize="xs" fontWeight="medium" truncate>{t.name}</Text>
                  <Text fontSize="2xs" color="gray.400">
                    {`As ${t.actAsPlayerName ?? "a player who is gone"}`}
                    {` · last used ${when(t.lastUsedAt) ?? "never"}`}
                    {t.expiresAt ? ` · until ${when(t.expiresAt)}` : ""}
                  </Text>
                </Box>
                <Button size="2xs" variant="outline" colorPalette="red" onClick={() => revoke(t)}>Disconnect</Button>
              </Flex>
            ))}
          </Stack>
        )}
      </Stack>
    </BasePanel>
  );
};

export default ConnectAiPanel;
