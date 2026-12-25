import * as React from "react";
import { Badge, Box, Button, Flex, HStack, Input, Spinner, Text } from "@chakra-ui/react";
import { BasePanel } from "../../../uiComponents/base/BasePanel";
import * as Dockable from "@hlorenzi/react-dockable";
import { FaBolt } from "@react-icons/all-files/fa/FaBolt";
import { FaChevronDown } from "@react-icons/all-files/fa/FaChevronDown";
import { FaMagic } from "@react-icons/all-files/fa/FaMagic";
import { FaChevronRight } from "@react-icons/all-files/fa/FaChevronRight";
import { FaPlay } from "@react-icons/all-files/fa/FaPlay";
import { FaPlus } from "@react-icons/all-files/fa/FaPlus";
import { FaFileImport } from "@react-icons/all-files/fa/FaFileImport";
import { FaSearch } from "@react-icons/all-files/fa/FaSearch";
import { FaTasks } from "@react-icons/all-files/fa/FaTasks";
import { ActiveTransportManager as WebSocketManagerInstance } from "../../../../helpers/transport";
import { ActiveWebHelper as WebHelper } from "../../../../helpers/transport";
import ClientMediator from "../../../../ClientMediator";
import CollectionSyncer from "../../../uiComponents/base/CollectionSyncer";
import { SearchInput } from "../../../uiComponents/SearchInput";
import DListItemButton from "../../../uiComponents/base/List/ListItemDetails/DListItemButton";
import { SplitPane, useSplitView } from "../../../uiComponents/base/SplitPane";
import { DialogRoot, DialogContent, DialogBody, DialogFooter, DialogHeader, DialogTitle } from "../../../ui/dialog";
import { ActionEditor, fullActionName } from "./ActionEditor/ActionEditor";
import { useActionDraft } from "./ActionEditor/useActionDraft";
import { T } from "./ActionEditor/editorTheme";
import { QueryResolver } from "./ActionEditor/QueryResolver";
import { NewActionForm } from "./ActionEditor/NewActionForm";
import { RunningActionsView } from "./RunningActionsView";
import { TemplateBrowser } from "./ActionTemplates/TemplateBrowser";
import { upgradeSteps, oldStepTypes } from "./ActionEditor/stepAliases";

// Actions panel: the list of actions (grouped by prefix) on the left, the editor on the right.
// Unsaved edits are protected: switching action asks first, and if the panel closes or the
// page reloads with unsaved edits, the draft is kept and offered back next time.

// ─── unsaved-draft storage ────────────────────────────────────────────────────
const DRAFT_KEY = (id) => `nm.actionEditor.draft.${id}`;
const storeDraft = (payload) => {
  try { localStorage.setItem(DRAFT_KEY(payload.id), JSON.stringify({ at: Date.now(), payload })); } catch { /* optional */ }
};
const readDraft = (id) => {
  try { return JSON.parse(localStorage.getItem(DRAFT_KEY(id)) ?? "null"); } catch { return null; }
};
const dropDraft = (id) => { try { localStorage.removeItem(DRAFT_KEY(id)); } catch { /* optional */ } };

// ─── sidebar ──────────────────────────────────────────────────────────────────
const ActionRow = ({ action, hookName, selected, onClick }) => (
  <HStack
    px={2} py="3px" gap={2} borderRadius="sm" cursor="pointer" onClick={onClick}
    bg={selected ? T.selected : undefined} _hover={{ bg: selected ? T.selected : T.hover }}
  >
    <Box w="6px" h="6px" borderRadius="full" flexShrink={0}
      bg={action.isEnabled ? "green.400" : "gray.600"} title={action.isEnabled ? "Enabled" : "Disabled"} />
    <Text fontSize="sm" color={selected ? "white" : "gray.300"} flex={1} truncate>{action.name || "Unnamed"}</Text>
    {hookName && <Box color="purple.300" title={`Trigger: ${hookName}`} flexShrink={0}><FaBolt size={9} /></Box>}
  </HStack>
);

