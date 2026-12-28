import { keyOf } from "../ActionEditor/stepAliases";
import { readSettings, withValues } from "./actionSettings";

// What the template browser works out: which templates to list, what one does that a GM should
// know before using it, and the actions it makes. Templates come from the server
// (addon/actionTemplates): built in, the user's own ("mine") and the game's addons'.

/** The server's categories (ActionTemplateFile.Categories), in the order the filter lists them. */
export const TEMPLATE_CATEGORIES = [
  { key: "combat", name: "Combat" },
  { key: "dice", name: "Dice & tables" },
  { key: "maps", name: "Maps" },
  { key: "characters", name: "Characters & cards" },
  { key: "sound", name: "Sound" },
  { key: "session", name: "Running the session" },
  { key: "other", name: "Other" },
];
export const templateCategoryName = (key) => TEMPLATE_CATEGORIES.find((c) => c.key === key)?.name ?? key;

/** The category of the addon registry for addons that bring templates. */
export const TEMPLATE_ADDON_CATEGORY = "action-templates";

// Ways to start an action. A menu item or button isn't kept by the game: an action run whenever
// someone loads the game adds it (`place`: the step that does).
export const STARTS = {
  mapMenu: { label: "Right-click on the map", place: { Type: "AddMenuItem", Data: { Location: "battlemap" } } },
  tokenMenu: { label: "Right-click on a token", place: { Type: "AddMenuItem", Data: { Location: "battlemap_element" } } },
  cardMenu: { label: "Right-click on a card", place: { Type: "AddMenuItem", Data: { Location: "cards_item" } } },
  toolbar: { label: "From the toolbar" },
  chatCommand: { label: "Chat command" },
  event: { label: "When something happens" },
  manual: { label: "Only when another action or a card calls it" },
};

// Where in the toolbar a "toolbar" start goes. The top bar stays short: a menu's Actions submenu
// is the usual place, a button of its own is there for what is used all the time.
export const TOOLBAR_PLACES = {
  addons: { label: "Addons → Actions (only GMs see it)", gmOnly: true,
    place: { Type: "AddMenuItem", Data: { Location: "addons", SubMenuId: "addons_actions", SubMenuName: "Actions" } } },
  game: { label: "Game → Actions",
    place: { Type: "AddMenuItem", Data: { Location: "game", SubMenuId: "game_actions", SubMenuName: "Actions" } } },
  button: { label: "A button of its own", place: { Type: "AddToolbarButton", Data: {} } },
};

/** Where a toolbar start goes unless the GM picks: the Addons menu, which players don't see, only for GMs' actions. */
export const defaultToolbarPlace = (players) => (players ? "game" : "addons");

// The step that puts an action where it starts from, and what kind of place that is.
function placeOf(start, toolbarPlace) {
  if (start === "toolbar") {
    const where = TOOLBAR_PLACES[toolbarPlace] ?? TOOLBAR_PLACES.addons;
    return { place: where.place, kind: where.place.Type === "AddToolbarButton" ? "button" : "menu", label: STARTS.toolbar.label };
  }
  const place = STARTS[start]?.place;
  return place ? { place, kind: "menu", label: STARTS[start].label } : null;
}

const HOOK_LOAD = 5;
const HOOK_CHAT_COMMAND = 19;
const EXECUTE = 2;

/** Where a template comes from, as a filter key: "builtin", "mine" or "addon:<key>". */
export const templateFrom = (t) => (t.from === "addon" ? `addon:${t.addonKey}` : t.from);

/** What the action says it was made from (the server knows an addon's by it). */
export const templateSource = (t) => `${templateFrom(t)}${t.from === "addon" ? "/" : ":"}${t.key}`;

export const templateFromName = (t) =>
  (t.from === "addon" ? t.addonName || t.addonKey : t.from === "mine" ? "My templates" : "Built in");

/** The places at least one template comes from, as filter options. */
export function templateSources(templates) {
  const found = new Map((templates ?? []).map((t) => [templateFrom(t), templateFromName(t)]));
  const rank = (key) => ["mine", "builtin"].indexOf(key) + 1 || 3;
  return [...found].map(([key, name]) => ({ key, name })).sort((a, b) => rank(a.key) - rank(b.key) || a.name.localeCompare(b.name));
}

