import { fabric } from "fabric";
import { measureLabel } from "../../../Helpers/measure";
import { sizeLabelAt, sizeLabelStyle } from "../../../Helpers/sizeLabel";

// While an area is dragged out: its size in the map's units (canvas.simpleCreateUnits, from
// loadMapUnits), next to the pointer, looking as Measure's does (sizeLabel.js). Never saved.
const LABEL_FOR = { box: "Rect", radius: "Circle" };

export function showSizeReadout(canvas, kind, from, to, gridSize) {
  const type = LABEL_FOR[kind];
  if (!type || !canvas.simpleCreateUnits || !gridSize) return;
  const text = measureLabel(type, from, to, { gridSize, ...canvas.simpleCreateUnits });
  if (!canvas.sizeReadout) {
    canvas.sizeReadout = new fabric.Text(text, { ...sizeLabelStyle(gridSize), objectCaching: false });
    canvas.add(canvas.sizeReadout);
  }
  canvas.sizeReadout.set({ text, ...sizeLabelAt(to, gridSize) });
}

export function clearSizeReadout(canvas) {
  if (canvas.sizeReadout) canvas.remove(canvas.sizeReadout);
  canvas.sizeReadout = null;
}
