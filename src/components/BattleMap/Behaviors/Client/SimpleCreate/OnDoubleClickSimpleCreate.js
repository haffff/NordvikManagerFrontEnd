import { finishPolygon, polygonInProgress } from "./polygonCreate";

// A double-click closes the polygon being drawn (Area tool, Polygon).
export class OnDoubleClickSimpleCreateClientBehavior {
  Handle(opt, canvas) {
    if (canvas.simpleCreateMode && polygonInProgress(canvas)) finishPolygon(canvas);
  }
}
