import * as React from "react";
import { Badge, Box, Button, Flex, HStack, Table, Text } from "@chakra-ui/react";
import { FaCircle } from "@react-icons/all-files/fa/FaCircle";
import { FaDownload } from "@react-icons/all-files/fa/FaDownload";
import { FaStop } from "@react-icons/all-files/fa/FaStop";
import { ActiveWebHelper as WebHelper } from "../../../../helpers/transport";

// The debug console's Traffic tab: what goes over the game's data channels while the GM
// records it (backend api/Traffic, TrafficMeter): messages and bytes per kind (a command by
// name, a REST route, heartbeats) and per player, and the busiest 1 and 5 seconds. Only names
// and sizes are counted. Recording stays on the server, in memory, until stopped; Export JSON
// keeps a copy. Works without debug mode.

export const POLL_MS = 2000;

export const formatBytes = (bytes) => {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
};

// Bytes per second as bits, as bandwidth limits (a TURN server's max-bps) are given.
export const formatRate = (bytesPerSecond) => {
  const bits = (Number(bytesPerSecond) || 0) * 8;
  if (bits < 1000) return `${Math.round(bits)} bit/s`;
  if (bits < 1_000_000) return `${(bits / 1000).toFixed(1)} kbit/s`;
  return `${(bits / 1_000_000).toFixed(2)} Mbit/s`;
};

export const formatSeconds = (s) => {
  const total = Math.round(Number(s) || 0);
  const m = Math.floor(total / 60);
  return m ? `${m}m ${total % 60}s` : `${total}s`;
};

const DirectionCard = ({ label, totals, seconds }) => (
  <Box flex={1} minW="180px" px={3} py={2} borderWidth="1px" borderColor="gray.700" borderRadius="md" data-testid={`traffic-${label}`}>
    <Text fontSize="xs" color="gray.400" textTransform="uppercase" letterSpacing="wider">{label}</Text>
    <Text fontSize="lg" color="white">{formatBytes(totals?.bytes)}</Text>
    <Text fontSize="xs" color="gray.400">
      {totals?.messages ?? 0} messages{seconds > 0 ? ` · ${formatRate((totals?.bytes ?? 0) / seconds)} on average` : ""}
    </Text>
    <Text fontSize="xs" color="gray.400">
      Busiest second: {formatRate(totals?.peakBytes1s)} · busiest 5 s: {formatRate((totals?.peakBytes5s ?? 0) / 5)}
    </Text>
  </Box>
);

const KindsTable = ({ kinds }) => (
  <Table.Root size="sm" variant="line" data-testid="traffic-kinds">
    <Table.Header>
      <Table.Row>
        <Table.ColumnHeader>Kind</Table.ColumnHeader>
        <Table.ColumnHeader>Way</Table.ColumnHeader>
        <Table.ColumnHeader textAlign="end">Messages</Table.ColumnHeader>
        <Table.ColumnHeader textAlign="end">Bytes</Table.ColumnHeader>
        <Table.ColumnHeader textAlign="end">Average</Table.ColumnHeader>
        <Table.ColumnHeader textAlign="end">Largest</Table.ColumnHeader>
      </Table.Row>
    </Table.Header>
    <Table.Body>
      {kinds.map((k) => (
        <Table.Row key={`${k.direction} ${k.kind}`}>
          <Table.Cell fontFamily="mono" fontSize="xs" maxW="320px" truncate title={k.kind}>{k.kind}</Table.Cell>
          <Table.Cell fontSize="xs" color="gray.400">{k.direction === "in" ? "to the GM" : "to players"}</Table.Cell>
          <Table.Cell textAlign="end">{k.messages}</Table.Cell>
          <Table.Cell textAlign="end">{formatBytes(k.bytes)}</Table.Cell>
          <Table.Cell textAlign="end">{formatBytes(k.messages ? k.bytes / k.messages : 0)}</Table.Cell>
          <Table.Cell textAlign="end" title={k.chunks > k.messages ? `${k.chunks} data channel messages` : undefined}>{formatBytes(k.largest)}</Table.Cell>
        </Table.Row>
      ))}
    </Table.Body>
  </Table.Root>
);

const PlayersTable = ({ players }) => (
  <Table.Root size="sm" variant="line" data-testid="traffic-players">
    <Table.Header>
      <Table.Row>
        <Table.ColumnHeader>Player</Table.ColumnHeader>
        <Table.ColumnHeader textAlign="end">From them</Table.ColumnHeader>
        <Table.ColumnHeader textAlign="end">To them</Table.ColumnHeader>
      </Table.Row>
    </Table.Header>
    <Table.Body>
      {players.map((p) => (
        <Table.Row key={p.playerId}>
          <Table.Cell>{p.name ?? p.playerId}</Table.Cell>
          <Table.Cell textAlign="end">{formatBytes(p.in?.bytes)} <Text as="span" color="gray.500" fontSize="xs">({p.in?.messages ?? 0})</Text></Table.Cell>
          <Table.Cell textAlign="end">{formatBytes(p.out?.bytes)} <Text as="span" color="gray.500" fontSize="xs">({p.out?.messages ?? 0})</Text></Table.Cell>
        </Table.Row>
      ))}
    </Table.Body>
  </Table.Root>
);

