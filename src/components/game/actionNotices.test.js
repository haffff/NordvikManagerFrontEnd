import { describe, it, expect, vi } from "vitest";

vi.mock("../ui/toaster", () => ({ toaster: { create: vi.fn() } }));
vi.mock("../uiComponents/base/Subscribable", () => ({ default: () => null }));

import { requestClosedText, actionEndedToast } from "./actionNotices";

// What the player reads when a question is taken back, or an action they started ends early.
describe("requestClosedText", () => {
  it.each([
    ["stopped", /stopped/],
    ["answered", /answered it for you/],
    ["timeout", /time to answer ran out/],
    [undefined, /time to answer ran out/],
  ])("says why for %s", (reason, text) => {
    expect(requestClosedText(reason)).toMatch(text);
  });
});

describe("actionEndedToast", () => {
  it("names each outcome and shows the server's words", () => {
    expect(actionEndedToast({ outcome: "notFound", message: "m" })).toMatchObject({ title: "Action not available", description: "m", type: "warning" });
    expect(actionEndedToast({ outcome: "stopped", message: "m" })).toMatchObject({ title: "Action stopped", type: "info" });
    expect(actionEndedToast({ outcome: "failed", message: "m" })).toMatchObject({ title: "Action didn't finish", type: "warning" });
  });
});
