import { polygonInProgress } from "./polygonCreate";

// Alt held while pressing a drawing in a Draw tool, or a polygon being drawn: draw over it
// instead of grabbing it.
// Runs before fabric picks the press up; OnMouseUpSimpleCreate gives the drawing back.
export class OnMouseDownBeforeSimpleCreateClientBehavior {
  Handle(opt, canvas) {
    if (!canvas.simpleCreateMode || !opt.target?.selectable) return;
    if (!opt?.e?.altKey && !polygonInProgress(canvas)) return;
    canvas.discardActiveObject();
    canvas.simpleCreateAltTarget = opt.target;
    opt.target.selectable = false;
  }
}
