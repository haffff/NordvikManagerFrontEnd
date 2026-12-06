import * as React from "react";
import { fabric } from "fabric";
import { HStack, Input, Text } from "@chakra-ui/react";
import { FaRegSquare } from "@react-icons/all-files/fa/FaRegSquare";
import { FaRegCircle } from "@react-icons/all-files/fa/FaRegCircle";
import { FaDrawPolygon } from "@react-icons/all-files/fa/FaDrawPolygon";
import { FaSquare } from "@react-icons/all-files/fa/FaSquare";
import { MdBorderStyle } from "@react-icons/all-files/md/MdBorderStyle";
import { FaEye } from "@react-icons/all-files/fa/FaEye";
import { FaEyeSlash } from "@react-icons/all-files/fa/FaEyeSlash";
import ClientMediator from "../../../../ClientMediator";
import { DColorPicker } from "../../../uiComponents/settingsComponents/ColorPicker";
import { Slider } from "../../../ui/slider";
import { getDrawToolSettings, rememberDrawToolSetting } from "../../../BattleMap/drawToolSettings";
import { areaStyle } from "../../../BattleMap/Helpers/areaStyle";
import { IconChoice, OptionRow, ToolOptions } from "./ToolOptionsLayout";

// The Area tool (Tools panel → Draw): mark a zone on the map, a rectangle, a circle or a
// polygon, as a translucent fill with a dashed outline ("Area") or filled in ("Solid").
// Starts from what it was last set to in this browser (drawToolSettings "Area").

export const AREA_SHAPES = [
  { value: "rect", label: "Rectangle", icon: <FaRegSquare /> },
  { value: "circle", label: "Circle", icon: <FaRegCircle /> },
  { value: "polygon", label: "Polygon", icon: <FaDrawPolygon /> },
];
const STYLES = [
  { value: "area", label: "Area: see-through, dashed outline", icon: <MdBorderStyle /> },
  { value: "solid", label: "Solid", icon: <FaSquare /> },
];
const VISIBILITY = [
  // The eye pair the turn order and layers use for "hidden from players".
  { value: "all", label: "Everyone", icon: <FaEye /> },
  { value: "gm", label: "GM only: hidden from players (Permissions → Everyone shows it later)", icon: <FaEyeSlash /> },
];

// GM only is for those who run the game (the server ignores it from anyone else).
const isGm = () => Boolean(ClientMediator.sendCommand("Game", "GetIsGM"));
export const isGmOnlyArea = (settings) => settings.visibility === "gm" && isGm();

// When neither a remembered colour nor the player's is there.
const DEFAULT_AREA_COLOR = "rgba(220,60,60,1)";

export const areaToolSettings = (fallbackColor) => ({
  shape: "rect",
  style: "area",
  color: fallbackColor || DEFAULT_AREA_COLOR,
  opacity: 0.25,
  strokeWidth: 3,
  visibility: "all",
  ...getDrawToolSettings("Area"),
});

/** The element the tool creates, and how a drag sizes it (SetSimpleCreateMode's withSizing). */
export function buildAreaElement(settings) {
  const style = areaStyle(settings);
  const built = (() => {
    switch (settings.shape) {
      case "circle":
        return { element: new fabric.Circle({ ...style, radius: 100 }), sizing: "radius" };
      case "polygon":
        return { element: new fabric.Polygon([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }], style), sizing: "points" };
      default:
        return { element: new fabric.Rect({ ...style, width: 21, height: 21 }), sizing: "box" };
    }
  })();
  if (isGmOnlyArea(settings)) built.element.gmOnly = true;
  return built;
}

/** Turns the Area tool on (or on again, after its shape changed), with its options panel. */
export function startAreaTool(battleMapId, fallbackColor) {
  const settings = areaToolSettings(fallbackColor);
  const { element, sizing } = buildAreaElement(settings);
  ClientMediator.sendCommand("BattleMap", "SetSimpleCreateMode", { contextId: battleMapId, enabled: false });
  return ClientMediator.sendCommandAsync("BattleMap", "SetSimpleCreateMode", {
    contextId: battleMapId,
    enabled: true,
    element,
    withSizing: sizing,
    type: "Area",
    overlayContent: <AreaOptions key={`${battleMapId}_Area_${settings.shape}`} battleMapId={battleMapId} fallbackColor={fallbackColor} />,
  });
}

export const AreaOptions = ({ battleMapId, fallbackColor }) => {
  const [settings, setSettings] = React.useState(() => areaToolSettings(fallbackColor));

  const apply = (patch) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    Object.entries(patch).forEach(([name, value]) => rememberDrawToolSetting("Area", name, value));
    // Another shape is another tool: start it again (it reads the settings just saved).
    if (patch.shape && patch.shape !== settings.shape) {
      startAreaTool(battleMapId, fallbackColor);
      return;
    }
    const element = ClientMediator.sendCommand("BattleMap", "GetCreateElement", { contextId: battleMapId });
    if (element) {
      const style = areaStyle(next);
      if (typeof element.set === "function") element.set(style);
      else Object.assign(element, style);
      element.gmOnly = isGmOnlyArea(next) || undefined;
    }
  };

  const percent = Math.round(settings.opacity * 100);
  const gm = isGm();

  return (
    <ToolOptions className="nm_areaOptions"
      onExit={() => ClientMediator.sendCommand("BattleMap", "SetSimpleCreateMode", { contextId: battleMapId, enabled: false })}>
      <OptionRow label="Shape"
        help={settings.shape === "polygon" ? "Click each corner. Double-click or Enter closes it, Backspace takes a corner back, Esc drops it." : undefined}>
        <IconChoice options={AREA_SHAPES} value={settings.shape} label="Shape" onChange={(shape) => apply({ shape })} />
      </OptionRow>
      <OptionRow label="Type">
        <IconChoice options={STYLES} value={settings.style} label="Type" onChange={(style) => apply({ style })} />
      </OptionRow>
      {gm && (
        <OptionRow label="Visible to">
          <IconChoice options={VISIBILITY} value={settings.visibility} label="Visible to" onChange={(visibility) => apply({ visibility })} />
        </OptionRow>
      )}
      <OptionRow label="Colour">
        <DColorPicker minimal initColor={settings.color} onValueChange={(color) => apply({ color })} />
      </OptionRow>
      {settings.style === "area" && (
        <OptionRow label="Fill">
          <HStack gap={2}>
            <Slider flex="1" size="sm" min={0} max={100} step={5} value={[percent]} aria-label={["Fill opacity"]}
              onValueChange={(e) => apply({ opacity: e.value[0] / 100 })} />
            <Text fontSize="xs" minW="32px" textAlign="right">{percent}%</Text>
          </HStack>
        </OptionRow>
      )}
      <OptionRow label="Line">
        <Input size="xs" width="56px" aria-label="Line width" value={settings.strokeWidth}
          onChange={(e) => {
            const width = Number(e.target.value);
            if (e.target.value === "" || !Number.isFinite(width) || width < 0 || width > 50) return;
            apply({ strokeWidth: width });
          }} />
      </OptionRow>
    </ToolOptions>
  );
};

export default AreaOptions;
