// How a simple-create element takes its size from the drag (SetSimpleCreateMode's
// withSizing): "box" (rectangle, corner to corner), "radius" (circle, from its
// center), "fontSize" (text, the dragged height) or "points" (a polygon, a click per
// corner: polygonCreate.js). `true` is the old name for "box";
// anything else places the element at its template size where it was clicked.
export function sizingKind(withSizing) {
  if (withSizing === true) return "box";
  return ["box", "radius", "fontSize", "points"].includes(withSizing) ? withSizing : undefined;
}

export const MIN_BOX = 10;
export const MIN_RADIUS = 5;
// Below this height a text drag counts as a click: the template's font size is kept.
export const MIN_TEXT_HEIGHT = 8;
export const MIN_FONT_SIZE = 6;
