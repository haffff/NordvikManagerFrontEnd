import { ActiveTransportManager as WebSocketManagerInstance } from "../../../../../helpers/transport";
import DTOConverter from "../../../DTOConverter";
import { MIN_BOX, MIN_RADIUS, sizingKind } from "./sizing";
import { clearSizeReadout } from "./sizeReadout";
import { startTextEditing } from "./textCreate";

export class OnMouseUpSimpleCreateClientBehavior {
  Handle(opt, canvas, map, battleMapId) {
    // A drawing Alt drew over (OnMouseDownBeforeSimpleCreate) is grabbable again.
    if (canvas.simpleCreateAltTarget) {
      canvas.simpleCreateAltTarget.selectable = true;
      canvas.simpleCreateAltTarget = null;
    }
    if (
      canvas.simpleCreateMode &&
      canvas.simpleCreateElement &&
      canvas.previewObject
    ) {
      let element = canvas.previewObject;
      const kind = sizingKind(canvas.withSizing);

      // A text is typed where it was placed, and saved once typed (textCreate.js).
      if (kind === "fontSize") {
        canvas.previewObject = null;
        canvas.previewSpawning = false;
        canvas.previewAnchorX = null;
        canvas.previewAnchorY = null;
        clearSizeReadout(canvas);
        startTextEditing(canvas, element);
        return;
      }

      let keep = true;
      if (kind === "box") {
        keep = element.width > MIN_BOX && element.height > MIN_BOX;
      } else if (kind === "radius") {
        keep = element.radius > MIN_RADIUS;
        // Saved like every other circle: top-left origin, around the dragged center.
        if (keep) {
          element.set({
            originX: "left",
            originY: "top",
            left: element.left - element.radius,
            top: element.top - element.radius,
          });
        }
      }

      if (keep) {
        let dto = DTOConverter.ConvertToDTO(element);
        WebSocketManagerInstance.Send({
          command: "element_add",
          data: dto,
        });
      } else {
        console.debug('[SimpleCreate] shape too small, discarded');
      }

      canvas.remove(element);
      clearSizeReadout(canvas);
      canvas.previewObject = null;
      canvas.previewSpawning = false;
      canvas.previewAnchorX = null;
      canvas.previewAnchorY = null;

      canvas.requestRenderAll();
    }
  }
}
