import * as React from "react";
import Subscribable from "../uiComponents/base/Subscribable";
import ClientMediator from "../../ClientMediator";
import { ActiveTransportManager } from "../../helpers/transport";
import { REQUEST_CLOSED, noticeCantPick, noticeRequestClosed } from "./actionNotices";

/**
 * Answers the server's request_targets (the RequestTargets action step): the player picks
 * tokens (or, with target "element", any elements) on the battle map they are looking at (BMService.SetPickTargetsMode), and the
 * picked ids — or { cancelled: true } — go back as input_value. Always mounted (Game.js).
 *
 * Returns { close } while the player is picking: request_closed (the action stopped waiting)
 * ends the picking without an answer. When picking can't start (no battle map, or the map is
 * busy with another pick or tool) the answer is cancelled and the player is told why (notify).
 */
export function handleTargetRequest(resp, { current, setMode, cancel, send, notify }) {
  const answer = (data) => send({ command: "input_value", inputToken: resp.inputToken, data });
  const where = current();
  if (!where?.battleMapId || resp.inputToken == null) {
    answer({ cancelled: true });
    if (resp.inputToken != null) notify?.("noMap");
    return null;
  }
  const { message = "", target = "token", min = 1, max = 1, candidates = null } = resp.data ?? {};
  let starting = true;
  let ended = false;
  setMode(where.battleMapId, { message, target, min, max, candidates }, (state) => {
    if (ended) return; // taken back by the server: it isn't waiting for an answer
    ended = true;
    if (starting && !state) notify?.("busy"); // refused before it began: the map was busy
    answer(state ? state.picked : { cancelled: true });
  });
  starting = false;
  if (ended) return null;
  return {
    isEnded: () => ended,
    close: () => {
      if (ended) return false;
      ended = true;
      cancel?.(where.battleMapId);
      return true;
    },
  };
}

// The open requests by input token; request_closed ends one. Shared by the map pickers.
// ask(resp, start) starts one: start() is handleTargetRequest/handlePointRequest. The same
// question again (resent after a reconnect) while the player is still answering it is ignored:
// starting it again would find the map busy and cancel the answer they're giving.
export function useClosableRequests() {
  const open = React.useRef(new Map());
  const ask = React.useCallback((resp, start) => {
    for (const [key, other] of open.current) if (other.isEnded()) open.current.delete(key); // answered meanwhile
    if (resp?.inputToken != null && open.current.has(resp.inputToken)) return;
    const request = start();
    if (request) open.current.set(resp.inputToken, request);
  }, []);
  const onClosed = React.useCallback((resp) => {
    const request = open.current.get(resp?.inputToken);
    if (!request) return;
    open.current.delete(resp.inputToken);
    if (request.close()) noticeRequestClosed(resp.data?.reason);
  }, []);
  return { ask, onClosed };
}

export const TargetPickingManager = () => {
  const { ask, onClosed } = useClosableRequests();
  const onMessage = React.useCallback((resp) => ask(resp, () => handleTargetRequest(resp, {
    current: () => ClientMediator.sendCommand("Game", "GetCurrentBattleMap"),
    setMode: (contextId, request, onDone) =>
      ClientMediator.sendCommand("BattleMap", "SetPickTargetsMode", { contextId, enabled: true, request, onDone }),
    cancel: (contextId) => ClientMediator.sendCommand("BattleMap", "CancelPickTargets", { contextId }),
    send: (message) => ActiveTransportManager.Send(message),
    notify: noticeCantPick,
  })), [ask]);

  return (
    <>
      <Subscribable commandPrefix="request_targets" onMessage={onMessage} />
      <Subscribable commandPrefix={REQUEST_CLOSED} onMessage={onClosed} />
    </>
  );
};

export default TargetPickingManager;
