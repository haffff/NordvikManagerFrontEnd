import { fabric } from "fabric";
import DTOConverter from "../../../DTOConverter";
import { addSketch } from "./sketches";
import { sendAdd } from "../../../Helpers/mapUndo";

export class OnPathCreatedFreeDrawClientBehavior {
  Handle(opt, canvas, map, battleMapId) {
    if (canvas.freeDrawMode) {
      // Sketch mode: the stroke stays a preview, it doesn't become a map element.
      if (canvas.freeDrawSketch) {
        addSketch(canvas, opt.path, battleMapId);
        return;
      }

      let dto = DTOConverter.ConvertToDTO(opt.path);
      dto.mapId = map.id;
      dto.layer = canvas.selectedLayer;
      sendAdd(dto);
      canvas.remove(opt.path);
    }
  }
}
