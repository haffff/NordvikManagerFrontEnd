import * as React from "react";
import { Badge, Box, Button, Flex, Heading, HStack, Input, NativeSelect, SimpleGrid, Spinner, Text } from "@chakra-ui/react";
import { FaArrowLeft } from "@react-icons/all-files/fa/FaArrowLeft";
import { FaFileImport } from "@react-icons/all-files/fa/FaFileImport";
import { FaTrash } from "@react-icons/all-files/fa/FaTrash";
import { ActiveWebHelper as WebHelper } from "../../../../../helpers/transport";
import ClientMediator from "../../../../../ClientMediator";
import { readText } from "../../../../../helpers/droppedExports";
import { useResync } from "../../../../../helpers/resync";
import { toaster } from "../../../../ui/toaster";
import { Switch } from "../../../../ui/switch";
import { networkSummary } from "../AddonsManagePanel/addonsBrowse";
import { T } from "../ActionEditor/editorTheme";
import { upgradeSteps } from "../ActionEditor/stepAliases";
import { readSettings, settingProblem, settingValue } from "./actionSettings";
import { SettingField } from "./SettingField";
import {
  STARTS, TEMPLATE_ADDON_CATEGORY, TEMPLATE_CATEGORIES, TOOLBAR_PLACES, actionsFrom, defaultToolbarPlace, commandNames, filterTemplates, missingFor, stepNotices,
  templateCategoryName, templateFromName, templateSource, templateSources, templateStarts, templateSteps,
} from "./templates";

// The template browser (the Actions panel's detail side): find a template, fill in its
// settings, choose how it starts, and it makes the GM's own action.

const Pick = ({ label, value, onChange, children }) => (
  <NativeSelect.Root size="sm" width="auto" flex="0 1 170px">
    <NativeSelect.Field aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>{children}</NativeSelect.Field>
    <NativeSelect.Indicator />
  </NativeSelect.Root>
);

const FieldLabel = ({ children }) => <Text fontSize="xs" color="gray.300" fontWeight="medium" mb="2px">{children}</Text>;

const TemplateCard = ({ template, onOpen }) => (
  <Flex as="button" direction="column" align="flex-start" textAlign="left" p={3} bg={T.raised} borderWidth="1px" borderColor={T.border} borderRadius="md"
    _hover={{ borderColor: "gray.500" }} onClick={onOpen}>
    <Text fontSize="sm" fontWeight="semibold" color="white">{template.name}</Text>
    <Text fontSize="xs" color={T.muted} mt={1} lineClamp={3}>{template.description}</Text>
    <HStack gap={1} mt={2} wrap="wrap">
      <Badge size="xs" variant="subtle">{templateCategoryName(template.category)}</Badge>
      <Badge size="xs" variant="subtle" colorPalette={template.from === "builtin" ? "gray" : "blue"}>{templateFromName(template)}</Badge>
    </HStack>
  </Flex>
);

const Steps = ({ steps, defsByType, depth = 0 }) => steps.map((step, i) => (
  <Box key={i} pl={depth * 4}>
    <Text fontSize="xs" color={T.muted}>{step.Data?.Label || defsByType[step.Type]?.name || step.Type}</Text>
    {Object.values(step.Data ?? {}).filter((v) => Array.isArray(v) && v[0]?.Type)
      .map((inner, j) => <Steps key={j} steps={inner} defsByType={defsByType} depth={depth + 1} />)}
  </Box>
));

