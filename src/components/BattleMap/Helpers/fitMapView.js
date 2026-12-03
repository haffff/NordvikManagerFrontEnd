import { clampZoom } from "./touchGestures";

const MARGIN = 0.96; // a little space around the map

/** The view that shows the whole map, centred; null while a size isn't known. */
export function fitViewport({ width, height }, map) {
  if (!(width > 0 && height > 0 && map?.width > 0 && map?.height > 0)) return null;
  const zoom = clampZoom(Math.min(width / map.width, height / map.height) * MARGIN);
  return [zoom, 0, 0, zoom, (width - map.width * zoom) / 2, (height - map.height * zoom) / 2];
}

/** Shows the whole map. Answers the view it set, or null. */
export function fitMapView(canvas, map) {
  const view = canvas && fitViewport({ width: canvas.getWidth(), height: canvas.getHeight() }, map);
  if (!view) return null;
  canvas.setViewportTransform([...view]);
  canvas.requestRenderAll();
  return view;
}

/** Whether the canvas still shows the view fitMapView set: nobody moved it since. */
export const isView = (canvas, view) => Boolean(view) && view.every((v, i) => v === canvas.viewportTransform[i]);
