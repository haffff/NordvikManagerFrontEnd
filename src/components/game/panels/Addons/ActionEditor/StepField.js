import * as React from "react";
import { Box, HStack, Text } from "@chakra-ui/react";
import { JsCodeEditor } from "../../../../uiComponents/JsCodeEditor";
import { Switch } from "../../../../ui/switch";
import CommandExecutionHelper from "../../../../../helpers/CommandExecutionHelper";
import { TokenInput } from "./TokenInput";
import { humanizeArgName } from "./stepSummary";
import { T } from "./editorTheme";

// One argument of a step, rendered by the type the backend reports for it.

// Arg types whose values come from a live list (players, materials, maps…); the user can
// still type an id or a %variable% instead.
const PICKER_TYPES = new Set(["audioresourceid", "resourceid", "playlistid", "mapid", "battlemapid", "playerid", "layoutid"]);

// The app's built-in menus, by the viewId an Add Menu Item step's Location names
// (DropDownMenu viewIds in ToolBar/ and the map's context menu). A toolbar dropdown made
// by Add Toolbar Button (its Menu Id) is a valid Location too — typed, not listed.
export const MENU_LOCATIONS = [
  { value: "game", label: "Game menu (default)" },
  { value: "views", label: "View" },
  { value: "views_battlemaps", label: "View → Battle Maps (GM)" },
  { value: "layouts", label: "Layouts" },
  { value: "settings", label: "Settings" },
  { value: "addons", label: "Addons (GM)" },
  { value: "addons_addons", label: "Addons → Addons (GM)" },
  { value: "addons_views", label: "Addons → Views (GM)" },
  { value: "addons_code", label: "Addons → Code (GM)" },
  { value: "battlemap_add", label: "Map right-click → Add" },
  { value: "battlemap", label: "Map right-click (empty space)" },
  { value: "battlemap_element", label: "Map right-click on a token/element" },
  { value: "cards_item", label: "Cards panel: right-click on a card" },
  { value: "cards_folder", label: "Cards panel: right-click on a folder" },
  { value: "materials_item", label: "Materials: right-click on a material" },
  { value: "materials_folder", label: "Materials: right-click on a folder" },
  { value: "maps_item", label: "Map selector: right-click on a map" },
  { value: "maps_folder", label: "Map selector: right-click on a folder" },
  { value: "playlists_item", label: "Playlists: right-click on a playlist" },
  { value: "playlists_folder", label: "Playlists: right-click on a folder" },
  { value: "playlists_playing", label: "Playlists: right-click on a playing playlist (Now playing)" },
  { value: "soundboards_item", label: "Soundboards: right-click on a soundboard" },
  { value: "soundboards_folder", label: "Soundboards: right-click on a folder" },
  { value: "soundboard_sound", label: "Soundboard: right-click on a sound" },
  { value: "templates_item", label: "Templates: right-click on a template (GM)" },
  { value: "templates_folder", label: "Templates: right-click on a folder (GM)" },
  { value: "views_item", label: "Custom views: right-click on a view (GM)" },
  { value: "views_folder", label: "Custom views: right-click on a folder (GM)" },
  { value: "battlemaps_item", label: "View → Battle Maps → a battle map (GM)" },
  { value: "turnorder_entry", label: "Turn order: right-click on an entry" },
  { value: "players_item", label: "Players: right-click on a player" },
  { value: "chat_message", label: "Chat: right-click on a message" },
  { value: "properties_item", label: "Properties: right-click on a property" },
].map(({ value, label }) => ({ value, label: `${label} · ${value}` }));

const SHAPES = {
  circle: "Circle", rect: "Rectangle", line: "Line", cone: "Cone", text: "Text", none: "None (just a point)",
};
const shapeOptions = (...values) => values.map((value) => ({ value, label: `${SHAPES[value]} · ${value}` }));

