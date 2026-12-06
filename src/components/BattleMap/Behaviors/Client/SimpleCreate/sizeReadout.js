import { fabric } from "fabric";
import { measureLabel } from "../../../Helpers/measure";

// While an area is dragged out: its size in the map's units (canvas.simpleCreateUnits, from
// loadMapUnits), next to the pointer, as the Measure tools show it. Never saved.
const LABEL_FOR = { box: "Rect", radius: "Circle" };

export function showSizeReadout(canvas, kind, from, to, gridSize) {
  const type = LABEL_FOR[kind];
  if (!type || !canvas.simpleCreateUnits || !gridSize) return;
  const zoom = canvas.getZoom?.() || 1;
  const text = measureLabel(type, from, to, { gridSize, ...canvas.simpleCreateUnits });
  if (!canvas.sizeReadout) {
    canvas.sizeReadout = new fabric.Text(text, {
      fill: "white", stroke: "black", strokeWidth: 0.5, fontWeight: "bold",
      selectable: false, evented: false, objectCaching: false,
    });
    canvas.add(canvas.sizeReadout);
  }
  canvas.sizeReadout.set({ text, left: to.x + 12 / zoom, top: to.y + 12 / zoom, fontSize: 16 / zoom });
}

export function clearSizeReadout(canvas) {
  if (canvas.sizeReadout) canvas.remove(canvas.sizeReadout);
  canvas.sizeReadout = null;
}
