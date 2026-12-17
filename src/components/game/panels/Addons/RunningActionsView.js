import * as React from "react";
import { Badge, Box, Button, Flex, HStack, Text } from "@chakra-ui/react";
import { FaStop } from "@react-icons/all-files/fa/FaStop";
import { ActiveWebHelper as WebHelper } from "../../../../helpers/transport";
import { T } from "./ActionEditor/editorTheme";

// The actions running in the game, for whoever edits it (the Actions panel's "Running" view;
// it works without debug mode). Each run is listed once, with the sub-actions it started
// (Execute Action, If, For Each) under it. Stop stops the whole run, sub-actions included,
// and tells the player who started it.

export const POLL_MS = 2000;

const STATE_PALETTE = { Running: "green", WaitingForInput: "yellow", Completed: "blue", Faulted: "red", Killed: "purple" };
const STATE_LABEL = { Running: "Running", WaitingForInput: "Waiting for an answer", Completed: "Finished", Faulted: "Failed", Killed: "Stopped" };
const isActive = (a) => a.state === "Running" || a.state === "WaitingForInput";

export const formatDuration = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
};

// Runs as a tree: a run whose caller is no longer listed counts as one of its own.
export const runTree = (runs) => {
  const ids = new Set(runs.map((r) => r.runId));
  const children = {};
  runs.forEach((r) => {
    if (r.parentRunId && ids.has(r.parentRunId)) (children[r.parentRunId] ??= []).push(r);
  });
  const oldestFirst = (a, b) => String(a.startedAt ?? "").localeCompare(String(b.startedAt ?? ""));
  const build = (r) => ({ run: r, children: (children[r.runId] ?? []).sort(oldestFirst).map(build) });
  // Newest runs on top; a run's sub-actions in the order they started.
  return runs.filter((r) => !r.parentRunId || !ids.has(r.parentRunId)).sort((a, b) => oldestFirst(b, a)).map(build);
};

const RunRow = ({ node, depth, now, confirming, onAskStop, onCancelStop, onStop }) => {
  const { run } = node;
  const started = Date.parse(run.startedAt);
  const ended = run.finishedAt ? Date.parse(run.finishedAt) : now;
  const isRoot = depth === 0;
  return (
    <>
      <HStack px={3} py={2} gap={3} pl={`${12 + depth * 20}px`} borderTopWidth={isRoot ? "1px" : 0} borderColor={T.border}
        opacity={isActive(run) ? 1 : 0.6} data-testid="running-action">
        <Badge size="sm" variant="subtle" colorPalette={STATE_PALETTE[run.state] ?? "gray"} flexShrink={0}>
          {STATE_LABEL[run.state] ?? run.state}
        </Badge>
        <Box flex={1} minW={0}>
          <Text fontSize="sm" color="white" truncate>{isRoot ? run.actionName : `↳ ${run.actionName}`}</Text>
          <Text fontSize="xs" color="gray.400" truncate>
            {isRoot && (run.startedBy ? `Started by ${run.startedBy}` : "Started by a trigger or the game")}
            {run.currentStep && `${isRoot ? " · " : ""}step: ${run.currentStep}`}
            {run.faultMessage && ` · ${run.faultMessage}`}
          </Text>
        </Box>
        <Text fontSize="xs" color="gray.400" flexShrink={0} title={new Date(started).toLocaleString()}>
          {Number.isFinite(started) ? formatDuration(ended - started) : ""}
        </Text>
        {isRoot && isActive(run) && (confirming ? (
          <HStack gap={1} flexShrink={0}>
            <Button size="2xs" colorPalette="red" onClick={() => onStop(run.runId)}>Stop it</Button>
            <Button size="2xs" variant="ghost" onClick={onCancelStop}>Cancel</Button>
          </HStack>
        ) : (
          <Button size="2xs" variant="outline" colorPalette="red" flexShrink={0} onClick={() => onAskStop(run.runId)}>
            <FaStop /> Stop
          </Button>
        ))}
      </HStack>
      {node.children.map((c) => (
        <RunRow key={c.run.runId} node={c} depth={depth + 1} now={now} />
      ))}
    </>
  );
};

export const RunningActionsView = () => {
  const [runs, setRuns] = React.useState(null); // null until the first answer
  const [failed, setFailed] = React.useState(false);
  const [confirming, setConfirming] = React.useState(null);
  const [now, setNow] = React.useState(Date.now());
  const mounted = React.useRef(true);

  const poll = React.useCallback(async () => {
    const data = await WebHelper.getAsync("addon/RunningActions");
    if (!mounted.current) return;
    setNow(Date.now());
    if (Array.isArray(data)) { setRuns(data); setFailed(false); } else setFailed(true);
  }, []);

  React.useEffect(() => {
    mounted.current = true;
    poll();
    const id = setInterval(poll, POLL_MS);
    return () => { mounted.current = false; clearInterval(id); };
  }, [poll]);

  const stop = async (runId) => {
    setConfirming(null);
    await WebHelper.postAsync(`addon/KillAction?runId=${runId}`, null);
    poll();
  };

  const tree = React.useMemo(() => runTree(runs ?? []), [runs]);
  const activeCount = tree.filter((n) => isActive(n.run)).length;

  return (
    <Flex direction="column" flex={1} overflow="hidden">
      <Box px={5} pt={5} pb={3} flexShrink={0}>
        <HStack gap={2}>
          <Text fontSize="lg" color="white" fontWeight="semibold">Running actions</Text>
          {runs && <Badge variant="subtle" colorPalette={activeCount ? "green" : "gray"}>{activeCount}</Badge>}
        </HStack>
        <Text fontSize="sm" color="gray.400">
          Stop ends the whole action, with the actions it started, and tells the player who started it. Finished runs stay listed for 30 seconds.
        </Text>
        {failed && <Text fontSize="xs" color="orange.300" mt={1}>Couldn't load the running actions. Trying again…</Text>}
      </Box>
      <Box flex={1} overflowY="auto" pb={3}>
        {runs && tree.length === 0 ? (
          <Text fontSize="sm" color="gray.600" textAlign="center" py={6} fontStyle="italic">No actions are running.</Text>
        ) : tree.map((node) => (
          <RunRow key={node.run.runId} node={node} depth={0} now={now}
            confirming={confirming === node.run.runId}
            onAskStop={setConfirming} onCancelStop={() => setConfirming(null)} onStop={stop} />
        ))}
      </Box>
    </Flex>
  );
};

export default RunningActionsView;
