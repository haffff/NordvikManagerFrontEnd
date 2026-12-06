// The size shown next to the pointer while measuring (Measure) and while dragging out an
// area (Draw → Area): one look for both. Bold white with a dark outline, readable on any
// map; sized to the map's grid, so everyone sees a shared measurement's label alike.

const FALLBACK_GRID = 50;

export const sizeLabelFontSize = (gridSize) => Math.max(12, Math.round((gridSize > 0 ? gridSize : FALLBACK_GRID) * 0.4));

export const sizeLabelStyle = (gridSize) => {
  const fontSize = sizeLabelFontSize(gridSize);
  return {
    fontSize,
    fontFamily: "Arial, Helvetica, sans-serif",
    fontWeight: "bold",
    fill: "white",
    stroke: "rgba(0,0,0,0.85)",
    strokeWidth: Math.max(2, fontSize / 6),
    paintFirst: "stroke", // the outline under the letters, not over them
    selectable: false,
    evented: false,
  };
};

/** Where the label goes: just below and right of the pointer. */
export const sizeLabelAt = (point, gridSize) => {
  const gap = sizeLabelFontSize(gridSize) / 2;
  return { left: point.x + gap, top: point.y + gap };
};