// Arg types with a fixed set of choices (still typeable, e.g. as a %variable%).
const FIXED_OPTIONS = {
  // Find's Shape; ShowMarker's and AddElement's; Request Point's.
  areashape: shapeOptions("circle", "rect", "line", "cone"),
  markershape: shapeOptions("circle", "rect", "line", "cone", "text"),
  pointshape: shapeOptions("circle", "rect", "line", "cone", "text", "none"),
  // Request Point's SnapToGrid.
  gridsnap: [
    ["none", "No snapping"], ["center", "The middle of a square"], ["corner", "Where grid lines cross"],
  ].map(([value, label]) => ({ value, label: `${label} · ${value}` })),
  // Find's What.
  findkind: [
    ["tokens", "Tokens on a map"], ["elements", "Everything on a map"], ["cards", "Cards"], ["maps", "Maps"],
    ["battleMaps", "Battle map views"], ["players", "Players"], ["actions", "Actions"], ["layouts", "Layouts"],
    ["playlists", "Playlists and soundboards"], ["materials", "Materials (pictures, sounds, files)"],
  ].map(([value, label]) => ({ value, label: `${label} · ${value}` })),
  // The property steps' Of (empty: the entity in ParentId).
  propertyowner: [
    ["tokenCard", "The card of the token in ParentId"], ["map", "The map (empty ParentId: the one the player looks at)"], ["game", "The game"],
  ].map(([value, label]) => ({ value, label: `${label} · ${value}` })),
  // Add Menu Item's Location.
  menulocation: MENU_LOCATIONS,
  // Duplicate's and Import JSON's Kind.
  transferkind: [
    ["map", "Map"], ["card", "Card"], ["template", "Template"], ["view", "Custom view"],
    ["playlist", "Playlist"], ["soundboard", "Soundboard"],
  ].map(([value, label]) => ({ value, label: `${label} · ${value}` })),
};

// The choices a step sends for an argument itself ([Options] on the backend, e.g. a step's
// Operation), as picker options; null when it takes any value.
export const argChoices = (arg) =>
  Array.isArray(arg?.options) && arg.options.length ? arg.options.map((o) => ({ value: String(o), label: String(o) })) : null;

const usePickerOptions = (type, choices) => {
  const fixed = choices ?? FIXED_OPTIONS[type];
  const [options, setOptions] = React.useState(() => fixed ?? []);
  React.useEffect(() => {
    if (fixed) {
      setOptions(fixed);
      return undefined;
    }
    if (!PICKER_TYPES.has(type)) return undefined;
    let cancelled = false;
    CommandExecutionHelper.GetArgCompletions(type)
      .then((list) => { if (!cancelled && Array.isArray(list)) setOptions(list.map((o) => ({ value: String(o.value), label: o.label ?? String(o.value) }))); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [type, fixed && fixed.map((o) => o.value).join("|")]);
  return options;
};

const Label = ({ arg }) => (
  <HStack gap={2} mb="2px" align="baseline">
    <Text fontSize="xs" color="gray.300" fontWeight="medium">{humanizeArgName(arg.name)}</Text>
    {arg.isOutput && <Text fontSize="2xs" color={T.accent}>creates a variable</Text>}
  </HStack>
);

const Help = ({ children }) =>
  children ? <Text fontSize="2xs" color={T.muted} mt="2px" whiteSpace="pre-wrap">{children}</Text> : null;

export const StepField = ({ arg, value, onChange, onBlur, variables, knownNames, actionOptions }) => {
  const type = (arg.type ?? "string").toLowerCase();
  const choices = argChoices(arg);
  const pickerOptions = usePickerOptions(type, choices);

  if (type === "boolean") {
    return (
      <HStack justify="space-between" gap={3}>
        <Box>
          <Label arg={arg} />
          <Help>{arg.description}</Help>
        </Box>
        <Switch checked={value === undefined || value === null ? arg.default === true : value === true || value === "true"} onCheckedChange={(e) => { onChange(e.checked); onBlur?.(); }} />
      </HStack>
    );
  }

  if (type === "code") {
    return (
      <Box>
        <Label arg={arg} />
        <Box borderWidth="1px" borderColor={T.border} borderRadius="md" overflow="hidden" fontSize="13px">
          <JsCodeEditor
            value={value ?? ""}
            theme="dark"
            minHeight="120px"
            maxHeight="420px"
            basicSetup={{ foldGutter: false, highlightActiveLine: false }}
            onChange={(v) => onChange(v)}
            onBlur={onBlur}
          />
        </Box>
        <Help>{"Read variables as vars.name (e.g. vars.hp). %tokens% are not filled in here. Return an object to set variables."}</Help>
      </Box>
    );
  }

  const isAction = type === "action";
  const isFixed = Boolean(choices || FIXED_OPTIONS[type]);
  const isPicker = PICKER_TYPES.has(type) || isFixed;
  const multiline = type === "textarea";

  return (
    <Box>
      <Label arg={arg} />
      <TokenInput
        value={value == null ? "" : String(value)}
        onChange={onChange}
        onBlur={onBlur}
        multiline={multiline}
        rows={multiline ? 4 : undefined}
        mode={isAction || isPicker ? "whole" : "token"}
        options={isAction ? actionOptions : pickerOptions}
        variables={variables}
        knownNames={knownNames}
        placeholder={isAction ? "prefix/name" : isFixed ? "pick one, or type a %variable%" : isPicker ? "pick one, or type an id / %variable%" : undefined}
      />
      <Help>
        {arg.deferred && !isAction ? "Filled in by the step itself. " : ""}
        {arg.description}
      </Help>
    </Box>
  );
};

export default StepField;
