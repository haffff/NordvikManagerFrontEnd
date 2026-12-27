import { describe, it, expect } from "vitest";
import {
  actionsFrom, commandNames, filterTemplates, missingFor, stepNotices, templateSource, templateSources, templateStarts,
} from "./templates";
import { readSettings, settingProblem, settingValue, withValues } from "./actionSettings";

const template = (over = {}) => ({
  key: "area", name: "Area damage", category: "combat", description: "Tokens lose hit points.", from: "builtin",
  settings: '[{"key":"dice","type":"dice","default":"8d6"},{"key":"radius","type":"number","default":"4","min":1}]',
  start: ["mapMenu", "chatCommand"], command: "fireball", hook: 0, forPlayers: false,
  content: '[{"Type":"RollDice","Data":{"DiceString":"%dice%"}}]', ...over,
});

describe("listing templates", () => {
  const list = [
    template(),
    template({ key: "song", name: "Play a sound", category: "sound", description: "", from: "mine" }),
    template({ key: "breath", name: "Dragon breath", from: "addon", addonKey: "dnd5e", addonName: "D&D 5e" }),
  ];
  const names = (filters) => filterTemplates(list, filters).map((t) => t.key);

  it("searches name, description, category and where it is from", () => {
    expect(names({})).toEqual(["area", "song", "breath"]);
    expect(names({ search: "hit points" })).toEqual(["area", "breath"]);
    expect(names({ search: "D&D dragon" })).toEqual(["breath"]);
    expect(names({ category: "sound" })).toEqual(["song"]);
    expect(names({ from: "addon:dnd5e" })).toEqual(["breath"]);
    expect(names({ from: "mine", category: "combat" })).toEqual([]);
  });

  it("offers the places there are, mine first", () => {
    expect(templateSources(list)).toEqual([
      { key: "mine", name: "My templates" }, { key: "builtin", name: "Built in" }, { key: "addon:dnd5e", name: "D&D 5e" }]);
    // The server knows an addon's template by this (ActionSource).
    expect(list.map(templateSource)).toEqual(["builtin:area", "mine:song", "addon:dnd5e/breath"]);
  });

  it("knows how a template can start, whatever a newer server adds", () => {
    expect(templateStarts(template({ start: ["telepathy", "toolbar"] }))).toEqual(["toolbar"]);
    expect(templateStarts(template({ start: ["telepathy"] }))).toEqual(["manual"]);
  });
});

describe("what a GM should know first", () => {
  const inIf = (step) => [{ Type: "If", Data: { Then: [step] } }];

  it("names outside connections, rights, deletes, client commands and scripts, inside blocks too", () => {
    expect(stepNotices(inIf({ Type: "SendRequest", Data: {} }))).toEqual(["Connects to the internet"]);
    expect(stepNotices([{ Type: "SetPermission", Data: {} }])).toEqual(["Changes what players may see or do"]);
    expect(stepNotices([{ Type: "Card", Data: { Operation: "Delete" } }, { Type: "Card", Data: { Operation: "Delete" } }])).toEqual(["Deletes things: Card"]);
    expect(stepNotices([{ Type: "ClientCommand", Data: {} }])).toEqual(["Runs commands in the apps of players"]);
    expect(stepNotices([{ Type: "RunScript", Data: { Script: "game.step('Map', {})" } }])).toEqual(["Has a script that can change the game"]);
  });

  // The server reads field names without case and trims values; a script needn't write "game.".
  it("isn't fooled by how a step is written", () => {
    expect(stepNotices([{ Type: "Card", Data: { operation: " delete " } }])).toEqual(["Deletes things: Card"]);
    expect(stepNotices([{ type: "Card", data: { OPERATION: "%how%" } }])).toEqual(["May delete things: Card"]);
    for (const Data of [{ script: "const g = game; g.step('Map', {})" }, { Script: "with (globalThis) {}" }, { Script: "return {};", Include: "shared.js" }]) {
      expect(stepNotices([{ Type: "RunScript", Data }])).toEqual(["Has a script that can change the game"]);
    }
  });

  it("says nothing about ordinary steps", () => {
    expect(stepNotices([
      { Type: "RollDice", Data: {} }, { Type: "Property", Data: { Operation: "Delete" } }, { Type: "RunScript", Data: { Script: "return { a: 1 };" } },
    ])).toEqual([]);
  });

  it("finds steps and called actions that aren't here", () => {
    const steps = [
      ...inIf({ Type: "ExecuteAction", Data: { Value: "dnd5e/attack" } }),
      { Type: "ExecuteAction", Data: { Value: "%which%" } },
      { Type: "SetVariable", Data: { Value: "not an action" } },
      { Type: "RollDice", Data: { FollowUpActionName: "combat/hit" } },
      { Type: "NewStep", Data: {} },
    ];
    expect(missingFor(steps, { stepTypes: ["If", "ExecuteAction", "RollDice", "SetVariable"], actionNames: ["combat/hit"] }))
      .toEqual({ steps: ["NewStep"], actions: ["dnd5e/attack"] });
    expect(missingFor(steps, { stepTypes: null, actionNames: ["x/hit", "dnd5e/attack"] })).toEqual({ steps: [], actions: ["combat/hit"] });
  });
});

