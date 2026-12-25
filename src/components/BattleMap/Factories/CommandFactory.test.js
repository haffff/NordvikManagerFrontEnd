import { vi, describe, it, expect } from "vitest";

vi.mock("../../../ClientMediator", () => ({ default: { sendCommand: vi.fn() } }));

import ClientMediator from "../../../ClientMediator";
import CommandFactory from "./CommandFactory";

// A "/command" may start an action: it works on the map the player is looking at.
describe("CreateChatSendCommand", () => {
  it("says which battle map is open, for commands only", () => {
    ClientMediator.sendCommand.mockReturnValue({ battleMapId: "bm-1", mapId: "map-1" });
    expect(CommandFactory.CreateChatSendCommand("/storm 3")).toEqual({ command: "chat_push", data: "/storm 3", battleMapId: "bm-1" });
    expect(CommandFactory.CreateChatSendCommand("hello")).toEqual({ command: "chat_push", data: "hello" });
  });

  it("adds nothing when none is open", () => {
    ClientMediator.sendCommand.mockReturnValue(undefined);
    expect(CommandFactory.CreateChatSendCommand("/storm")).toEqual({ command: "chat_push", data: "/storm" });
  });
});
