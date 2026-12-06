import { fabric } from "fabric";
import { ActiveTransportManager as WebSocketManagerInstance } from "../../../../../helpers/transport";
import DTOConverter from "../../../DTOConverter";
import { applyAreaUpdate } from "../../../Helpers/buildArea";

// Drawing a polygon with the Area tool (withSizing "points"): each click adds a corner,
// the outline follows the pointer to the next one; a double-click or Enter closes it,
// Backspace takes the last corner back, Esc drops it. Saved like any shape (element_add).

// Two corners closer than this are one (a double-click's two presses).
const SAME_POINT = 3;
const STYLE = ["fill", "stroke", "strokeWidth", "strokeDashArray", "strokeUniform", "opacity"];

export const polygonInProgress = (canvas) => (canvas.polygonPoints?.length ?? 0) > 0;

const styleOf = (element) => Object.fromEntries(STYLE.filter((k) => element?.[k] !== undefined).map((k) => [k, element[k]]));

function showPreview(canvas, floating) {
  const points = floating ? [...canvas.polygonPoints, floating] : [...canvas.polygonPoints];
  if (!canvas.polygonPreview) {
    canvas.polygonPreview = new fabric.Polygon(points, {
      ...styleOf(canvas.simpleCreateElement),
      selectable: false,
      evented: false,
      objectCaching: false,
    });
    canvas.add(canvas.polygonPreview);
  } else {
    applyAreaUpdate(canvas.polygonPreview, { points });
  }
  canvas.requestRenderAll();
}

export function addPolygonPoint(canvas, point) {
  canvas.polygonPoints = [...(canvas.polygonPoints ?? []), { x: point.x, y: point.y }];
  showPreview(canvas, point);
}

export function movePolygonPointer(canvas, point) {
  if (polygonInProgress(canvas)) showPreview(canvas, point);
}

export function undoPolygonPoint(canvas) {
  if (!polygonInProgress(canvas)) return;
  canvas.polygonPoints = canvas.polygonPoints.slice(0, -1);
  if (canvas.polygonPoints.length === 0) cancelPolygon(canvas);
  else showPreview(canvas);
}

export function cancelPolygon(canvas) {
  if (canvas.polygonPreview) canvas.remove(canvas.polygonPreview);
  canvas.polygonPreview = null;
  canvas.polygonPoints = [];
  canvas.requestRenderAll?.();
}

/** Closes the polygon and saves it; fewer than three distinct corners is no polygon. */
export function finishPolygon(canvas) {
  const points = [];
  for (const p of canvas.polygonPoints ?? []) {
    const last = points[points.length - 1];
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) > SAME_POINT) points.push(p);
  }
  const element = canvas.simpleCreateElement;
  cancelPolygon(canvas);
  if (points.length < 3 || !element) return false;

  const polygon = new fabric.Polygon(points, styleOf(element));
  polygon.layer = element.layer;
  polygon.mapId = element.mapId;
  if (element.gmOnly) polygon.gmOnly = true;
  WebSocketManagerInstance.Send({ command: "element_add", data: DTOConverter.ConvertToDTO(polygon) });
  return true;
}