const Sidebar = ({ actions, hooks, stepTypes, loading, loadFailed, onRetry, selectedId, onSelect, onSelectGroup, onCreate, onShowRunning, onBrowse }) => {
  const [search, setSearch] = React.useState("");
  const [closed, setClosed] = React.useState({});
  const [creating, setCreating] = React.useState(false); // false, or what the form starts as
  const hookName = (h) => hooks.find((x) => Number(x.value) === Number(h))?.name;

  const groups = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = actions.filter((a) => !q || fullActionName(a).toLowerCase().includes(q));
    const map = {};
    filtered.forEach((a) => { (map[a.prefix || "(no prefix)"] ??= []).push(a); });
    return Object.entries(map)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([prefix, list]) => [prefix, [...list].sort((x, y) => (x.name ?? "").localeCompare(y.name ?? ""))]);
  }, [actions, search]);

  return (
    <Flex direction="column" h="100%" bg={T.surface} overflow="hidden">
      {/* The buttons go under the title when the list is narrow, never out of sight. */}
      <HStack px={3} py={2} gap={2} flexWrap="wrap" flexShrink={0} borderBottomWidth="1px" borderColor={T.border}>
        <Text fontSize="xs" fontWeight="semibold" color="gray.400" textTransform="uppercase" letterSpacing="wider" flex={1}>Actions</Text>
        {!loading && <Badge variant="subtle" colorPalette="gray" fontSize="2xs">{actions.length}</Badge>}
        <HStack gap={2}>
          <DListItemButton label="Running actions" icon={FaTasks} onClick={onShowRunning} />
          <DListItemButton label="Action templates" icon={FaMagic} onClick={onBrowse} />
          <DListItemButton label="Import action JSON" icon={FaFileImport} onClick={() => setCreating("json")} />
          <DListItemButton label="New action" icon={FaPlus} onClick={() => setCreating("")} />
        </HStack>
      </HStack>
      {creating !== false && (
        <NewActionForm key={creating} startWith={creating} stepTypes={stepTypes} onBrowse={() => { setCreating(false); onBrowse(); }} onCancel={() => setCreating(false)} onCreate={(p, n, t) => { onCreate(p, n, t); setCreating(false); }} />
      )}
      <Box px={2} pt={2} pb={1} flexShrink={0}><SearchInput value={search} onChange={setSearch} /></Box>
      {loadFailed && !loading && (
        <HStack mx={2} mb={1} px={2} py={1} gap={2} flexShrink={0} borderWidth="1px" borderColor="orange.700" borderRadius="sm">
          <Text fontSize="xs" color="orange.300" flex={1}>Couldn't load everything (actions, step types or hooks).</Text>
          <Button size="2xs" variant="outline" onClick={onRetry}>Retry</Button>
        </HStack>
      )}
      <Box flex={1} overflowY="auto" px={1} pb={2}>
        {loading ? (
          <Flex align="center" justify="center" gap={2} py={6} color="gray.600"><Spinner size="sm" /> <Text fontSize="sm">Loading…</Text></Flex>
        ) : groups.length === 0 ? (
          <Text fontSize="sm" color="gray.600" textAlign="center" py={6} fontStyle="italic">No actions found</Text>
        ) : groups.map(([prefix, list]) => {
          const isClosed = closed[prefix] && !search;
          return (
            <Box key={prefix} mb={1}>
              <HStack px={1} py="3px" gap={1} cursor="pointer" color="gray.400" _hover={{ color: "white" }}>
                <Box onClick={() => setClosed((c) => ({ ...c, [prefix]: !c[prefix] }))} p="2px">
                  {isClosed ? <FaChevronRight size={9} /> : <FaChevronDown size={9} />}
                </Box>
                <Text fontSize="xs" fontWeight="semibold" flex={1} truncate onClick={() => onSelectGroup(prefix)}>{prefix}</Text>
                <Text fontSize="2xs" color={T.faint}>{list.length}</Text>
              </HStack>
              {!isClosed && list.map((a) => (
                <Box key={a.id} pl={3}>
                  <ActionRow action={a} hookName={hookName(a.hook)} selected={a.id === selectedId} onClick={() => onSelect(a.id)} />
                </Box>
              ))}
            </Box>
          );
        })}
      </Box>
      <QueryResolver />
    </Flex>
  );
};

