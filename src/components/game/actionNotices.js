import * as React from "react";
import Subscribable from "../uiComponents/base/Subscribable";
import { toaster } from "../ui/toaster";

// What the player is told while an action they wait on asks them something or ends early.
// The server takes a question back with request_closed { reason } (the action stopped
// waiting: "timeout" or "stopped", or someone answered for them: "answered"), and tells the player who started an action that it
// didn't run or didn't finish with action_ended { action, outcome, message }.

export const REQUEST_CLOSED = "request_closed";

export function requestClosedText(reason) {
  if (reason === "stopped") return "The action that asked was stopped.";
  if (reason === "answered") return "Someone running the game answered it for you.";
  return "The time to answer ran out, so the action went on without your answer.";
}

export function noticeRequestClosed(reason) {
  toaster.create({ title: "Question withdrawn", description: requestClosedText(reason), type: "info", duration: 6000 });
}

// The client couldn't show a pick the server asked for; the action gets "cancelled".
export const CANT_PICK = {
  noMap: "An action asked you to pick on a battle map, but none is open. Open the map and run it again.",
  busy: "An action asked you to pick on the battle map while it was busy with another pick or tool. Finish that and run it again.",
};

export function noticeCantPick(why) {
  toaster.create({ title: "Couldn't ask you", description: CANT_PICK[why] ?? CANT_PICK.busy, type: "warning", duration: 8000 });
}

export function actionEndedToast(data) {
  const outcome = data?.outcome;
  return {
    title: outcome === "notFound" ? "Action not available" : outcome === "stopped" ? "Action stopped" : "Action didn't finish",
    description: data?.message ?? "",
    type: outcome === "stopped" ? "info" : "warning",
    duration: 8000,
  };
}

// Always mounted (Game.js): toasts action_ended.
export const ActionEndedNotice = () => {
  const onMessage = React.useCallback((resp) => {
    if (resp?.command === "action_ended") toaster.create(actionEndedToast(resp.data));
  }, []);
  return <Subscribable commandPrefix="action_ended" onMessage={onMessage} />;
};
