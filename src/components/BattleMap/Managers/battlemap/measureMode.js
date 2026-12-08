import { fabric } from "fabric";
import ClientMediator from "../../../../ClientMediator";
import { loadMapUnits } from "../../Helpers/mapUnits";
import { glowTokensIn } from "../../Helpers/areaGlow";
import { areaColors } from "../../Helpers/areaColors";
import { endMeasure } from "../../Behaviors/Client/Measure/endMeasure";
import { sizeLabelTemplate } from "../../Helpers/sizeLabel";

const isTyping = (target) =>
  target instanceof Element && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

// The ruler.
export const measureMode = {
  meta: {
    SetMeasureMode: {
      description: 'Enables or disables distance-measurement mode, loading grid/unit settings from the server.',
      args: [
        { name: 'enabled', type: 'boolean', required: true },
        { name: 'type', type: 'string', required: false },
        { name: 'options', type: 'object', required: false },
      ],
    },
  },

  methods: {
    async SetMeasureMode({
      enabled,
      overlayContent,
      popupContent,
      type,
      isCommand,
      arrowObject,
      measureObject,
      additionalObject,
      playerColor,
      options,
    }) {
      if (isCommand && enabled === undefined) {
        return "enabled is required.";
      }

      const canvas = this._canvas;

      if (enabled) {
        if (canvas.modeLock) {
          console.warn("Mode is locked, cannot change measure mode.");
          return;
        }

        canvas.modeLock = true;
        canvas.discardActiveObject();
        canvas.measureMode = true;
        // This start, told apart from a later one (a shape switch is off, then on again).
        const run = (canvas.measureRun = (canvas.measureRun ?? 0) + 1);
        canvas.selection = false;
        canvas.modeType = type;
        canvas.measure = { visibleToOthers: true };

        this.SetDragMode({ enabled: false });
        canvas.dragModeLock = true;

        canvas.measure.measureType = type ?? 'Line';

        if (["Circle", "Cone", "Rect"].includes(type)) {
          // An area (Helpers/measure.js, buildArea.js — the shapes markers and Find use), in
          // the player's colours; the tokens it covers light up unless that's switched off.
          canvas.measure.colors = areaColors(playerColor);
          canvas.measure.highlightTokens = true;
          if (type === "Cone") canvas.measure.coneAngle = 53; // default D&D 5e cone (width = length)
        } else {
          canvas.measure.measureArrow = arrowObject ?? new fabric.LineArrow([0, 0, 0, 0], {
            strokeWidth: 2,
            stroke: playerColor,
            selectable: false,
          });
        }

        // The size label: one line, styled when placed (Helpers/sizeLabel.js, as Area's).
        canvas.measure.measureObject = measureObject ?? sizeLabelTemplate();

        canvas.measure.additionalObject = additionalObject ?? undefined;

        // What the Measure tool was last set to (visibleToOthers, dissappearAfter = keep,
        // highlightTokens, coneAngle); only what applies to this shape.
        const known = ["visibleToOthers", "dissappearAfter"]
          .concat(canvas.measure.highlightTokens !== undefined ? ["highlightTokens"] : [])
          .concat(type === "Cone" ? ["coneAngle"] : []);
        for (const name of known) if (options?.[name] !== undefined) canvas.measure[name] = options[name];

        // Esc leaves the tool, unless you're typing somewhere.
        canvas.measureEscape = (e) => {
          if (e.key !== "Escape" || isTyping(e.target)) return;
          this.SetMeasureMode({ enabled: false });
        };
        window.addEventListener("keydown", canvas.measureEscape);

        const units = await loadMapUnits(this.contextId);
        // Left (Esc, another tool) or started again while the units loaded: that one sets the tool
        // up, or nothing should; going on would bring the overlay back and leave every element
        // unselectable with nothing to restore them.
        if (canvas.measureRun !== run || !canvas.measureMode) return;
        canvas.measure = { ...canvas.measure, ...units };

        this._addPopupAndOverlay(overlayContent, popupContent);

        canvas.getObjects().forEach((object) => {
          object.set({ beforeMeasureSelectable: object.selectable, selectable: false });
        });

        ClientMediator.fireEvent("BattleMap_ModeChanged", {
          battleMapId: this.contextId,
          mode: "Measure",
          type: type,
        });
      } else {
        if (canvas.measureMode) {
          this.CleanPreviews();
          endMeasure(canvas, this.contextId); // also one whose shapes are still being made
          glowTokensIn(canvas, null, "", "beforeMeasureShadow");
          canvas.modeLock = undefined;
          canvas.measureMode = undefined;
          canvas.selection = true;
          canvas.modeType = undefined;
          canvas.measure = undefined;
          canvas.dragModeLock = false;
          if (canvas.measureEscape) {
            window.removeEventListener("keydown", canvas.measureEscape);
            canvas.measureEscape = undefined;
          }

          this._removePopupAndOverlay();

          // Measuring made everything unselectable: give each object what it had.
          canvas.getObjects().forEach((object) => {
            if (object.beforeMeasureSelectable !== undefined)
              object.set({ selectable: object.beforeMeasureSelectable, beforeMeasureSelectable: undefined });
          });

          ClientMediator.fireEvent("BattleMap_ModeChanged", {
            battleMapId: this.contextId,
            mode: undefined,
            type: undefined,
          });

          canvas.requestRenderAll();
        }
      }
    },

    SetMeasureObjects({ arrowObject, additionalObject }) {
      const canvas = this._canvas;

      if (canvas.measureMode) {
        canvas.measure.measureArrow ??= arrowObject;
        canvas.measure.additionalObject ??= additionalObject;
      }
    },
  },
};
