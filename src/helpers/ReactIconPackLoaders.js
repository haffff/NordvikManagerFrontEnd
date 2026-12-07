import { GenIcon } from "react-icons/lib";
import { ICON_PACKS } from "./iconPacks";

// One loader per react-icons pack: () => Promise<{ GiSkull: Component, ... }>, the same shape
// the pack's own module had, so callers use a pack as they did.
//
// The packs come as data files the build copies (see helpers/iconPacks.js), fetched the first
// time an icon from one is shown and kept; each icon is drawn with react-icons' GenIcon, as the
// pack's own components did.
//
// Shared by TokenManager (a "reactIcon" token part), TokenIconPickerOverlay, DynamicIcon and
// DynamicIconChooser: one table, so the list of packs is only ever updated in one place.

// Where the build put them (vite.config.js defines it; relative to the page, as every build's base is).
const PACKS_PATH = process.env.REACT_APP_ICON_PACKS_PATH || "icon-packs/dev";
const packUrl = (pack) => `${import.meta.env.BASE_URL ?? "/"}${PACKS_PATH}/${pack}.json`;

const loaded = new Map();

const asComponents = (icons) => Object.fromEntries(Object.entries(icons).map(([name, tree]) => {
  const Icon = (props) => GenIcon(tree)(props);
  Icon.displayName = name;
  return [name, Icon];
}));

function loadPack(pack) {
  if (!loaded.has(pack)) {
    const request = fetch(packUrl(pack))
      .then((response) => {
        if (!response.ok) throw new Error(`react-icons/${pack}: ${response.status}`);
        return response.json();
      })
      .then(asComponents);
    // A failed load is tried again next time, not remembered.
    request.catch(() => loaded.delete(pack));
    loaded.set(pack, request);
  }
  return loaded.get(pack);
}

export const ICON_PACK_LOADERS = Object.fromEntries(ICON_PACKS.map((pack) => [pack, () => loadPack(pack)]));

export default ICON_PACK_LOADERS;