describe("actionsFrom", () => {
  const filled = { prefix: "my", name: "Fire ball", values: { dice: "10d6" }, start: "mapMenu", command: "", players: false };

  it("makes the action, and one that puts it in the menu for GMs", () => {
    const [main, placing] = actionsFrom(template(), filled);

    expect(main).toMatchObject({ prefix: "my", name: "Fire ball", hook: 0, isEnabled: true, source: "builtin:area" });
    expect(main.genericPermission).toBeUndefined();
    expect(readSettings(main.settings).map(settingValue)).toEqual(["10d6", "4"]);
    expect(placing).toMatchObject({ prefix: "my", name: "Fire ball (menu)", hook: 5, isEnabled: true });
    expect(JSON.parse(placing.content)).toMatchObject([{
      Type: "AddMenuItem", Data: { Location: "battlemap", Action: "my/Fire ball", UiName: "Fire ball", Name: "my_Fire_ball", GmOnly: true },
    }]);
  });

  it("lets players in when asked, in the Game menu they see", () => {
    const [main, placing] = actionsFrom(template(), { ...filled, start: "toolbar", players: true });
    expect(main.genericPermission).toBe(2);
    expect(placing.name).toBe("Fire ball (menu)");
    expect(JSON.parse(placing.content)[0]).toMatchObject({
      Type: "AddMenuItem", Data: { Location: "game", SubMenuId: "game_actions", SubMenuName: "Actions", GmOnly: false },
    });
  });

  // The top bar stays short: a GM's toolbar action goes under Addons → Actions, unless asked for a button.
  it("puts a toolbar start in the Addons menu for GMs, or a button of its own", () => {
    const [, menu] = actionsFrom(template(), { ...filled, start: "toolbar" });
    expect(JSON.parse(menu.content)[0]).toMatchObject({ Type: "AddMenuItem", Data: { Location: "addons", SubMenuId: "addons_actions", GmOnly: true } });
    expect(menu.description).toContain("Addons → Actions");

    const [, button] = actionsFrom(template(), { ...filled, start: "toolbar", toolbarPlace: "button" });
    expect(button.name).toBe("Fire ball (button)");
    expect(JSON.parse(button.content)[0]).toMatchObject({ Type: "AddToolbarButton", Data: { Action: "my/Fire ball" } });
  });

  // Nothing checks who types a chat command, so an action for GMs does.
  it("a chat command for GMs checks who typed it", () => {
    const made = actionsFrom(template(), { ...filled, start: "chatCommand", command: "/Fire, burn" });
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ hook: 19, hookFilter: "fire, burn" });
    expect(JSON.parse(made[0].content).map((s) => s.Type)).toEqual(["RequirePermission", "RollDice"]);

    const [open] = actionsFrom(template(), { ...filled, start: "chatCommand", command: "fire", players: true });
    expect(JSON.parse(open.content).map((s) => s.Type)).toEqual(["RollDice"]);
  });

  it("an event uses the template's hook", () => {
    const made = actionsFrom(template({ hook: 5, settings: null }), { ...filled, start: "event" });
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ hook: 5, hookFilter: null, settings: null });
  });

  // The form hides the question for an event, but keeps what was chosen for another start.
  it("an event doesn't let players run it", () => {
    const [main] = actionsFrom(template({ hook: 5 }), { ...filled, start: "event", players: true });
    expect(main.genericPermission).toBeUndefined();
  });

  it("names in any alphabet get their own menu item", () => {
    const item = (name) => JSON.parse(actionsFrom(template(), { ...filled, name })[1].content)[0].Data.Name;
    expect([item("Огонь"), item("Лёд")]).toEqual(["my_Огонь", "my_Лёд"]);
  });

  it("commandNames reads what was typed", () => expect(commandNames(" /A,b  c ")).toEqual(["a", "b", "c"]));
});

describe("settings", () => {
  it("are read from text or a list, and never break on anything else", () => {
    expect(readSettings('[{"key":"a"},null,{"label":"x"}]')).toEqual([{ key: "a" }]);
    for (const bad of [null, "", "{", "{}", 3]) expect(readSettings(bad)).toEqual([]);
  });

  it("a cleared value stays cleared", () => {
    const [cleared] = readSettings(withValues('[{"key":"a","default":"x"}]', { a: "" }));
    expect(settingValue(cleared)).toBe("");
  });

  it("say what is wrong with a value", () => {
    expect(settingProblem({ type: "number", min: 1, max: 5 }, "0")).toMatch(/At least 1/);
    expect(settingProblem({ type: "number", max: 5 }, "6")).toMatch(/At most 5/);
    expect(settingProblem({ type: "number" }, "x")).toMatch(/number/);
    expect(settingProblem({ type: "number", min: 1 }, "")).toBeNull();
    expect(settingProblem({ type: "color" }, "#12")).toMatch(/colour/);
    expect(settingProblem({ type: "color" }, "#e94560")).toBeNull();
    expect(settingProblem({ type: "sound", required: true }, "")).toMatch(/Fill/);
    expect(settingProblem({ type: "longText" }, "x".repeat(10_001))).toMatch(/At most 10,000/);
    expect(settingProblem({ type: "longText" }, "x".repeat(10_000))).toBeNull();
  });
});
