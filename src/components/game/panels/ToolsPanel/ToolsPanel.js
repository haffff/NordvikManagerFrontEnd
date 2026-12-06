import * as React from "react";
import * as Dockable from "@hlorenzi/react-dockable";
import { BasePanel } from "../../../uiComponents/base/BasePanel";
import useBMName from "../../../uiComponents/hooks/useBattleMapName";
import DListItem from "../../../uiComponents/base/List/DListItem";
import { FaBorderNone } from "@react-icons/all-files/fa/FaBorderNone";
import { FaBox } from "@react-icons/all-files/fa/FaBox";
import { FaChess } from "@react-icons/all-files/fa/FaChess";
import { FaCircle } from "@react-icons/all-files/fa/FaCircle";
import { FaDotCircle } from "@react-icons/all-files/fa/FaDotCircle";
import { FaHandPaper } from "@react-icons/all-files/fa/FaHandPaper";
import { FaLayerGroup } from "@react-icons/all-files/fa/FaLayerGroup";
import { FaMap } from "@react-icons/all-files/fa/FaMap";
import { FaMousePointer } from "@react-icons/all-files/fa/FaMousePointer";
import { FaPaintBrush } from "@react-icons/all-files/fa/FaPaintBrush";
import { FaRuler } from "@react-icons/all-files/fa/FaRuler";
import { FaSquare } from "@react-icons/all-files/fa/FaSquare";
import { FaPlay } from "@react-icons/all-files/fa/FaPlay";
import { FaMagic } from "@react-icons/all-files/fa/FaMagic";
import { FaPencilAlt } from "@react-icons/all-files/fa/FaPencilAlt";
import { FaVectorSquare } from "@react-icons/all-files/fa/FaVectorSquare";
import ClientMediator from "../../../../ClientMediator";
import UtilityHelper from "../../../../helpers/UtilityHelper";
import DLabel from "../../../uiComponents/base/Text/DLabel";
import { useDimensions } from "../../../uiComponents/hooks/useDimensions";
import { fabric } from "fabric";
import { AddShapeOptions } from "./AddShapeOptions";
import { MdTextFields } from "@react-icons/all-files/md/MdTextFields";
import { AddCircleOptions } from "./AddCircleOptions";
import { AddTextOptions } from "./AddTextOptions";
import { DrawOptions } from "./DrawOptions";
import { MeasureOptions } from "./MeasureOptions";
import { MeasureConeOptions } from "./MeasureConeOptions";
import { SketchOptions } from "./SketchOptions";
import { Box, For, Separator } from "@chakra-ui/react";
import { DWrapItem } from "../../../uiComponents/base/DWrapItem";
import { useCustomLayers } from "../../../uiComponents/hooks/useCustomLayers";
import { usePermissions } from "../../../../contexts/PermissionsContext";
import { PERM, ENTITY_TYPES } from "../../../BattleMap/Helpers/permissionBits";
import { getMapTools, subscribeMapTools } from "../../../BattleMap/mapToolsStore";
import { getDrawToolSettings } from "../../../BattleMap/drawToolSettings";

