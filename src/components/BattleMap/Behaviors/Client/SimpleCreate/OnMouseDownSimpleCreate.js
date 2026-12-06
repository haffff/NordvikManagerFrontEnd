import { fabric } from "fabric";
import ClientMediator from "../../../../../ClientMediator";
import { sizingKind } from "./sizing";
import { addPolygonPoint, polygonInProgress } from "./polygonCreate";
import { finishTextEditing, textInProgress } from "./textCreate";

export class OnMouseDownSimpleCreateClientBehavior {
  Handle(opt, canvas, map, battleMapId) {
    if (canvas.simpleCreateMode && canvas.simpleCreateElement) {
      // Typing a text: a click anywhere ends it (and saves it); it doesn't start another.
      if (textInProgress(canvas)) {
        finishTextEditing(canvas);
        return;
      }
      // A right-click leaves the tool.
      if (opt?.e?.button === 2) {
        ClientMediator.sendCommand("BattleMap", "SetSimpleCreateMode", { contextId: battleMapId, enabled: false });
        return;
      }
      // A polygon takes a corner per click; once started, every click is a corner.
      if (sizingKind(canvas.withSizing) === "points") {
        if (opt?.target?.selectable && !polygonInProgress(canvas)) return;
        addPolygonPoint(canvas, canvas.getPointerWithAlign(opt));
        return;
      }
      // Pressed on a drawing you may move (see grabbable.js): fabric moves it, nothing is drawn.
      if (opt?.target?.selectable) return;

      // Prevent duplicate previews if enlivenObjects callback hasn't fired yet
      if (canvas.previewObject || canvas.previewSpawning) return;
      canvas.previewSpawning = true;

      //Get create element
      let element = canvas.simpleCreateElement;

      //get client rect of battlemap
      let canvasCoords = canvas.getPointerWithAlign(opt);

      // Store the anchor point so OnMouseMove can compute absolute dimensions
      canvas.previewAnchorX = canvasCoords.x;
      canvas.previewAnchorY = canvasCoords.y;

      //Create object
      fabric.util.enlivenObjects([element], function ([object]) {
        canvas.previewSpawning = false;
        object.set({
          left: canvasCoords.x,
          top: canvasCoords.y,
          selectable: false,
        });

        // A circle grows from the pressed point, so it starts as a dot centred there.
        if (sizingKind(canvas.withSizing) === "radius") {
          object.set({ originX: "center", originY: "center", radius: 0 });
        }

        canvas.add(object);
        canvas.previewObject = object;
        canvas.requestRenderAll();
      });
    }
  }
}
