import * as React from "react";
import { MenuContent, MenuContextTrigger, MenuRoot } from "../../../ui/menu";
import AddonMenuItems from "./AddonMenuItems";
import { getMenuItems, setMenuContext, subscribeMenuItems } from "./menuItemsStore";

const NO_ITEMS = Object.freeze([]);

/**
 * A right-click menu made only of addon items (Add Menu Item steps) for the menu
 * location viewId, on a row that has no menu of its own (a turn order entry, a player,
 * a chat message, ...). Without any such item the row is returned as it is, so the
 * browser's own menu still opens.
 *
 * context: the variables the item's action gets, e.g. { entryId }, or a function
 * returning them (read when the menu opens, so it's never stale).
 * asChild: the row itself becomes the trigger (it must take a ref and props, e.g. a
 * Chakra component). Needed where a wrapping element isn't allowed, like a table row;
 * otherwise the row is wrapped in an element with display: contents.
 */
export const AddonContextMenu = ({ viewId, context, asChild = false, disabled = false, children }) => {
  const items = React.useSyncExternalStore(
    subscribeMenuItems,
    () => (viewId ? getMenuItems(viewId) : NO_ITEMS)
  );

  if (disabled || !viewId || items.length === 0) return children;

  return (
    <MenuRoot
      onOpenChange={(d) => {
        if (d.open) setMenuContext(viewId, (typeof context === "function" ? context() : context) ?? {});
      }}
    >
      {asChild
        ? <MenuContextTrigger asChild>{children}</MenuContextTrigger>
        : <MenuContextTrigger display="contents">{children}</MenuContextTrigger>}
      <MenuContent>
        <AddonMenuItems viewId={viewId} separator={false} />
      </MenuContent>
    </MenuRoot>
  );
};

export default AddonContextMenu;