export const ToolsPanel = ({ battleMapId }) => {
  const panelRef = React.useRef(null);
  const { width, height } = useDimensions(panelRef);
  const [drag, setDrag] = React.useState(false);
  const [mode, setMode] = React.useState(undefined);
  const [layer, setLayer] = React.useState(undefined);
  const [alignMode, setAlign] = React.useState(undefined);
  const [_battleMapId, set_battleMapId] = React.useState(battleMapId);
  const [playerColor, setPlayerColor] = React.useState("rgba(0,0,0,1)");
  const gameId = React.useMemo(() => ClientMediator.sendCommand("Game", "GetGameId"), []);
  const { layers } = useCustomLayers(gameId);

  // Layer switching and simple-shape creation both edit the map's own element
  // tree — hide them for a player who can only see (not edit) the current map.
  const { hasEntityPermission } = usePermissions();
  const currentMap = ClientMediator.sendCommand("BattleMap", "GetSelectedMap", { contextId: _battleMapId });
  const canEditMap = hasEntityPermission(ENTITY_TYPES.MAP, currentMap?.id, PERM.EDIT);

  const registrationIdRef = React.useRef(null);

  // Tools added by addons (Add Map Tool step): clicking the map runs their action.
  const mapTools = React.useSyncExternalStore(subscribeMapTools, getMapTools);

  const config = [
    { type: "label", name: "Select", ignoreAsSeparator: true },
    {
      type: "option",
      icon: <FaMousePointer />,
      name: "Select",
      onClick: () => handleDragMode(false),
      selected: !drag,
    },
    {
      type: "option",
      icon: <FaHandPaper />,
      name: "Drag",
      onClick: () => handleDragMode(true),
      selected: drag,
      enabled: !mode || mode === "_",
    },
    // Layer switching and simple-shape creation both edit the map's element
    // tree, so both are hidden entirely (not just disabled) for a player who
    // can only see the current map, not edit it.
    ...(canEditMap ? [
      { type: "label", name: "Layer" },
      // Grid is never a placeable layer (no button for it) — everything else,
      // reserved or custom, renders in correct top-to-bottom stacking order.
      ...layers.filter((l) => l.kind !== "reserved-grid").map((l) => ({
        type: "option",
        icon: l.kind === "reserved-token" ? <FaChess /> : l.kind === "reserved-map" ? <FaMap /> : <FaLayerGroup />,
        name: l.name,
        onClick: () => handleLayer(l.layerId, l.kind === "reserved-map"),
        selected: layer === l.layerId,
      })),
    ] : []),
    // Freehand drawing edits the map's element tree the same as the shape
    // tools above, so it's gated (and hidden, label included) the same way.
    ...(canEditMap ? [
      { type: "label", name: "Draw" },
      {
        type: "option",
        icon: <FaSquare />,
        name: "Rectangle",
        onClick: () => handleRect(),
        selected: mode === "SimpleCreate_Rectangle",
      },
      {
        type: "option",
        icon: <FaCircle />,
        name: "Circle",
        onClick: () => handleCircle(),
        selected: mode === "SimpleCreate_Circle",
      },
      {
        type: "option",
        icon: <MdTextFields />,
        name: "Text",
        onClick: () => handleText(),
        selected: mode === "SimpleCreate_Text",
      },
      {
        type: "option",
        icon: <FaPaintBrush />,
        name: "Paint",
        onClick: () => handleFreeDraw(),
        selected: mode === "Draw_undefined",
      },
    ] : []),
    { type: "label", name: "Measure" },
    // Sketches are previews, not map elements, so anyone may draw them.
    {
      type: "option",
      icon: <FaPencilAlt />,
      name: "Sketch",
      onClick: () => handleSketch(),
      selected: mode === "Draw_Sketch",
    },
    {
      type: "option",
      icon: <FaRuler />,
      name: "Line",
      onClick: () => handleMeasureLine(),
      selected: mode === "Measure_undefined",
    },
    {
      type: "option",
      icon: <FaCircle />,
      name: "Radius",
      onClick: () => handleMeasureCircle(),
      selected: mode === "Measure_Circle",
    },
    {
      type: "option",
      icon: <FaPlay style={{ transform: "rotate(270deg)" }} />,
      name: "Cone",
      onClick: () => handleMeasureCone(),
      selected: mode === "Measure_Cone",
    },
    {
      type: "option",
      icon: <FaVectorSquare />,
      name: "Square",
      onClick: () => handleMeasureRect(),
      selected: mode === "Measure_Rect",
    },
    ...(mapTools.length > 0 ? [
      { type: "label", name: "Addon tools" },
      ...mapTools.map((tool) => ({
        type: "option",
        icon: <FaMagic />,
        name: tool.uiName || tool.name,
        onClick: () => handleActionTool(tool),
        selected: mode === "ActionTool_" + tool.name,
      })),
    ] : []),
    { type: "label", name: "Align" },
    {
      type: "option",
      icon: <FaSquare />,
      name: "Corners",
      onClick: () => handleAlign("corners"),
      selected: alignMode === "corners",
    },
    {
      type: "option",
      icon: <FaDotCircle />,
      name: "Center",
      onClick: () => handleAlign("center"),
      selected: alignMode === "center",
    },
    {
      type: "option",
      icon: <FaBorderNone />,
      name: "None",
      onClick: () => handleAlign("none"),
      selected: alignMode === "none",
    },
  ];

  const ctx = Dockable.useContentContext();
  ctx.setPreferredSize(300, 800);
  let name = useBMName(_battleMapId);
  ctx.setTitle(`Tools - ` + name);

  const handleDragMode = (enabled) => {
    ClientMediator.sendCommand("BattleMap", "SetDragMode", {
      contextId: _battleMapId,
      enabled,
    });
  };

  const handleLayer = (layerId, withEditMode = false) => {
    ClientMediator.sendCommand("BattleMap", "SetSelectedLayer", {
      contextId: _battleMapId,
      layerId,
      withEditMode,
    });
  };

  const sendCreateMode = (element, sizing, type, overlayContent) => {
    ClientMediator.sendCommandAsync("BattleMap", "SetSimpleCreateMode", {
      contextId: _battleMapId,
      enabled: true,
      element,
      withSizing: sizing,
      overlayContent,
      type,
    });
  };

  const handleActionTool = (tool) => {
    if (mode === "ActionTool_" + tool.name) {
      clearMode();
      return;
    }
    clearMode();

    ClientMediator.sendCommand("BattleMap", "SetActionToolMode", {
      contextId: _battleMapId,
      enabled: true,
      tool,
    });
  };

  const clearMode = () => {
    if (mode !== "_" && mode !== undefined) {
      ClientMediator.sendCommand("BattleMap", "DisableAllModes", {
        contextId: _battleMapId,
      });
    }
  };

  const handleRect = () => {
    if (mode === "SimpleCreate_Rectangle") {
      clearMode();
      return;
    }

    clearMode();
    // Starts from what it was last set to in this browser (drawToolSettings).
    const obj = new fabric.Rect({
      fill: playerColor,
      stroke: "rgba(0,0,0,1)",
      ...getDrawToolSettings("Rectangle"),
      width: 21,
      height: 21,
    });

    sendCreateMode(obj, "box", "Rectangle",
      <AddShapeOptions key={_battleMapId + "_Rectangle"} battleMapId={_battleMapId} />
    );
  };

  const handleCircle = () => {
    if (mode === "SimpleCreate_Circle") {
      clearMode();
      return;
    }

    clearMode();
    const obj = new fabric.Circle({
      fill: playerColor,
      stroke: "rgba(0,0,0,1)",
      ...getDrawToolSettings("Circle"),
      width: 100,
      height: 100,
      radius: 100,
    });
    sendCreateMode(obj, "radius", "Circle",
      <AddCircleOptions key={_battleMapId + "_Circle"} battleMapId={_battleMapId} />
    );
  };

  const handleText = () => {
    if (mode === "SimpleCreate_Text") {
      clearMode();
      return;
    }

    clearMode();
    const obj = new fabric.IText("Text", {
      fill: playerColor,
      stroke: "rgba(0,0,0,1)",
      ...getDrawToolSettings("Text"),
      text: "Text",
    });
    sendCreateMode(obj, "fontSize", "Text",
      <AddTextOptions key={_battleMapId + "_Text"} battleMapId={_battleMapId} />
    );
  };

  const handleFreeDraw = () => {
    if (mode === "Draw_undefined") {
      clearMode();
      return;
    }

    clearMode();

    const brush = new fabric.PencilBrush();
    const remembered = getDrawToolSettings("Paint");
    brush.color = remembered.color ?? playerColor;
    brush.width = remembered.width ?? 5;

    ClientMediator.sendCommand("BattleMap", "SetFreeDrawMode", {
      contextId: _battleMapId,
      overlayContent: <DrawOptions key={_battleMapId + "_Draw"} battleMapId={_battleMapId} />,
      enabled: true,
      brush: brush,
    });
  };

  const handleSketch = () => {
    if (mode === "Draw_Sketch") {
      clearMode();
      return;
    }

    clearMode();

    const brush = new fabric.PencilBrush();
    brush.color = playerColor;
    brush.width = 3;

    ClientMediator.sendCommand("BattleMap", "SetFreeDrawMode", {
      contextId: _battleMapId,
      overlayContent: <SketchOptions key={_battleMapId + "_Sketch"} battleMapId={_battleMapId} />,
      enabled: true,
      sketch: true,
      brush: brush,
    });
  };

  const handleAlign = (mode) => {
    ClientMediator.sendCommand("BattleMap", "SetAlign", {
      contextId: _battleMapId,
      align: mode,
    });
    setAlign(mode);
  };

  const updateTools = async () => {
    if (!_battleMapId) {
      const bmId = await ClientMediator.sendCommandWaitForRegisterAsync("Game", "GetActiveBattleMapId");
      set_battleMapId(bmId);
      return;
    }

    const uuid = UtilityHelper.GenerateUUID();
    const registrationId = "ToolsPanel" + uuid;

    if (registrationIdRef.current) {
      ClientMediator.unregister(registrationIdRef.current);
    }
    registrationIdRef.current = registrationId;

    const dragMode = ClientMediator.sendCommand("BattleMap", "GetDragMode", {
      contextId: _battleMapId,
    });

    setDrag(dragMode);

    // GetCurrentMode now returns "None" (not undefined) when no exclusive mode is
    // locked; keep the historical "undefined_<type>" mode string this panel builds
    // so its selection checks are unaffected.
    const currentModeRaw = ClientMediator.sendCommand("BattleMap", "GetCurrentMode", {
      contextId: _battleMapId,
    });
    const currentMode = currentModeRaw === "None" ? undefined : currentModeRaw;

    const modeType = ClientMediator.sendCommand(
      "BattleMap",
      "GetCurrentModeType",
      {
        contextId: _battleMapId,
      }
    );

    setLayer(
      ClientMediator.sendCommand("BattleMap", "GetSelectedLayer", {
        contextId: _battleMapId,
      })
    );

    const align = ClientMediator.sendCommand("BattleMap", "GetAlign", {
      contextId: _battleMapId,
    });
    setAlign(align);

    const currentPlayerColor = ClientMediator.sendCommand(
      "Game",
      "GetCurrentPlayerColor"
    );
    setPlayerColor(currentPlayerColor);
    setMode(currentMode + "_" + modeType);

    ClientMediator.register({
      panel: "ToolsPanel",
      id: registrationId,
      onEvent: (event, data) => {
        if (event === "ActivePanelChanged") {
          if (data.panel !== "BattleMap" || data.contextId === _battleMapId) {
            return;
          }

          set_battleMapId(data.contextId);
          ClientMediator.unregister(registrationId);
          registrationIdRef.current = null;
          return;
        }

        if (event === "BattleMapsChanged") {
          // data is the full {contextId: context} dictionary, not a single
          // battlemap's own event payload — the generic `data.battleMapId`
          // guard below doesn't apply here. If this panel's own battlemap
          // context is the one that just got removed (closed), it no longer
          // has an active battlemap: fall back to undefined so every tool
          // disables (see resolveEnabled) instead of staying bound to a
          // context that no longer exists.
          if (_battleMapId && !data[_battleMapId]) {
            set_battleMapId(undefined);
          }
          return;
        }

        if (
          data.battleMapId === undefined ||
          data.battleMapId !== _battleMapId
        ) {
          return;
        }
        if (event === "BattleMap_DragModeChanged") {
          setDrag(data.enabled);
        }
        if (event === "BattleMap_ModeChanged") {
          if (data.mode === undefined && data.type === undefined)
            setMode(undefined);
          else {
            setMode(data.mode + "_" + data.type);
          }
        }
        if (event === "BattleMap_LayerChanged") {
          setLayer(data.layer);
        }
        if (event === "BattleMap_AlignChanged") {
          setAlign(data.align);
        }
      },
    });
  };

  React.useEffect(() => {
    updateTools();
    return () => {
      if (registrationIdRef.current) {
        ClientMediator.unregister(registrationIdRef.current);
        registrationIdRef.current = null;
      }
    };
  }, [_battleMapId]);

  const wrapOptionDefinition = (icon, name, onClick, selected, enabled) => {
    return (
      <DWrapItem
        isSelected={selected}
        justifyContent={"center"}
        flexWrap={"wrap"}
        tooltip={name}
        opacity={enabled ? 1 : 0.4}
        cursor={enabled ? "pointer" : "not-allowed"}
        pointerEvents={enabled ? "auto" : "none"}
        onClick={enabled ? onClick : undefined}
        key={"Tools_" + _battleMapId + "_" + name + enabled}
      >
        {icon}
      </DWrapItem>
    );
  };

  const optionDefinition = (icon, name, onClick, selected, enabled) => {
    return (
      <DListItem
        isSelected={selected}
        flexProps={{ gap: "10px" }}
        withHover={enabled}
        justifyContent={"center"}
        onClick={enabled ? onClick : undefined}
        opacity={enabled ? 1 : 0.4}
        cursor={enabled ? "pointer" : "not-allowed"}
        key={"Tools_" + _battleMapId + "_" + name + enabled}
      >
        {icon}
        {name}
      </DListItem>
    );
  };

  const handleMeasureLine = () => {
    if (mode === "Measure_undefined") {
      clearMode();
      return;
    }
    clearMode();

    ClientMediator.sendCommand("BattleMap", "SetMeasureMode", {
      contextId: _battleMapId,
      enabled: true,
      playerColor: playerColor,
      overlayContent: <MeasureOptions key={_battleMapId + "_Measure"} battleMapId={_battleMapId} />,
    });
  };

  const handleMeasureCircle = () => {
    if (mode === "Measure_Circle") {
      clearMode();
      return;
    }
    clearMode();

    ClientMediator.sendCommand("BattleMap", "SetMeasureMode", {
      contextId: _battleMapId,
      enabled: true,
      playerColor: playerColor,
      type: "Circle",
      overlayContent: <MeasureOptions key={_battleMapId + "_Measure_Circle"} battleMapId={_battleMapId} />,
    });
  };

  const handleMeasureCone = () => {
    if (mode === "Measure_Cone") {
      clearMode();
      return;
    }
    clearMode();

    ClientMediator.sendCommand("BattleMap", "SetMeasureMode", {
      contextId: _battleMapId,
      enabled: true,
      playerColor: playerColor,
      type: "Cone",
      overlayContent: <MeasureConeOptions key={_battleMapId + "_Measure_Cone"} battleMapId={_battleMapId} />,
    });
  };

  const handleMeasureRect = () => {
    if (mode === "Measure_Rect") {
      clearMode();
      return;
    }
    clearMode();

    ClientMediator.sendCommand("BattleMap", "SetMeasureMode", {
      contextId: _battleMapId,
      enabled: true,
      playerColor: playerColor,
      type: "Rect",
      overlayContent: <MeasureOptions key={_battleMapId + "_Measure_Rect"} battleMapId={_battleMapId} />,
    });
  };

  // List

  const resolveEnabled = (item) =>
    _battleMapId ? (item.enabled !== undefined ? item.enabled : true) : false;

  let items = undefined;

  if (width > 150 && height > 200) {
    items = (
      <For each={config}>
        {(item) => {
          if (item.type === "label") {
            return <DLabel key={item.name}>{item.name}</DLabel>;
          } else {
            return optionDefinition(
              item.icon,
              item.name,
              item.onClick,
              item.selected,
              resolveEnabled(item)
            );
          }
        }}
      </For>
    );
  } else {
    // A narrow column: the icons shrink to the panel's width (panel.css .nm_toolsIcons).
    const column = height > 200;
    items = (
      <Box display={"flex"} flexWrap={"wrap"} flexDir={"column"} className={column ? "nm_toolsIcons" : undefined}>
        <For each={config}>
          {(item) => {
            if (item.type === "label") {
              if (item.ignoreAsSeparator) {
                return undefined;
              }
              let additionalProps = {
                marginTop: "10px",
                marginBottom: "10px",
                orientation: "horizontal",
              };
              if (height < 200 && width > 200) {
                additionalProps = {
                  marginLeft: "10px",
                  marginRight: "10px",
                  orientation: "vertical",
                };
              }

              return <Separator key={item.name} size={"lg"} {...additionalProps} />;
            } else {
              return wrapOptionDefinition(
                item.icon,
                item.name,
                item.onClick,
                item.selected,
                resolveEnabled(item)
              );
            }
          }}
        </For>
      </Box>
    );
  }

  return (
    <BasePanel
      key={"Tools_" + _battleMapId}
      direction={height > 200 ? "column" : "row"}
      baseRef={panelRef}
      // A tall panel only scrolls up and down; its icons shrink to its width.
      style={height > 200 ? { overflowX: "hidden" } : undefined}
    >
      {items}
    </BasePanel>
  );
};
export default ToolsPanel;
