import { vi, describe, it, expect, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../../setupTests";

// Finding a template, filling it in and what comes out; importing and deleting the user's own.

vi.mock("../../../../../helpers/transport", () => ({
  ActiveWebHelper: { getAsync: vi.fn(), postAsync: vi.fn() },
  ActiveTransportManager: { Send: vi.fn(), Subscribe: vi.fn(), Unsubscribe: vi.fn() },
}));
vi.mock("../../../../../helpers/resync", () => ({ useResync: vi.fn() }));
vi.mock("../../../../ui/toaster", () => ({ toaster: { create: vi.fn() } }));
vi.mock("../../../../../ClientMediator", () => ({ default: { on: vi.fn(), sendCommand: vi.fn(), sendCommandAsync: vi.fn(async () => [{ id: "m1", name: "Cave" }]) } }));

import { ActiveWebHelper as WebHelper } from "../../../../../helpers/transport";
import ClientMediator from "../../../../../ClientMediator";
import { toaster } from "../../../../ui/toaster";
import { TemplateBrowser } from "./TemplateBrowser";

const builtIn = {
  key: "scene", name: "Change scene", category: "session", from: "builtin", description: "Shows a map.",
  settings: '[{"key":"sceneMap","label":"Map to show","type":"map"},{"key":"times","label":"Times","type":"number","default":"1","max":3},{"key":"loud","label":"Loud","type":"yesNo","default":"true"}]',
  start: ["toolbar", "chatCommand"], command: "scene", hook: 0, forPlayers: false, content: '[{"Type":"Map","Data":{"Label":"Show it"}}]',
};
const mine = { ...builtIn, id: "t1", key: "own", name: "My own", from: "mine", settings: null, start: ["manual"] };
const addons = {
  ...mine, id: "t2", key: "sync", name: "Sync notes", from: "addon", addonKey: "notes", addonName: "Notes", category: "other",
  addonNetwork: { hosts: ["https://api.example.com"] }, content: '[{"Type":"SendRequest","Data":{}},{"Type":"Future","Data":{}}]',
};

const show = async (props = {}) => {
  const onCreate = vi.fn();
  renderWithProviders(<TemplateBrowser stepDefinitions={[{ value: "Map", name: "Map" }, { value: "SendRequest", name: "Send Request" }]} hooks={[]} actionNames={["my/Taken"]} onCreate={onCreate} {...props} />);
  await screen.findByText("Change scene");
  return onCreate;
};

describe("TemplateBrowser", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    WebHelper.getAsync.mockResolvedValue([builtIn, mine, addons]);
    WebHelper.postAsync.mockResolvedValue({ status: 200, body: { names: ["My own"] } });
  });

  it("filters by search, category and source", async () => {
    await show();
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "addon:notes" } });
    expect(screen.queryByText("Change scene")).toBeNull();
    expect(screen.getByText("Sync notes")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "session" } });
    expect(screen.getByText("No template matches.")).toBeInTheDocument();
  });

  it("creates an action from the filled-in form", async () => {
    const onCreate = await show();
    fireEvent.click(screen.getByText("Change scene"));
    await screen.findByRole("option", { name: "Cave" });
    fireEvent.change(screen.getByLabelText("Map to show"), { target: { value: "m1" } });
    await userEvent.click(screen.getByRole("checkbox", { name: "Loud" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "To the cave" } });
    expect(screen.getByLabelText("Where in the toolbar")).toHaveValue("addons");
    fireEvent.change(screen.getByLabelText("Where in the toolbar"), { target: { value: "button" } });
    fireEvent.click(screen.getByRole("button", { name: "Create action" }));

    const [[main, placing]] = onCreate.mock.calls[0];
    expect(main).toMatchObject({ prefix: "my", name: "To the cave", source: "builtin:scene" });
    expect(JSON.parse(main.settings).map((s) => s.value)).toEqual(["m1", "1", "false"]);
    expect(placing.name).toBe("To the cave (button)");
  });

  it("won't put an action players use where they can't see it", async () => {
    await show();
    fireEvent.click(screen.getByText("Change scene"));
    await userEvent.click(screen.getByRole("checkbox", { name: "Players can use it too" }));
    expect(screen.getByLabelText("Where in the toolbar")).toHaveValue("game");

    fireEvent.change(screen.getByLabelText("Where in the toolbar"), { target: { value: "addons" } });
    expect(screen.getByRole("button", { name: "Create action" })).toBeDisabled();
    expect(screen.getByText(/Players don't see the Addons menu/)).toBeInTheDocument();
  });

  it("won't create with a wrong setting, a taken name or no chat command", async () => {
    await show();
    fireEvent.click(screen.getByText("Change scene"));
    const create = () => screen.getByRole("button", { name: "Create action" });
    expect(create()).toBeEnabled();

    fireEvent.change(screen.getByLabelText("Times"), { target: { value: "9" } });
    expect(create()).toBeDisabled();
    expect(screen.getByText("At most 3.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Times"), { target: { value: "2" } });

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Taken" } });
    expect(create()).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Free" } });

    fireEvent.change(screen.getByLabelText("How it starts"), { target: { value: "chatCommand" } });
    fireEvent.change(screen.getByLabelText("Chat command"), { target: { value: "" } });
    expect(create()).toBeDisabled();
  });

  it("says what a template does outside and what it needs", async () => {
    await show();
    fireEvent.click(screen.getByText("Sync notes"));
    const note = screen.getByRole("note");
    expect(note).toHaveTextContent("Connects to the internet");
    expect(note).toHaveTextContent("api.example.com");
    expect(note).toHaveTextContent("doesn't have: Future");
    expect(screen.getByRole("button", { name: "Create action" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /delete template/i })).toBeNull();
  });

  // They still run (the server's aliases), and are judged by what they are now.
  it("reads replaced step types in their new form", async () => {
    WebHelper.getAsync.mockResolvedValue([{ ...builtIn, content: '[{"Type":"DeleteMap","Data":{}}]' }]);
    await show({ aliases: [{ old: "DeleteMap", new: "Map", set: [{ field: "Operation", value: "Delete" }], rename: [] }] });
    fireEvent.click(screen.getByText("Change scene"));
    expect(screen.getByRole("note")).toHaveTextContent("Deletes things: Map");
    expect(screen.getByRole("note")).not.toHaveTextContent("doesn't have");
    expect(screen.getByRole("button", { name: "Create action" })).toBeEnabled();
  });

  it("imports a file and shows why one is refused", async () => {
    await show();
    const pick = () => fireEvent.change(screen.getByLabelText("Template file"), { target: { files: [new File(['{"key":"own"}'], "own.json")] } });
    pick();
    await waitFor(() => expect(WebHelper.postAsync).toHaveBeenCalledWith("addon/importActionTemplates", { json: '{"key":"own"}' }));
    await waitFor(() => expect(screen.queryByText("Change scene")).toBeNull()); // shows My templates
    expect(screen.getByText("My own")).toBeInTheDocument();

    WebHelper.postAsync.mockResolvedValue({ status: 400, body: { error: "It needs a \"key\"." } });
    pick();
    await waitFor(() => expect(toaster.create).toHaveBeenCalledWith(expect.objectContaining({ type: "error", description: "It needs a \"key\"." })));
  });

  it("deletes only the user's own, after asking", async () => {
    await show();
    fireEvent.click(screen.getByText("My own"));
    fireEvent.click(screen.getByRole("button", { name: /delete template/i }));
    expect(WebHelper.postAsync).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(WebHelper.postAsync).toHaveBeenCalledWith("addon/deleteActionTemplate", { id: "t1" }));
  });

  it("leads to the addons that bring templates", async () => {
    await show();
    fireEvent.click(screen.getByRole("button", { name: "Get more templates" }));
    expect(ClientMediator.sendCommand).toHaveBeenCalledWith("Game", "CreateNewPanel", { type: "AddonsManagePanel", props: { category: "action-templates" } });
  });

  it("offers a retry when the server doesn't answer", async () => {
    WebHelper.getAsync.mockResolvedValueOnce(undefined);
    renderWithProviders(<TemplateBrowser stepDefinitions={[]} hooks={[]} actionNames={[]} onCreate={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Change scene")).toBeInTheDocument();
  });
});