// ─── group pane: the group's actions + "Run all" ─────────────────────────────
const GroupPane = ({ group, actions, onSelect }) => {
  const [confirmRun, setConfirmRun] = React.useState(false);
  const list = actions.filter((a) => (a.prefix || "(no prefix)") === group);
  const runAll = () => {
    list.forEach((a) => ClientMediator.sendCommand("Action", "Run", { name: fullActionName(a) }));
    setConfirmRun(false);
  };
  return (
    <Flex direction="column" flex={1} p={5} gap={3} overflowY="auto">
      <Box>
        <Text fontSize="lg" color="white" fontWeight="semibold">{group}</Text>
        <Text fontSize="sm" color="gray.400">{list.length} action{list.length !== 1 ? "s" : ""}</Text>
      </Box>
      <Flex direction="column" gap={1}>
        {list.map((a) => (
          <HStack key={a.id} px={3} py={2} bg={T.raised} borderRadius="md" borderWidth="1px" borderColor={T.border}
            cursor="pointer" _hover={{ borderColor: "gray.500" }} onClick={() => onSelect(a.id)}>
            <Badge size="sm" colorPalette={a.isEnabled ? "green" : "gray"} variant="subtle">{a.isEnabled ? "On" : "Off"}</Badge>
            <Text fontSize="sm" flex={1} color="white">{a.name}</Text>
          </HStack>
        ))}
      </Flex>
      <Box>
        {confirmRun ? (
          <HStack gap={2}>
            <Text fontSize="sm" color="orange.300">Run all {list.length} actions?</Text>
            <Button size="sm" colorPalette="orange" variant="outline" onClick={runAll}>Confirm</Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirmRun(false)}>Cancel</Button>
          </HStack>
        ) : (
          <Button size="sm" variant="outline" onClick={() => setConfirmRun(true)}><FaPlay /> Run all</Button>
        )}
      </Box>
    </Flex>
  );
};

const parseContent = (content) => {
  try { const steps = typeof content === "string" ? JSON.parse(content || "[]") : content; return Array.isArray(steps) ? steps : []; } catch { return []; }
};