// One template: what it does, its settings, how it starts, Create.
export const TemplateForm = ({ template, defsByType, aliases, actionNames, hooks, onBack, onCreate, onDelete }) => {
  const settings = React.useMemo(() => readSettings(template.settings), [template]);
  // Old step types in their new form: they still run, and are judged by what they do now.
  const steps = React.useMemo(() => upgradeSteps(templateSteps(template), aliases).steps, [template, aliases]);
  const starts = templateStarts(template);
  const [prefix, setPrefix] = React.useState("my");
  const [name, setName] = React.useState(template.name);
  const [values, setValues] = React.useState(() => Object.fromEntries(settings.map((s) => [s.key, settingValue(s)])));
  const [start, setStart] = React.useState(starts[0]);
  const [command, setCommand] = React.useState(template.command ?? "");
  const [players, setPlayers] = React.useState(!!template.forPlayers);
  // Follows "players can use it" until the GM picks a place.
  const [pickedPlace, setPickedPlace] = React.useState(null);
  const toolbarPlace = pickedPlace ?? defaultToolbarPlace(players);
  const [showSteps, setShowSteps] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);

  const stepTypes = Object.keys(defsByType);
  const notices = stepNotices(steps);
  const missing = missingFor(steps, { stepTypes: stepTypes.length ? stepTypes : null, actionNames });
  const network = template.from === "addon" && template.addonNetwork ? networkSummary({ network: template.addonNetwork }) : null;
  const hook = hooks.find((h) => Number(h.value) === Number(template.hook));

  const made = actionsFrom(template, { prefix: prefix.trim(), name: name.trim(), values, start, command, players, toolbarPlace });
  const taken = made.map((a) => (a.prefix ? `${a.prefix}/${a.name}` : a.name)).find((n) => actionNames.includes(n));
  const problem = !name.trim() ? "Give it a name."
    : /\//.test(prefix + name) ? "A name can't have \"/\" in it."
      : taken ? `There is already an action called ${taken}.`
        : missing.steps.length ? "This server is too old for it."
          : start === "chatCommand" && !commandNames(command).length ? "Type the chat command that starts it."
            : start === "toolbar" && players && TOOLBAR_PLACES[toolbarPlace].gmOnly ? "Players don't see the Addons menu: pick another place in the toolbar."
            : settings.some((s) => settingProblem(s, values[s.key])) ? "Check the settings above." : null;

  return (
    <Flex direction="column" flex={1} overflowY="auto" p={4} gap={4}>
      <HStack gap={2}>
        <Button size="xs" variant="ghost" onClick={onBack}><FaArrowLeft /> All templates</Button>
        <Box flex={1} />
        {onDelete && (confirmDelete ? (
          <>
            <Text fontSize="xs" color="red.300">Delete this template? Actions made from it stay.</Text>
            <Button size="xs" colorPalette="red" variant="outline" onClick={onDelete}>Delete</Button>
            <Button size="xs" variant="ghost" onClick={() => setConfirmDelete(false)}>Cancel</Button>
          </>
        ) : <Button size="xs" colorPalette="red" variant="ghost" onClick={() => setConfirmDelete(true)}><FaTrash /> Delete template</Button>)}
      </HStack>
      <Flex direction="column" gap={4} maxW="640px" w="100%">
        <Box>
          <Heading size="md" color="white">{template.name}</Heading>
          <HStack gap={1} mt={1}>
            <Badge size="xs" variant="subtle">{templateCategoryName(template.category)}</Badge>
            <Badge size="xs" variant="subtle">{templateFromName(template)}</Badge>
          </HStack>
          <Text fontSize="sm" color="gray.300" mt={2}>{template.description}</Text>
        </Box>

        {(notices.length > 0 || missing.steps.length > 0 || missing.actions.length > 0) && (
          <Box px={3} py={2} borderWidth="1px" borderColor="orange.700" borderRadius="md" role="note">
            <Text fontSize="xs" color="orange.300" fontWeight="semibold">Before you use it</Text>
            {notices.map((n) => <Text key={n} fontSize="xs" color="gray.300">• {n}</Text>)}
            {network && <Text fontSize="xs" color="gray.300">• Limited to what its addon connects to: {network.text}</Text>}
            {missing.steps.length > 0 && <Text fontSize="xs" color="red.300">• Needs steps this server doesn't have: {missing.steps.join(", ")}. Update NordvikManager.</Text>}
            {missing.actions.length > 0 && <Text fontSize="xs" color="red.300">• Calls actions this game doesn't have: {missing.actions.join(", ")}</Text>}
          </Box>
        )}

        {settings.map((s) => (
          <SettingField key={s.key} setting={s} value={values[s.key]} onChange={(v) => setValues((all) => ({ ...all, [s.key]: v }))} />
        ))}

        <Box>
          <FieldLabel>How it starts</FieldLabel>
          <NativeSelect.Root size="sm">
            <NativeSelect.Field aria-label="How it starts" value={start} onChange={(e) => setStart(e.target.value)}>
              {starts.map((s) => <option key={s} value={s}>{s === "event" && hook ? `Event: ${hook.name}` : STARTS[s].label}</option>)}
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
          {start === "chatCommand" && (
            <Input size="sm" mt={2} aria-label="Chat command" placeholder="fireball" value={command} onChange={(e) => setCommand(e.target.value)} />
          )}
          {start === "chatCommand" && commandNames(command).length > 0 && (
            <Text fontSize="2xs" color={T.muted} mt="2px">Typed in the chat as {commandNames(command).map((c) => `/${c}`).join(" or ")}.</Text>
          )}
          {start === "toolbar" && (
            <Box mt={2}>
              <FieldLabel>Where in the toolbar</FieldLabel>
              <NativeSelect.Root size="sm">
                <NativeSelect.Field aria-label="Where in the toolbar" value={toolbarPlace} onChange={(e) => setPickedPlace(e.target.value)}>
                  {Object.entries(TOOLBAR_PLACES).map(([key, p]) => <option key={key} value={key}>{p.label}</option>)}
                </NativeSelect.Field>
                <NativeSelect.Indicator />
              </NativeSelect.Root>
            </Box>
          )}
          {made.length > 1 && <Text fontSize="2xs" color={T.muted} mt="2px">This also makes “{made[1].name}”, the action that puts it there. To move it to another menu later, edit that action.</Text>}
        </Box>

        {start !== "event" && (
          <HStack justify="space-between">
            <Box>
              <FieldLabel>Players can use it too</FieldLabel>
              <Text fontSize="2xs" color={T.muted}>Off: only GMs.</Text>
            </Box>
            <Switch inputProps={{ "aria-label": "Players can use it too" }} checked={players} onCheckedChange={(e) => setPlayers(e.checked)} />
          </HStack>
        )}

        <HStack gap={3} align="flex-end">
          <Box w="140px"><FieldLabel>Group</FieldLabel><Input size="sm" aria-label="Group" value={prefix} onChange={(e) => setPrefix(e.target.value)} /></Box>
          <Box flex={1}><FieldLabel>Name</FieldLabel><Input size="sm" aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} /></Box>
        </HStack>

        <HStack gap={3}>
          <Button size="sm" colorPalette="blue" disabled={!!problem} onClick={() => onCreate(made)}>Create action</Button>
          {problem && <Text fontSize="xs" color="orange.300">{problem}</Text>}
        </HStack>

        <Box>
          <Button size="2xs" variant="ghost" onClick={() => setShowSteps((s) => !s)}>{showSteps ? "Hide its steps" : "Show its steps"}</Button>
          {showSteps && <Box mt={1} pl={2} borderLeftWidth="2px" borderColor={T.border}><Steps steps={steps} defsByType={defsByType} /></Box>}
        </Box>
      </Flex>
    </Flex>
  );
};

