import * as React from "react";
import Subscribable from "../uiComponents/base/Subscribable";
import ClientMediator from "../../ClientMediator";
import { ActiveTransportManager } from "../../helpers/transport";
import { REQUEST_CLOSED, noticeCantPick } from "./actionNotices";
import { useClosableRequests } from "./TargetPickingManager";

/**
 * Answers the server's request_point (the RequestPoint action step): the player points at
 * a place on the battle map they are looking at (BMService.SetPickPointMode), and the
 * point — or { cancelled: true } — goes back as input_value. Always mounted (Game.js).
 *
 * Like handleTargetRequest: returns { close } while pointing (request_closed ends it without
 * an answer), and tells the player (notify) when pointing can't start.
 */
export function handlePointRequest(resp, { current, opened, setMode, cancel, send, notify }) {
  const answer = (data) => send({ command: "input_value", inputToken: resp.inputToken, data });
  const request = resp.data ?? {};
  // The server checks the point is on the map it asked about: point on a battle map showing
  // it, the one in focus if it does (with two open, focus may be on the other one).
  const focused = current();
  const where = !request.mapId || !focused?.mapId || focused.mapId === request.mapId
    ? focused
    : (opened?.() ?? []).find((v) => v.mapId === request.mapId) ?? focused;
  if (!where?.battleMapId || resp.inputToken == null || (request.mapId && where.mapId && where.mapId !== request.mapId)) {
    answer({ cancelled: true });
    if (resp.inputToken != null) notify?.("noMap");
    return null;
  }
  let starting = true;
  let ended = false;
  setMode(where.battleMapId, request, (state) => {
    if (ended) return; // taken back by the server: it isn't waiting for an answer
    ended = true;
    if (starting && !state) notify?.("busy"); // refused before it began: the map was busy
    answer(state?.position ? { ...state.position, mapId: request.mapId ?? where.mapId } : { cancelled: true });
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

export const PointRequestManager = () => {
  const { track, onClosed } = useClosableRequests();
  const onMessage = React.useCallback((resp) => track(resp.inputToken, handlePointRequest(resp, {
    current: () => ClientMediator.sendCommand("Game", "GetCurrentBattleMap"),
    opened: () => (ClientMediator.sendCommand("Game", "GetOpenedBattleMaps") ?? []).map((v) => ({
      battleMapId: v.id,
      mapId: ClientMediator.sendCommand("BattleMap", "GetSelectedMapID", { contextId: v.id }),
    })),
    setMode: (contextId, request, onDone) =>
      ClientMediator.sendCommand("BattleMap", "SetPickPointMode", { contextId, enabled: true, request, onDone }),
    cancel: (contextId) => ClientMediator.sendCommand("BattleMap", "CancelPickPoint", { contextId }),
    send: (message) => ActiveTransportManager.Send(message),
    notify: noticeCantPick,
  })), [track]);

  return (
    <>
      <Subscribable commandPrefix="request_point" onMessage={onMessage} />
      <Subscribable commandPrefix={REQUEST_CLOSED} onMessage={onClosed} />
    </>
  );
};

export default PointRequestManager;
