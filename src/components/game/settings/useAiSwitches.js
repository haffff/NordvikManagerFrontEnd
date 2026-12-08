import * as React from "react";
import { ActiveWebHelper as WebHelper, ActiveTransportManager as WebSocketManagerInstance } from "../../../helpers/transport";
import ClientMediator from "../../../ClientMediator";
import UtilityHelper from "../../../helpers/UtilityHelper";
import { useResyncKey } from "../../../helpers/resync";

// The game's two AI switches (game properties, like the other game settings; the server's
// AiSwitches): off unless "true", so AI is opt-in per game.
export const LLMS = "enableLlms";
export const AI_PLAYERS = "enableAiPlayers";
export const GAME_CHANGES = "allowAiGameChanges";
const STATE_KEY = { [LLMS]: "llms", [AI_PLAYERS]: "aiPlayers", [GAME_CHANGES]: "gameChanges" };

const isOn = (props, name) => String(props?.find((p) => p.name === name)?.value ?? "").trim().toLowerCase() === "true";

/**
 * { loaded, llms, aiPlayers, gameChanges, set(name, on) }: the game's AI switches, kept up to date while
 * the game changes them. set() writes one as Settings → Game does (GMs only: the server
 * refuses anyone else).
 */
export const useAiSwitches = () => {
  const gameId = WebHelper.GameId;
  const [state, setState] = React.useState({ loaded: false, llms: false, aiPlayers: false, gameChanges: false });

  const load = React.useCallback(async () => {
    if (!gameId) return undefined;
    const props = (await WebHelper.getAsync("properties/QueryProperties?parentIds=" + gameId)) ?? [];
    setState({ loaded: true, llms: isOn(props, LLMS), aiPlayers: isOn(props, AI_PLAYERS), gameChanges: isOn(props, GAME_CHANGES) });
    return props;
  }, [gameId]);

  // Back after a dropped connection: a switch flipped meanwhile is read again.
  const resyncKey = useResyncKey();

  React.useEffect(() => {
    load();
    // Another GM (or this one in another panel) flips a switch: follow it.
    const key = "aiSwitches" + UtilityHelper.GenerateUUID();
    WebSocketManagerInstance?.Subscribe?.(key, (event) => {
      if (!event?.command?.startsWith("property_")) return;
      const name = event.data?.name;
      if (name === undefined || STATE_KEY[name]) load();
    });
    return () => WebSocketManagerInstance?.Unsubscribe?.(key);
  }, [load, resyncKey]);

  const set = React.useCallback(async (name, on) => {
    const value = on ? "true" : "false";
    setState((prev) => ({ ...prev, [STATE_KEY[name]]: on }));
    // Fresh ids: the property may exist from an earlier session.
    const props = (await WebHelper.getAsync("properties/QueryProperties?parentIds=" + gameId)) ?? [];
    const existing = props.find((p) => p.name === name);
    if (existing)
      await ClientMediator.sendCommandAsync("properties", "UpdateBulk", { properties: [{ ...existing, value }] });
    else
      WebSocketManagerInstance.Send({ command: "property_add", data: { name, value, parentId: gameId, EntityName: "GameModel" } });
  }, [gameId]);

  return { ...state, set };
};

export default useAiSwitches;
