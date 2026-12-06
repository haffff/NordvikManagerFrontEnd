// Alt held while pressing a drawing in a Draw tool: draw over it instead of grabbing it.
// Runs before fabric picks the press up; OnMouseUpSimpleCreate gives the drawing back.
export class OnMouseDownBeforeSimpleCreateClientBehavior {
  Handle(opt, canvas) {
    if (!canvas.simpleCreateMode || !opt?.e?.altKey || !opt.target?.selectable) return;
    canvas.discardActiveObject();
    canvas.simpleCreateAltTarget = opt.target;
    opt.target.selectable = false;
  }
}
