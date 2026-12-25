// Colours for the action editor, taken from the app theme (helpers/themeColors.js) so
// custom stylesheets restyle the editor too.
import { themeColors } from "../../../../../helpers/themeColors";

export const T = {
  surface: themeColors.background,
  raised: themeColors.surfaceCard,
  hover: themeColors.surfaceHover,
  border: themeColors.border,
  text: themeColors.text,
  muted: themeColors.textMuted,
  faint: themeColors.textSubtle,
  token: themeColors.accentGold,     // %variables% in summaries
  missing: themeColors.accentRed,    // required argument not filled in
  accent: themeColors.accentText,
  selected: themeColors.accent,
};

// The step picker's groups in the order it lists them (the backend's StepCategories), with
// the colour of their chip. A group not listed here (an older server's) comes last, in gray.
const CATEGORIES = {
  "Ask a player": "purple",
  "Chat & dice": "yellow",
  Map: "orange",
  "Turn order": "orange",
  "Cards & data": "teal",
  Properties: "green",
  Sound: "blue",
  Logic: "purple",
  "Screen & menus": "blue",
  Permissions: "red",
  Advanced: "gray",
};
const ORDER = Object.keys(CATEGORIES);

export const categoryColor = (category) => CATEGORIES[category] ?? "gray";

/** Sorts groups: the known ones in their order, then the rest by name. */
export const compareCategories = (a, b) => {
  const place = (c) => (ORDER.includes(c) ? ORDER.indexOf(c) : ORDER.length);
  return place(a) - place(b) || String(a ?? "").localeCompare(String(b ?? ""));
};
