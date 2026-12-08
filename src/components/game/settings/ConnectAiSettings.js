import * as React from "react";
import { Badge, Box, Button, Code, Field, Flex, Input, NativeSelect, Stack, Tabs, Text } from "@chakra-ui/react";
import { FaCopy } from "@react-icons/all-files/fa/FaCopy";
import { FaDownload } from "@react-icons/all-files/fa/FaDownload";
import { ActiveWebHelper as WebHelper } from "../../../helpers/transport";
import { isAvailable, useGameHostInfo } from "../../../host/hostInfo";
import { toaster } from "../../ui/toaster";
import { AI_APPS, mcpUrlOf } from "./aiConnectionSnippets";
import { downloadClaudeDesktopExtension } from "./claudeDesktop/claudeDesktopExtension";
import { SettingCard, SettingsActions, SettingsGroup, SettingsNotice } from "./SettingsLayout";
import { hiddenForYou, useMcpAccess } from "./useMcpAccess";

const DOC_URL = "/user-guide/using-ai#connect-your-own-ai-app";
const TITLE = "Connect your own AI app";

const LIFETIMES = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: null, label: "Until I revoke it" },
];

const errorOf = (response, fallback) => response?.body?.error ?? fallback;
const when = (iso) => (iso ? new Date(iso).toLocaleString() : null);

// Says "Copied." only once it is: a token is shown once, so a copy that failed must say so.
const copy = async (text) => {
  try {
    if (!navigator.clipboard?.writeText) throw new Error("no clipboard");
    await navigator.clipboard.writeText(text);
    toaster.create({ type: "success", description: "Copied." });
  } catch {
    toaster.create({ type: "error", description: "Couldn't copy it here: select the text and copy it by hand." });
  }
};

const CopyBlock = ({ text, label }) => (
  <Box position="relative">
    <Code display="block" whiteSpace="pre-wrap" wordBreak="break-all" p={2} pr={10} fontSize="xs" width="100%">{text}</Code>
    <Button size="2xs" variant="ghost" position="absolute" top={1} right={1} aria-label={label ?? "Copy"} title="Copy" onClick={() => copy(text)}>
      <FaCopy />
    </Button>
  </Box>
);