// ─── main component ──────────────────────────────────────────────────────────
export const ActionsPanel = () => {
  const [actions, setActions] = React.useState([]);
  const [hooks, setHooks] = React.useState([]);
  const [stepDefinitions, setStepDefinitions] = React.useState([]);
  const [aliases, setAliases] = React.useState([]);          // old step types and what they are now
  const [upgraded, setUpgraded] = React.useState(0);         // old steps shown in their new form, not saved yet
  const [loading, setLoading] = React.useState(true);
  const [group, setGroup] = React.useState(null);
  const [view, setView] = React.useState(null); // "running" (Running actions) or "templates" (the browser) instead of an action
  const [pending, setPending] = React.useState(null);       // navigation waiting on the unsaved-changes dialog
  const [restorable, setRestorable] = React.useState(null);  // a kept draft for the opened action
  const draft = useActionDraft();
  const draftRef = React.useRef(draft);
  draftRef.current = draft;
  // Old step types are still accepted in pasted actions: the editor shows them in their new form.
  const stepTypes = React.useMemo(
    () => (stepDefinitions.length ? [...stepDefinitions.map((d) => d.value), ...oldStepTypes(aliases)] : undefined),
    [stepDefinitions, aliases]);
  const createdRef = React.useRef(null); // "prefix/name" just created here, to open it when it arrives
  const placingRef = React.useRef(null); // { after, data }: the one that adds a template's menu item or button, sent once its action is there
  const runRef = React.useRef(null); // the one of a template that adds its menu item or button: run when it arrives

  // List and editor side by side, or one at a time when narrow. Back only shows the list:
  // the open action and its unsaved edits stay.
  const split = useSplitView();

  const ctx = Dockable.useContentContext();
  ctx.setTitle("Actions");

  // getAsync answers undefined when a list doesn't come (an error, or no answer): keep what is
  // shown and offer a retry, rather than an empty list that looks like "no actions".
  const [loadFailed, setLoadFailed] = React.useState(false);
  const unmountedRef = React.useRef(false);
  React.useEffect(() => () => { unmountedRef.current = true; }, []);
  const load = React.useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    const [list, defs, hookList] = await Promise.all([
      WebHelper.getAsync("addon/actions"),
      WebHelper.getAsync("addon/stepdefinitions"),
      WebHelper.getAsync("addon/hooks"),
    ]);
    if (unmountedRef.current) return;
    if (Array.isArray(list)) setActions(list);
    if (Array.isArray(defs?.stepDefinitions)) setStepDefinitions(defs.stepDefinitions);
    if (Array.isArray(defs?.aliases)) setAliases(defs.aliases);
    if (Array.isArray(hookList)) setHooks(hookList);
    setLoadFailed(!Array.isArray(list) || !Array.isArray(defs?.stepDefinitions) || !Array.isArray(hookList));
    setLoading(false);
  }, []);
  React.useEffect(() => { load(); }, [load]);

  // Keep unsaved edits if the panel closes or the page unloads.
  React.useEffect(() => {
    const keep = () => { const d = draftRef.current; if (d.dirty && d.action?.id) storeDraft(d.payload()); };
    window.addEventListener("beforeunload", keep);
    return () => { window.removeEventListener("beforeunload", keep); keep(); };
  }, []);

  // Old steps (ChangeMap, ...) are shown in their new form: an unsaved edit, so the user sees
  // it and saving keeps it. Undo brings the old form back.
  const showUpgraded = (steps) => {
    const { count } = upgradeSteps(steps, aliases);
    setUpgraded(count);
    if (count) draft.setSteps((current) => upgradeSteps(current, aliases).steps);
  };

  const openAction = async (id) => {
    try {
      const response = await WebHelper.getAsync("addon/action?id=" + id);
      if (!response) return;
      setGroup(null);
      draft.load(response);
      showUpgraded(parseContent(response.content));
      const stored = readDraft(id);
      const differs = stored && (stored.payload?.content !== response.content || (stored.payload?.settings ?? null) !== (response.settings ?? null));
      setRestorable(differs ? stored : null);
    } catch (err) {
      console.warn("[ActionsPanel] failed to load action:", err);
    }
  };

  const go = (target) => {
    setView(target.type === "running" || target.type === "templates" ? target.type : null);
    if (target.type === "action") openAction(target.id);
    else { draft.load(null); setRestorable(null); setUpgraded(0); setGroup(target.type === "group" ? target.prefix : null); }
  };

  // Every navigation goes through here so unsaved edits are never dropped silently.
  const navigate = (target) => {
    if (target.type === "action" && target.id === draft.action?.id && !view) return;
    if (draft.dirty) { setPending(target); return; }
    go(target);
  };

  const save = (payload) => {
    WebSocketManagerInstance.Send({ command: "action_update", data: payload });
    setActions((list) => list.map((a) => (a.id === payload.id ? { ...a, ...payload } : a)));
    dropDraft(payload.id);
    setRestorable(null);
    setUpgraded(0);
  };

  const restore = () => {
    const { payload } = restorable;
    const { content, ...fields } = payload;
    draft.updateAction(fields);
    let steps = [];
    try { steps = JSON.parse(content ?? "[]"); } catch { /* keep empty */ }
    const upgrade = upgradeSteps(Array.isArray(steps) ? steps : [], aliases);
    draft.setSteps(() => upgrade.steps);
    setUpgraded(upgrade.count);
    setRestorable(null); // stays "unsaved" until the user saves
  };

  const openByName = (name) => {
    const target = actions.find((a) => fullActionName(a) === name) ?? actions.find((a) => a.name === name);
    if (target) navigate({ type: "action", id: target.id });
  };

  // template: pasted JSON ({ hook, hookFilter, settings, description, content }), or null for an empty action.
  const create = (prefix, name, template) => {
    createdRef.current = prefix ? `${prefix}/${name}` : name;
    placingRef.current = null;
    WebSocketManagerInstance.Send({
      command: "action_add",
      data: {
        prefix, name, hook: template?.hook ?? 0, hookFilter: template?.hookFilter ?? null, description: template?.description ?? "",
        content: JSON.stringify(template?.content ?? []), settings: template?.settings ?? null,
      },
    });
  };

  const add = (data) => WebSocketManagerInstance.Send({ command: "action_add", data });

  // A filled-in template: its action, and maybe the one that puts it in a menu, run once so it's
  // there at once. That one waits for the first: a refused action gets no button that does nothing.
  const createFromTemplate = ([main, placing]) => {
    createdRef.current = fullActionName(main);
    placingRef.current = placing ? { after: fullActionName(main), data: placing } : null;
    add(main);
  };

  const remove = () => {
    WebSocketManagerInstance.Send({ command: "action_delete", data: draft.action.id });
    dropDraft(draft.action.id);
    draft.load(null);
    setUpgraded(0);
    split.showList();
  };

  return (
    <BasePanel>
      <CollectionSyncer
        commandPrefix="action" collection={actions} setCollection={setActions}
        onAdd={(a) => {
          if (a?.id && fullActionName(a) === createdRef.current) {
            createdRef.current = null;
            navigate({ type: "action", id: a.id });
            split.showDetail();
          }
          if (a?.id && fullActionName(a) === placingRef.current?.after) {
            const { data } = placingRef.current;
            placingRef.current = null;
            runRef.current = fullActionName(data);
            add(data);
          }
          if (a?.id && fullActionName(a) === runRef.current) {
            runRef.current = null;
            ClientMediator.sendCommand("Action", "Run", { name: fullActionName(a) });
          }
        }}
      />
      <SplitPane
        split={split}
        backLabel="actions"
        initialFraction={0.26}
        list={
          <Sidebar actions={actions} hooks={hooks} stepTypes={stepTypes} loading={loading} loadFailed={loadFailed} onRetry={load} selectedId={draft.action?.id}
            onSelect={(id) => { navigate({ type: "action", id }); split.showDetail(); }}
            onSelectGroup={(prefix) => { navigate({ type: "group", prefix }); split.showDetail(); }}
            onCreate={create}
            onBrowse={() => { navigate({ type: "templates" }); split.showDetail(); }}
            onShowRunning={() => { navigate({ type: "running" }); split.showDetail(); }} />
        }
        detail={<>
          {restorable && draft.action && (
            <HStack px={3} py={2} gap={2} bg="rgba(236,201,75,0.12)" borderBottomWidth="1px" borderColor="yellow.700" flexShrink={0}>
              <Text fontSize="xs" color="yellow.200" flex={1}>
                Unsaved changes to this action were kept from {new Date(restorable.at).toLocaleString()}.
              </Text>
              <Button size="2xs" variant="outline" onClick={restore}>Restore</Button>
              <Button size="2xs" variant="ghost" onClick={() => { dropDraft(draft.action.id); setRestorable(null); }}>Discard</Button>
            </HStack>
          )}
          {upgraded > 0 && draft.action && !view && (
            <HStack px={3} py={2} gap={2} bg="rgba(66,153,225,0.12)" borderBottomWidth="1px" borderColor="blue.700" flexShrink={0}>
              <Text fontSize="xs" color="blue.200" flex={1}>
                {upgraded === 1 ? "1 step had a replaced step type and is shown in its new form." : `${upgraded} steps had replaced step types and are shown in their new form.`} It runs the same either way; save to keep the new form.
              </Text>
              <Button size="2xs" variant="ghost" onClick={() => setUpgraded(0)}>Dismiss</Button>
            </HStack>
          )}
          {view === "running" ? (
            <RunningActionsView />
          ) : view === "templates" ? (
            <TemplateBrowser stepDefinitions={stepDefinitions} aliases={aliases} hooks={hooks} actionNames={actions.map(fullActionName)} onCreate={createFromTemplate} />
          ) : draft.action ? (
            <ActionEditor draft={draft} stepDefinitions={stepDefinitions} hooks={hooks} actions={actions}
              onSave={save} onDelete={remove} onOpenAction={openByName} />
          ) : group ? (
            <GroupPane group={group} actions={actions} onSelect={(id) => navigate({ type: "action", id })} />
          ) : (
            <Flex flex={1} direction="column" align="center" justify="center" gap={3} color="gray.600">
              <FaSearch size={24} opacity={0.3} />
              <Text fontSize="sm">Select an action, or create one with +</Text>
              <Button size="sm" variant="outline" onClick={() => navigate({ type: "templates" })}>Browse action templates</Button>
            </Flex>
          )}
        </>}
      />

      <DialogRoot open={!!pending} size="sm" onOpenChange={(e) => { if (!e.open) setPending(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Unsaved changes</DialogTitle></DialogHeader>
          <DialogBody>
            <Text fontSize="sm">“{fullActionName(draft.action)}” has changes that aren't saved yet.</Text>
          </DialogBody>
          <DialogFooter>
            <Button size="sm" variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
            <Button size="sm" variant="outline" colorPalette="red" onClick={() => { const t = pending; setPending(null); go(t); }}>Discard</Button>
            <Button size="sm" colorPalette="blue" onClick={() => { save(draft.payload()); draft.markSaved(); const t = pending; setPending(null); go(t); }}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </DialogRoot>
    </BasePanel>
  );
};

export default ActionsPanel;