export const exportTraffic = (snapshot) => {
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), ...snapshot }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `traffic-${new Date().toISOString().slice(0, 19).replaceAll(":", "-")}.json`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(a.href);
};

export const TrafficView = () => {
  const [snapshot, setSnapshot] = React.useState(null);
  const [failed, setFailed] = React.useState(false);
  const mounted = React.useRef(true);

  const take = React.useCallback((data) => {
    if (!mounted.current) return;
    if (data && Array.isArray(data.kinds)) { setSnapshot(data); setFailed(false); } else setFailed(true);
  }, []);

  const load = React.useCallback(async () => take(await WebHelper.getAsync("traffic")), [take]);
  // postAsync answers { status, body } over the data channel (not the body, as getAsync does),
  // so read the state again after a button rather than taking the answer as the snapshot.
  const send = async (what) => {
    try { await WebHelper.postAsync(`traffic/${what}`, null); } catch { /* the reload shows what happened */ }
    await load();
  };

  React.useEffect(() => {
    mounted.current = true;
    load();
    return () => { mounted.current = false; };
  }, [load]);

  // Refresh while it records; a stopped recording doesn't change.
  const recording = !!snapshot?.recording;
  React.useEffect(() => {
    if (!recording) return undefined;
    const id = setInterval(load, POLL_MS);
    return () => clearInterval(id);
  }, [recording, load]);

  const kinds = snapshot?.kinds ?? [];
  const players = snapshot?.players ?? [];
  const seconds = snapshot?.seconds ?? 0;

  return (
    <Flex direction="column" flex={1} overflow="hidden" data-testid="traffic-view">
      <HStack px={3} py={2} gap={2} flexShrink={0} borderBottomWidth="1px" borderColor="gray.700" flexWrap="wrap">
        {recording ? (
          <Button size="xs" variant="outline" colorPalette="red" onClick={() => send("stop")}><FaStop /> Stop recording</Button>
        ) : (
          <Button size="xs" variant="outline" colorPalette="green" onClick={() => send("start")}><FaCircle /> {seconds > 0 ? "Go on recording" : "Start recording"}</Button>
        )}
        <Button size="xs" variant="ghost" onClick={() => send("reset")} disabled={!kinds.length}>Clear</Button>
        <Button size="xs" variant="ghost" onClick={() => exportTraffic(snapshot)} disabled={!snapshot || !kinds.length}><FaDownload /> Export JSON</Button>
        {recording && <Badge colorPalette="red" variant="subtle">Recording · {formatSeconds(seconds)}</Badge>}
        {!recording && seconds > 0 && <Text fontSize="xs" color="gray.400">Recorded {formatSeconds(seconds)}</Text>}
      </HStack>
      <Box flex={1} overflowY="auto" px={3} py={3}>
        <Text fontSize="xs" color="gray.400" mb={3}>
          What goes over the game's connections while recording: each message's kind and size, never what it says.
          Sizes are the messages themselves, without the connection's own overhead. Recording stays on until stopped, and is lost when the server restarts.
        </Text>
        {failed && <Text fontSize="xs" color="orange.300" mb={2}>Couldn't load the traffic. The server may be older than this panel.</Text>}
        {snapshot && (
          <>
            <Flex gap={3} mb={4} flexWrap="wrap">
              <DirectionCard label="To players" totals={snapshot.out} seconds={seconds} />
              <DirectionCard label="To the GM" totals={snapshot.in} seconds={seconds} />
            </Flex>
            {kinds.length === 0 ? (
              <Text fontSize="sm" color="gray.500" fontStyle="italic" textAlign="center" py={6}>
                {recording ? "Nothing has gone over the connections yet." : "Start recording, then play as usual."}
              </Text>
            ) : (
              <>
                <Text fontSize="sm" color="white" fontWeight="semibold" mb={1}>By kind</Text>
                <KindsTable kinds={kinds} />
                {players.length > 0 && (
                  <>
                    <Text fontSize="sm" color="white" fontWeight="semibold" mt={4} mb={1}>By player</Text>
                    <PlayersTable players={players} />
                  </>
                )}
              </>
            )}
          </>
        )}
      </Box>
    </Flex>
  );
};

export default TrafficView;
