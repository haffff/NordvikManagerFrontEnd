import { describe, it, expect, vi } from "vitest";

vi.mock("../../ClientMediator", () => ({ default: { sendCommand: vi.fn() } }));
vi.mock("../../helpers/transport", () => ({ ActiveTransportManager: { Send: vi.fn() } }));
vi.mock("../uiComponents/base/Subscribable", () => ({ default: () => null }));

import { renderHook } from "@testing-library/react";
import { handleTargetRequest, useClosableRequests } from "./TargetPickingManager";
vi.mock("./actionNotices", () => ({ REQUEST_CLOSED: "request_closed", noticeCantPick: vi.fn(), noticeRequestClosed: vi.fn() }));
import { noticeRequestClosed } from "./actionNotices";

// The server's request_targets (RequestTargets step): the player picks on the battle map
// they are looking at, and the picked ids — or { cancelled: true } — go back as input_value.
describe("handleTargetRequest", () => {
  const request = { inputToken: "tok", data: { message: "Bless whom?", min: 1, max: 3, candidates: ["a", "b"] } };

  it("starts picking on the current battle map and answers with the picked ids", () => {
    const send = vi.fn();
    let onDone;
    const setMode = vi.fn((battleMapId, req, done) => { onDone = done; });

    handleTargetRequest(request, { current: () => ({ battleMapId: "bm" }), setMode, send });

    expect(setMode).toHaveBeenCalledWith("bm", { message: "Bless whom?", target: "token", min: 1, max: 3, candidates: ["a", "b"] }, expect.any(Function));
    onDone({ picked: ["b", "a"] });
    expect(send).toHaveBeenCalledWith({ command: "input_value", inputToken: "tok", data: ["b", "a"] });
  });

  it("passes on what may be picked (Target element)", () => {
    const setMode = vi.fn();
    handleTargetRequest({ inputToken: "tok", data: { target: "element", min: 1, max: 1 } }, { current: () => ({ battleMapId: "bm" }), setMode, send: vi.fn() });

    expect(setMode.mock.calls[0][1]).toMatchObject({ target: "element" });
  });

  it("answers cancelled when the player cancels", () => {
    const send = vi.fn();
    handleTargetRequest(request, { current: () => ({ battleMapId: "bm" }), setMode: (_, __, done) => done(null), send });

    expect(send).toHaveBeenCalledWith({ command: "input_value", inputToken: "tok", data: { cancelled: true } });
  });

  it("answers cancelled when no battle map is open", () => {
    const send = vi.fn();
    handleTargetRequest(request, { current: () => undefined, setMode: vi.fn(), send });

    expect(send).toHaveBeenCalledWith({ command: "input_value", inputToken: "tok", data: { cancelled: true } });
  });
});

// The player is told when picking can't start, and a pick the server takes back
// (request_closed) ends without an answer.
describe("handleTargetRequest notices and closing", () => {
  const request = { inputToken: "tok", data: { message: "Bless whom?" } };
  const at = { current: () => ({ battleMapId: "bm" }) };

  it("says no battle map is open", () => {
    const notify = vi.fn();
    handleTargetRequest(request, { current: () => undefined, setMode: vi.fn(), send: vi.fn(), notify });
    expect(notify).toHaveBeenCalledWith("noMap");
  });

  it("says the map was busy when picking is refused before it starts", () => {
    const notify = vi.fn();
    const send = vi.fn();
    const result = handleTargetRequest(request, { ...at, setMode: (_, __, done) => done(null), send, notify });

    expect(notify).toHaveBeenCalledWith("busy");
    expect(send).toHaveBeenCalledWith({ command: "input_value", inputToken: "tok", data: { cancelled: true } });
    expect(result).toBeNull();
  });

  it("doesn't call a later cancel by the player busy", () => {
    const notify = vi.fn();
    let onDone;
    handleTargetRequest(request, { ...at, setMode: (_, __, done) => { onDone = done; }, send: vi.fn(), notify });
    onDone(null);
    expect(notify).not.toHaveBeenCalled();
  });

  it("close() ends picking on its map and sends no answer", () => {
    const send = vi.fn();
    const cancel = vi.fn();
    let onDone;
    const result = handleTargetRequest(request, { ...at, setMode: (_, __, done) => { onDone = done; }, cancel, send });

    expect(result.close()).toBe(true);
    onDone(null); // the map ends its mode on cancel
    expect(cancel).toHaveBeenCalledWith("bm");
    expect(send).not.toHaveBeenCalled();
    expect(result.close()).toBe(false);
  });

  it("close() after the player answered does nothing", () => {
    const cancel = vi.fn();
    let onDone;
    const result = handleTargetRequest(request, { ...at, setMode: (_, __, done) => { onDone = done; }, cancel, send: vi.fn() });
    onDone({ picked: ["a"] });

    expect(result.close()).toBe(false);
    expect(cancel).not.toHaveBeenCalled();
  });
});

// Which picks are open: the same question again while it's being answered is ignored, and
// request_closed ends the one it names (once) and says why.
describe("useClosableRequests", () => {
  const open = () => { let ended = false; return { isEnded: () => ended, close: vi.fn(() => { if (ended) return false; ended = true; return true; }) }; };

  it("ignores the same question while it is being answered", () => {
    const { result } = renderHook(() => useClosableRequests());
    const start = vi.fn(open);

    result.current.ask({ inputToken: "tok" }, start);
    result.current.ask({ inputToken: "tok" }, start);

    expect(start).toHaveBeenCalledTimes(1);
  });

  it("closes the question named by request_closed and says why", () => {
    noticeRequestClosed.mockClear();
    const { result } = renderHook(() => useClosableRequests());
    const request = open();
    result.current.ask({ inputToken: "tok" }, () => request);

    result.current.onClosed({ inputToken: "tok", data: { reason: "stopped" } });
    result.current.onClosed({ inputToken: "tok", data: { reason: "stopped" } });
    result.current.onClosed({ inputToken: "other", data: { reason: "timeout" } });

    expect(request.close).toHaveBeenCalledTimes(1);
    expect(noticeRequestClosed).toHaveBeenCalledTimes(1);
    expect(noticeRequestClosed).toHaveBeenCalledWith("stopped");
  });
});
