import { ActiveTransportManager as WebSocketManagerInstance } from "../../../../../helpers/transport";
import { glowTokensIn } from "../../../Helpers/areaGlow";
import { isTouchEvent } from "../../../Helpers/touchGestures";

/** Measuring is the left button's, or a finger's (a touch event has no button). */
export const isMeasurePress = (e) => isTouchEvent(e) || e?.button === 0;

/**
 * Ends the measurement under way, if any: its shapes go (for the others too), unless
 * measurements stay visible. One whose shapes are still being made won't appear.
 */
export function endMeasure(canvas, battleMapId) {
  canvas.measureRun = (canvas.measureRun ?? 0) + 1;
  const shapes = [canvas.previewArrow, canvas.previewMeasure].filter(Boolean);
  // mouse:move stops updating them and the next press starts a fresh measurement.
  canvas.previewArrow = undefined;
  canvas.previewMeasure = undefined;
  if (!shapes.length) return;

  if (!canvas.measure?.dissappearAfter) {
    if (canvas.measure?.visibleToOthers) {
      WebSocketManagerInstance.Send({
        command: "preview_end",
        battleMapId,
        data: shapes.map(({ previewId, playerId }) => ({ previewId, playerId })),
      });
    }
    shapes.forEach((shape) => canvas.remove(shape));
  }
  // The tokens it lit up go back to how they were.
  glowTokensIn(canvas, null, "", "beforeMeasureShadow");
}
