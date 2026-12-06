import * as React from "react";
import { ActiveWebHelper as WebHelper } from "../../../helpers/transport";
import { isAvailable, useGameHostInfo } from "../../../host/hostInfo";

/**
 * Whether you may connect your own AI app to this game, by the server owner's MCP settings
 * (Application Settings → Server): { enabled, gmOnly, allowed, reason }. Null until known, and on
 * a host without MCP (a game hosted in a browser) or a server too old to say.
 */
export const useMcpAccess = () => {
  const available = isAvailable(useGameHostInfo(), "api/Agent/access");
  const [access, setAccess] = React.useState(null);

  React.useEffect(() => {
    if (!available) return undefined;
    let live = true;
    Promise.resolve()
      .then(() => WebHelper.getAsync("agent/access"))
      .then((value) => live && setAccess(value ?? null))
      .catch(() => live && setAccess(null));
    return () => {
      live = false;
    };
  }, [available]);

  return access;
};

/** MCP is for GMs only on this server and you aren't one: nothing about connecting AI apps shows. */
export const hiddenForYou = (access) => Boolean(access?.enabled && access.gmOnly && !access.allowed);

export default useMcpAccess;
