import { endMeasure, isMeasurePress } from "./endMeasure";

export class OnMouseUpMeasureEndsClientBehavior {
  Handle(opt, canvas, map, battleMapId) {
    if (!canvas.measureMode || !canvas.measure || !isMeasurePress(opt.e)) return;
    endMeasure(canvas, battleMapId);
  }
}