/** The templates matching a search (name, description, category, where it's from) and filters. */
export function filterTemplates(templates, { search = "", category = "all", from = "all" } = {}) {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return (templates ?? []).filter((t) => {
    if (category !== "all" && t.category !== category) return false;
    if (from !== "all" && templateFrom(t) !== from) return false;
    const text = [t.name, t.description, templateCategoryName(t.category), templateFromName(t)].join(" ").toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

export const templateSteps = (t) => {
  try { const steps = JSON.parse(t?.content || "[]"); return Array.isArray(steps) ? steps : []; } catch { return []; }
};

// A step's or its data's field: the server reads both without case.
const fieldOf = (object, name) => object?.[keyOf(object ?? {}, name)];

/** Every step as { Type, Data }, those inside If / For Each blocks too. */
export const allSteps = (steps) => (steps ?? [])
  .filter((s) => s && typeof s === "object" && !Array.isArray(s) && keyOf(s, "Type"))
  .map((s) => ({ Type: fieldOf(s, "Type"), Data: fieldOf(s, "Data") ?? {} }))
  .flatMap((s) => [s, ...Object.values(s.Data).filter(Array.isArray).flatMap(allSteps)]);

const operation = (step) => String(fieldOf(step.Data, "Operation") ?? "").trim().toLowerCase();

// A script reaches the game through `game`, also by a roundabout name; what it includes isn't here to read.
const CHANGES_GAME = /\b(game|globalThis|this|eval|Function)\b|\\u/;
const canChangeGame = (step) =>
  CHANGES_GAME.test(String(fieldOf(step.Data, "Script") ?? "")) || !!String(fieldOf(step.Data, "Include") ?? "").trim();

const NOTICES = [
  [(s) => s.Type === "SendRequest" || s.Type === "DownloadResource", "Connects to the internet"],
  [(s) => s.Type === "SetPermission", "Changes what players may see or do"],
  [(s) => operation(s) === "delete" && !/^Property/.test(s.Type), (s) => `Deletes things: ${s.Type}`],
  // Which operation is only known when it runs.
  [(s) => operation(s).includes("%") && !/^Property/.test(s.Type), (s) => `May delete things: ${s.Type}`],
  [(s) => s.Type === "ClientCommand", "Runs commands in the apps of players"],
  [(s) => s.Type === "RunScript" && canChangeGame(s), "Has a script that can change the game"],
];

/** What a GM should know before using these steps, in words (each once). */
export function stepNotices(steps) {
  const all = allSteps(steps);
  const found = NOTICES.flatMap(([test, says]) => all.filter(test).map((s) => (typeof says === "function" ? says(s) : says)));
  return [...new Set(found)];
}

const CALLS = ["Value", "Action", "FollowUpActionName"];

/**
 * What the steps need that isn't here: { steps: step types this server doesn't have,
 * actions: actions they call by name that the game doesn't have }.
 */
export function missingFor(steps, { stepTypes, actionNames }) {
  const all = allSteps(steps);
  const known = stepTypes ? new Set(stepTypes) : null;
  const here = new Set(actionNames ?? []);
  const called = all.flatMap((s) => CALLS
    .filter((field) => field !== "Value" || s.Type === "ExecuteAction")
    .map((field) => fieldOf(s.Data, field)))
    .filter((name) => typeof name === "string" && name.trim() && !name.includes("%"));
  return {
    steps: known ? [...new Set(all.map((s) => s.Type).filter((t) => !known.has(t)))] : [],
    actions: [...new Set(called.filter((name) => !here.has(name) && ![...here].some((n) => n.split("/").pop() === name)))],
  };
}

/** The starts a template offers that this app knows; the first is preselected. */
export const templateStarts = (t) => {
  const starts = (t?.start ?? []).filter((s) => STARTS[s]);
  return starts.length ? starts : ["manual"];
};

/** The commands typed for a chat command start ("/a, b" → ["a", "b"]). */
export const commandNames = (text) => String(text ?? "").split(/[\s,]+/).map((c) => c.replace(/^\//, "").toLowerCase()).filter(Boolean);

// Anyone can type a chat command, and nothing checks who did: the action does it itself.
const GM_ONLY = { Type: "RequirePermission", Data: { Label: "Only GMs", EntityId: "%gameId%", Permission: "Edit", StopIfDenied: true } };

/**
 * The actions to add for a filled-in template (action_add's data): the action, and for a
 * menu or button start a second one that puts it there whenever someone loads the game.
 */
export function actionsFrom(template, { prefix, name, values = {}, start, command, players = false, toolbarPlace = defaultToolbarPlace(players) }) {
  // An event has nobody to let in: the form doesn't ask, whatever was chosen for another start.
  const permission = players && start !== "event" ? { genericPermission: EXECUTE } : {};
  const hook = start === "chatCommand" ? HOOK_CHAT_COMMAND : start === "event" ? template.hook ?? 0 : 0;
  const main = {
    prefix, name,
    description: template.description ?? "",
    hook,
    hookFilter: start === "chatCommand" ? commandNames(command).join(", ") : null,
    isEnabled: true,
    content: start === "chatCommand" && !players ? JSON.stringify([GM_ONLY, ...templateSteps(template)]) : template.content,
    settings: readSettings(template.settings).length ? withValues(template.settings, values) : null,
    source: templateSource(template),
    ...permission,
  };
  const where = placeOf(start, toolbarPlace);
  if (!where) return [main];
  const full = prefix ? `${prefix}/${name}` : name;
  const menuName = start === "toolbar" ? TOOLBAR_PLACES[toolbarPlace]?.label.replace(/ \(.*\)$/, "") : "right-click menu";
  return [main, {
    prefix, name: `${name} (${where.kind})`,
    description: `Adds ${full} to the ${where.kind === "button" ? "toolbar" : menuName} when someone loads the game. Delete it with that action.`,
    hook: HOOK_LOAD, hookFilter: null, isEnabled: true, settings: null, source: null,
    content: JSON.stringify([{
      Type: where.place.Type,
      Data: { Label: where.label, ...where.place.Data, Name: `${prefix}_${name}`.replace(/[^\p{L}\p{N}_]+/gu, "_"), UiName: name, Action: full, GmOnly: !players },
    }]),
  }];
}