export const TemplateBrowser = ({ stepDefinitions, aliases, hooks, actionNames, onCreate }) => {
  const [templates, setTemplates] = React.useState(null); // null: loading; false: no answer
  const [search, setSearch] = React.useState("");
  const [category, setCategory] = React.useState("all");
  const [from, setFrom] = React.useState("all");
  const [openKey, setOpenKey] = React.useState(null);
  const fileRef = React.useRef(null);
  const defsByType = React.useMemo(() => Object.fromEntries((stepDefinitions ?? []).map((d) => [d.value, d])), [stepDefinitions]);

  const load = React.useCallback(async () => {
    const list = await WebHelper.getAsync("addon/actionTemplates");
    setTemplates((shown) => (Array.isArray(list) ? list : shown || false));
  }, []);
  React.useEffect(() => { load(); }, [load]);
  useResync(load);

  const listed = React.useMemo(() => filterTemplates(templates || [], { search, category, from }), [templates, search, category, from]);
  const sources = React.useMemo(() => templateSources(templates || []), [templates]);
  const categories = TEMPLATE_CATEGORIES.filter((c) => (templates || []).some((t) => t.category === c.key));
  const open = (templates || []).find((t) => templateSource(t) === openKey);

  const post = async (path, body, failed) => {
    try {
      const { status, body: answer } = await WebHelper.postAsync(path, body);
      if (status >= 200 && status < 300) { await load(); return answer ?? {}; }
      toaster.create({ title: failed, description: answer?.error, type: "error", duration: 8000 });
    } catch (e) {
      toaster.create({ title: failed, description: e.message, type: "error", duration: 8000 });
    }
    return null;
  };
  const importFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // the same file can be picked again
    if (!file) return;
    const answer = await post("addon/importActionTemplates", { json: await readText(file) }, "Couldn't import the template");
    if (!answer) return;
    toaster.create({ title: `Added to My templates: ${(answer.names ?? []).join(", ")}`, type: "success", duration: 4000 });
    setSearch(""); setCategory("all"); setFrom("mine");
  };
  const remove = async (template) => {
    if (await post("addon/deleteActionTemplate", { id: template.id }, "Couldn't delete the template")) { setOpenKey(null); setFrom("all"); }
  };
  const getMore = () => ClientMediator.sendCommand("Game", "CreateNewPanel", { type: "AddonsManagePanel", props: { category: TEMPLATE_ADDON_CATEGORY } });

  if (open) {
    return (
      <TemplateForm key={openKey} template={open} defsByType={defsByType} aliases={aliases} actionNames={actionNames} hooks={hooks}
        onBack={() => setOpenKey(null)} onCreate={onCreate} onDelete={open.from === "mine" ? () => remove(open) : null} />
    );
  }
  return (
    <Flex direction="column" flex={1} overflow="hidden">
      <Flex p={3} gap={2} wrap="wrap" align="center" flexShrink={0} borderBottomWidth="1px" borderColor={T.border}>
        <Input size="sm" flex="1 1 160px" placeholder="Search templates…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Pick label="Category" value={category} onChange={setCategory}>
          <option value="all">All categories</option>
          {categories.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
        </Pick>
        <Pick label="From" value={from} onChange={setFrom}>
          <option value="all">From anywhere</option>
          {sources.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
        </Pick>
        <Button size="xs" variant="outline" onClick={() => fileRef.current?.click()}><FaFileImport /> Import file</Button>
        <input ref={fileRef} type="file" accept=".json,application/json" aria-label="Template file" hidden onChange={importFile} />
        <Button size="xs" variant="outline" onClick={getMore}>Get more templates</Button>
      </Flex>
      <Box flex={1} overflowY="auto" p={3}>
        {templates === null ? <Flex justify="center" py={8}><Spinner /></Flex>
          : templates === false ? (
            <Flex direction="column" align="center" gap={2} py={8}>
              <Text fontSize="sm" color={T.muted}>Couldn't load the templates.</Text>
              <Button size="xs" variant="outline" onClick={load}>Retry</Button>
            </Flex>
          ) : listed.length === 0 ? <Text fontSize="sm" color={T.muted} textAlign="center" py={8}>No template matches.</Text>
            : (
              <SimpleGrid minChildWidth="220px" gap={2}>
                {listed.map((t) => <TemplateCard key={templateSource(t)} template={t} onOpen={() => setOpenKey(templateSource(t))} />)}
              </SimpleGrid>
            )}
      </Box>
    </Flex>
  );
};

export default TemplateBrowser;
