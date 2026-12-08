import BMQueryService from "../Managers/BMQueryService";
import BMService from "../Managers/BMService";
import TokenManager from "../Managers/TokenManager";
import ClientMediator from "../../../ClientMediator";
import LoadBMSubscriptions from "../Loaders/LoadBMSubscriptions";
import DTOConverter from "../DTOConverter";
import GridHelper from '../Helpers/GridHelper';
import { syncControlsVisibility } from "../Helpers/TokenControlsHelper";
import { fabric } from "fabric";
import { RESERVED_LAYERS, compareLayers } from "../Constants/layers";
import { installLayerTargeting } from "../Helpers/LayerTargeting";
import { installMapObjectFields } from "../Helpers/mapObjectFields";
import "../Helpers/CanvasWindow";
import { installMapSelection } from "../Helpers/MapSelection";

// Factory that creates a LoadCanvas async function bound to provided dependencies
export default function createLoadCanvas(deps) {
  const {
    editor,
    mapRef,
    battleMapModel,
    keyboardEventsManagerRef,
    battleMapObjectRef,
    battleMapContainerRef,
    ctx,
    uuid,
    // optional:
    setLoading,
    // optional callbacks provided by Battlemap component so services can trigger full reload/change
    reloadBattleMap,
    changeMap,
  } = deps;

  return async function LoadCanvas() {
    const map = mapRef.current;

    const queryService = new BMQueryService({ canvas: editor.canvas, battleMapModel, map });
    const BattleMapServices = {
      BMQueryService: queryService,
      BMService: new BMService({
        canvas: editor.canvas,
        battleMapModel,
        queryService,
        reload: reloadBattleMap,
        changeMap,
      }),
      TokenManager: new TokenManager({ getCanvas: () => editor.canvas, battleMapModel }),
    };

    let oldEditGridMode = editor.canvas.editGridMode;
    let oldSelectedLayer = editor.canvas.selectedLayer;
    editor.canvas.clear();
    editor.canvas.editGridMode = oldEditGridMode;
    editor.canvas.fireRightClick = true;
    editor.canvas.fireMiddleClick = true;
    editor.canvas.align = "left";
    editor.canvas.selectedLayer = oldSelectedLayer ?? RESERVED_LAYERS.TOKEN;
    // Clicks only reach elements of the layer being worked on.
    installLayerTargeting(editor.canvas);
    // Ctrl, Cmd or Shift adds to the selection.
    installMapSelection(editor.canvas);
    editor.canvas.defaultCursor = "default";
    editor.canvas.hoverCursor = "default";

    ClientMediator.register(BattleMapServices.BMQueryService);
    ClientMediator.register(BattleMapServices.BMService);
    ClientMediator.register(BattleMapServices.TokenManager);

    let bmObj = {
      Panel: ctx.layoutContent.panel,
      PanelContentID: ctx.layoutContent.content?.contentId ?? uuid,
      id: uuid,
    };

    battleMapObjectRef.current = bmObj;
    ClientMediator.sendCommand("Game", "AddBattleMapContext", {
      battleMapContext: bmObj,
    });

    const references = {
      mapRef,
      keyboardEventsManagerRef,
      battleMapObjectRef,
      battleMapContainerRef,
    };

    LoadBMSubscriptions(editor.canvas, references);

    // Paint's eraser listens on the same mouse events, which LoadBMSubscriptions just cleared:
    // put it back if it's on, or it goes dead and choosing it again does nothing (it's "on").
    if (editor.canvas.paintEraser) {
      editor.canvas.on("mouse:down", editor.canvas.paintEraser.down);
      editor.canvas.on("mouse:move", editor.canvas.paintEraser.move);
      editor.canvas.on("mouse:up", editor.canvas.paintEraser.up);
    }

    // After LoadBMSubscriptions: its canvas.off(key) clears every listener for those events.
    BattleMapServices.BMQueryService.Load();

    // The map's own fields in every element's saved copy (Helpers/mapObjectFields.js).
    installMapObjectFields(fabric);

    // sort layers helper
    editor.canvas.sortLayers = function () {
      this._objects.sort(compareLayers);
    };

    // Load elements and register them in ElementsStorage
    if (map.elements && map.elements.length > 0) {
      let canvasObjects = [];
      for (const dto of map.elements) {
        if (dto.id === undefined || dto.id === null) {
          console.error("No Id for element! data is corrupted");
          continue;
        }

        const object = DTOConverter.ConvertFromDTO(dto);
        object.properties = object.properties || {};
        object.selectable =
          object.selectablePermission && dto.layer === editor.canvas.selectedLayer;
        canvasObjects.push(object);
      }

      try {
        editor.canvas.loadFromJSON({ objects: canvasObjects }, async () => {
          // Draw grid before sorting so grid insertion index is computed correctly
          try {
            GridHelper(editor.canvas, map);
          } catch (e) {
            console.warn('LoadCanvas: failed to draw grid', e);
          }
          editor.canvas.sortLayers();
          const objects = editor.canvas.getObjects();

          // Get distinct card ids
          const cardIds = objects
            .filter((obj) => obj.tokenData?.cardId)
            .map((obj) => obj.tokenData?.cardId);
          const distinctCardIds = [...new Set(cardIds)];

          // load properties to cache
          await Promise.all(
            distinctCardIds.map(async (cardId) => {
              await ClientMediator.sendCommandAsync("Properties", "LoadToCache", { parentId: cardId });
              return true;
            })
          );

          await Promise.all(
            objects.map(async (obj) => {
              if (!obj.id) return false;
              const isToken = obj.tokenData !== undefined;
              if (isToken) {
                BattleMapServices.TokenManager.CanvasObjectLoadToken({ id: obj.id });
              }
              // A token saved with scale/rotate locked must come back with its
              // handles hidden too — otherwise they only disappear after the next
              // toggle, not on the initial load that restored the lock state.
              syncControlsVisibility(obj);
              editor.canvas.requestRenderAll();
              return true;
            })
          );
        });
      } catch (error) {
        console.error(error);
      }
    }
    else
    {
      //just draw grid if no elements, to avoid multiple grid redraws during element loading
      try {
        GridHelper(editor.canvas, map);
      } catch (e) {
        console.warn('LoadCanvas: failed to draw grid', e);
      }
    }

    // set default settings
    editor.canvas.alignMode = "corners";
    editor.canvas.getPointerWithAlign = function (e) {
      let pointer = editor.canvas.getPointer(e, false);
      let align = editor.canvas.alignMode;
      if (align !== "none") {
        let gridSize = map.gridSize;
        let x, y = 0;
        x = Math.round(pointer.x / gridSize) * gridSize;
        y = Math.round(pointer.y / gridSize) * gridSize;
        if (align === "center") {
          x += gridSize / 2;
          y += gridSize / 2;
        }
        pointer = { x: x, y: y };
      }
      return pointer;
    };

    if (typeof setLoading === 'function') setLoading(false);
  };
}
