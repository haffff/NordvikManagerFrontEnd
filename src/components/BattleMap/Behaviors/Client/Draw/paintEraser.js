import { fabric } from "fabric";
import { inGroup, sendRemove } from "../../../Helpers/mapUndo";
import { PERM } from "../../../Helpers/permissionBits";
import { isLayerHidden } from "../../../Helpers/LayerTargeting";

// Paint's eraser (Tools → Paint → Erase): dragging over a paint stroke removes it, whole
// strokes at a time, for everyone (element_remove). Only freehand strokes on the layer you
// paint on that you may remove; never tokens, other drawings or sketches (Sketch has its own
// Undo and Clean).

// How near the pointer must come to a stroke's line, in screen pixels.
export const ERASER_REACH = 8;

const distanceToSegment = (px, py, a, b) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / lengthSq));
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
};

/**
 * Whether a point on the map is on a stroke (a fabric Path): within `reach` map pixels of its
 * line, its own width included. Follows the stroke's move, scale and rotation.
 */
export function strokeHit(stroke, point, reach) {
  const commands = stroke?.path;
  if (!Array.isArray(commands) || commands.length === 0) return false;
  const local = fabric.util.transformPoint(
    new fabric.Point(point.x, point.y),
    fabric.util.invertTransform(stroke.calcTransformMatrix())
  );
  // The path's own coordinates are offset from its center by pathOffset.
  const x = local.x + (stroke.pathOffset?.x ?? 0);
  const y = local.y + (stroke.pathOffset?.y ?? 0);
  const scale = Math.max(Math.abs(stroke.scaleX || 1), Math.abs(stroke.scaleY || 1));
  const near = (stroke.strokeWidth || 1) / 2 + reach / scale;

  let previous = null;
  for (const command of commands) {
    // Each command ends at its last two numbers (M, L, Q, C); Z has none.
    if (!Array.isArray(command) || command.length < 3) continue;
    const end = { x: command[command.length - 2], y: command[command.length - 1] };
    const from = command[0] === "M" || command[0] === "m" || !previous ? end : previous;
    if (distanceToSegment(x, y, from, end) <= near) return true;
    previous = end;
  }
  return false;
}

/** A saved paint stroke on the layer being painted on, that this player may remove. */
export const isErasable = (object, canvas) =>
  Boolean(object)
  && object.type === "path"
  && Boolean(object.id)
  && !object.previewId
  && !object.isToken
  && !object.isTokenUI
  && (canvas.selectedLayer === undefined || object.layer === canvas.selectedLayer)
  && ((object.permission ?? 0) & PERM.REMOVE) === PERM.REMOVE
  && !isLayerHidden(canvas, object);

/**
 * Removes every stroke under the pointer (map coordinates); each is asked for once. What one
 * press erases (group: its key) is undone at once.
 */
export function eraseAt(canvas, point, { mapId, group } = {}) {
  const reach = ERASER_REACH / (canvas.getZoom?.() || 1);
  canvas.erasedIds = canvas.erasedIds ?? new Set();
  let erased = 0;
  for (const object of canvas.getObjects()) {
    if (canvas.erasedIds.has(object.id) || !isErasable(object, canvas)) continue;
    if (!strokeHit(object, point, reach)) continue;
    canvas.erasedIds.add(object.id);
    inGroup(group, () => sendRemove(object, mapId));
    erased++;
  }
  return erased;
}