/** One click for Claude Desktop: an extension to add in its Settings → Desktop app → Extensions, which asks for the token. */
const ClaudeDesktopSetup = ({ app, created, url }) => (
  <Stack gap={2}>
    <Button size="xs" alignSelf="flex-start" colorPalette="blue" onClick={() => downloadClaudeDesktopExtension(url, created.info)}>
      <FaDownload /> Download for Claude Desktop
    </Button>
    <Box as="ol" fontSize="xs" pl={5} style={{ listStyle: "decimal" }}>
      <li>In Claude Desktop, open Settings → Desktop app → Extensions, drag the downloaded file onto that page and choose Install.</li>
      <li>When Claude asks for the connection token, paste the token above.</li>
      <li>Start a new chat: the game's tools are there. Nothing else to install.</li>
    </Box>
    <details>
      <summary style={{ cursor: "pointer", fontSize: "var(--chakra-font-sizes-xs)" }}>Or set it up by hand</summary>
      <Text fontSize="xs" my={1}>{app.where}</Text>
      <CopyBlock text={app.snippet(url, created.token)} label={`Copy ${app.name} setup`} />
    </details>
  </Stack>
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
          {app.id === "claude-desktop" ? (
            <ClaudeDesktopSetup app={app} created={created} url={url} />
          ) : (
            <>
              <Text fontSize="xs" mb={1}>{app.where}</Text>
              <CopyBlock text={app.snippet(url, created.token)} label={`Copy ${app.name} setup`} />
            </>
          )}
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
export const ConnectAiSettings = () => {
  const hostInfo = useGameHostInfo();
  const available = isAvailable(hostInfo, "api/Agent/tokens");
  const access = useMcpAccess();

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

  // GMs only on this server, and you aren't one: nothing about it shows.
  if (hiddenForYou(access)) return null;

  // A game hosted in a browser can't take connections, nor any game here when the server's owner
  // turned it off: the form shows greyed out, with why.
  const off = !available || Boolean(access && !access.allowed);
  const notice = !available
    ? "Connecting your own AI app needs a GM server: this game is hosted in a browser, which can't take connections from other apps."
    : access?.reason;

  return (
    <>
      <SettingsGroup title={TITLE}>
        {off && (
          <SettingsNotice title={available ? "Turned off on this server" : "Not available in this game"}>{notice}</SettingsNotice>
        )}
        {created ? (
          <SettingCard id="aiNewConnection" label="New connection" docUrl={DOC_URL}>
            <NewConnection created={created} url={url} onDone={() => setCreated(null)} />
          </SettingCard>
        ) : (
          <form onSubmit={create} className="nm_connectAi">
            <SettingCard id="aiConnectActAs" label="Act as" docUrl={DOC_URL} disabled={off}
              help="Your AI app plays as you, or as an AI player you may drive. It can do only what that player may, and what it posts in chat is marked AI.">
              <NativeSelect.Root disabled={off}>
                <NativeSelect.Field aria-label="Act as" value={actAs} onChange={(e) => setActAs(e.target.value)}>
                  {players.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.isAgent ? `As ${p.name} (AI player)` : `As ${p.name} (you)`}
                    </option>
                  ))}
                </NativeSelect.Field>
                <NativeSelect.Indicator />
              </NativeSelect.Root>
              <Field.HelperText fontSize="xs" color="gray.400">
                Works with Claude, Copilot in VS Code and Cursor. What it posts is marked <Badge colorPalette="purple" size="xs">AI</Badge>.
              </Field.HelperText>
            </SettingCard>
            <SettingCard id="aiConnectName" label="Connection name" disabled={off} help="To tell your connections apart, e.g. the app and the computer.">
              <Input placeholder="e.g. Claude on my laptop" aria-label="Connection name" maxLength={100} disabled={off}
                value={name} onChange={(e) => setName(e.target.value)} />
            </SettingCard>
            <SettingCard id="aiConnectLifetime" label="Works for" disabled={off} help="After that the app stops working in this game. You can disconnect it sooner.">
              <NativeSelect.Root disabled={off}>
                <NativeSelect.Field aria-label="Works for" value={days} onChange={(e) => setDays(e.target.value)}>
                  {LIFETIMES.map((l) => <option key={l.label} value={l.days ?? ""}>{l.label}</option>)}
                </NativeSelect.Field>
                <NativeSelect.Indicator />
              </NativeSelect.Root>
            </SettingCard>
            <SettingsActions>
              <Button size="sm" variant="outline" type="submit" loading={busy} disabled={off || players.length === 0}>
                Make connection
              </Button>
            </SettingsActions>
          </form>
        )}

        {!off && (
          <SettingCard id="aiConnectAddress" label="Address" help="Where your AI app connects to: it's in the setup you copy after making a connection.">
            <CopyBlock text={url} label="Copy address" />
            {!connection?.public && (
              <Field.HelperText fontSize="xs" color="gray.400" className="nm_aiAddressNote">
                This is where the GM server listens, which works on the GM's own computer. To connect from elsewhere,
                the GM server must be reachable from your computer: the GM sets its public address (Mcp:PublicUrl).
              </Field.HelperText>
            )}
          </SettingCard>
        )}
      </SettingsGroup>

      {!off && (
        <SettingsGroup title="Your connections in this game">
          {tokens.length === 0 ? (
            <SettingCard id="aiTokensNone" label="None yet.">
              <Field.HelperText fontSize="xs" color="gray.400">Make one above.</Field.HelperText>
            </SettingCard>
          ) : (
            tokens.map((t) => (
              <SettingCard key={t.id} id={`aiToken-${t.id}`} label={t.name}>
                <Flex align="center" gap={2} className="nm_aiToken">
                  <Text fontSize="xs" color="gray.400" flex={1} minW={0}>
                    {`As ${t.actAsPlayerName ?? "a player who is gone"}`}
                    {` · last used ${when(t.lastUsedAt) ?? "never"}`}
                    {t.expiresAt ? ` · until ${when(t.expiresAt)}` : ""}
                  </Text>
                  <Button size="xs" variant="outline" colorPalette="red" onClick={() => revoke(t)}>Disconnect</Button>
                </Flex>
              </SettingCard>
            ))
          )}
        </SettingsGroup>
      )}
    </>
  );
};

export default ConnectAiSettings;
