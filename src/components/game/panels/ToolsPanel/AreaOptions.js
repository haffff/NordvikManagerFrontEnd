import * as React from "react";
import { fabric } from "fabric";
import { Button, Flex, HStack, Input, Stack, Text } from "@chakra-ui/react";
import { IoMdClose } from "@react-icons/all-files/io/IoMdClose";
import ClientMediator from "../../../../ClientMediator";
import DListItemButton from "../../../uiComponents/base/List/ListItemDetails/DListItemButton";
import { DColorPicker } from "../../../uiComponents/settingsComponents/ColorPicker";
import { getDrawToolSettings, rememberDrawToolSetting } from "../../../BattleMap/drawToolSettings";
import { areaStyle } from "../../../BattleMap/Helpers/areaStyle";

// The Area tool (Tools panel → Draw): mark a zone on the map, a rectangle, a circle or a
// polygon, as a translucent fill with a dashed outline ("Area") or filled in ("Solid").
// Starts from what it was last set to in this browser (drawToolSettings "Area").

export const AREA_SHAPES = [
  { value: "rect", label: "Rectangle" },
  { value: "circle", label: "Circle" },
  { value: "polygon", label: "Polygon" },
];
const STYLES = [
  { value: "area", label: "Area" },
  { value: "solid", label: "Solid" },
];

// When neither a remembered colour nor the player's is there.
const DEFAULT_AREA_COLOR = "rgba(220,60,60,1)";

export const areaToolSettings = (fallbackColor) => ({
  shape: "rect",
  style: "area",
  color: fallbackColor || DEFAULT_AREA_COLOR,
  opacity: 0.25,
  strokeWidth: 3,
  ...getDrawToolSettings("Area"),
});

/** The element the tool creates, and how a drag sizes it (SetSimpleCreateMode's withSizing). */
export function buildAreaElement(settings) {
  const style = areaStyle(settings);
  switch (settings.shape) {
    case "circle":
      return { element: new fabric.Circle({ ...style, radius: 100 }), sizing: "radius" };
    case "polygon":
      return { element: new fabric.Polygon([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }], style), sizing: "points" };
    default:
      return { element: new fabric.Rect({ ...style, width: 21, height: 21 }), sizing: "box" };
  }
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

const Choice = ({ options, value, label, onChange }) => (
  <HStack gap={1} role="group" aria-label={label}>
    {options.map((o) => (
      <Button key={o.value} size="xs" variant={value === o.value ? "solid" : "outline"} aria-pressed={value === o.value}
        onClick={() => onChange(o.value)}>
        {o.label}
      </Button>
    ))}
  </HStack>
);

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
    }
  };

  return (
    <Flex gap={3} direction="row" wrap="wrap" align="flex-end" className="nm_areaOptions">
      <Stack gap={1}>
        <Choice options={AREA_SHAPES} value={settings.shape} label="Shape" onChange={(shape) => apply({ shape })} />
        <Choice options={STYLES} value={settings.style} label="Style" onChange={(style) => apply({ style })} />
      </Stack>
      <Stack gap={1} alignItems="center">
        <Text fontSize="xs">Colour</Text>
        <DColorPicker minimal initColor={settings.color} onValueChange={(color) => apply({ color })} />
      </Stack>
      {settings.style === "area" && (
        <Stack gap={1} alignItems="center">
          <Text fontSize="xs">Fill {Math.round(settings.opacity * 100)}%</Text>
          <input type="range" min={0} max={100} step={5} aria-label="Fill opacity"
            value={Math.round(settings.opacity * 100)} onChange={(e) => apply({ opacity: Number(e.target.value) / 100 })} />
        </Stack>
      )}
      <Stack gap={1} alignItems="center">
        <Text fontSize="xs">Line</Text>
        <Input boxSize="40px" aria-label="Line width" value={settings.strokeWidth}
          onChange={(e) => {
            const width = Number(e.target.value);
            if (e.target.value === "" || !Number.isFinite(width) || width < 0 || width > 50) return;
            apply({ strokeWidth: width });
          }} />
      </Stack>
      {settings.shape === "polygon" && (
        <Text fontSize="xs" color="gray.400" maxW="200px">
          Click each corner. Double-click or Enter closes it, Backspace takes a corner back, Esc drops it.
        </Text>
      )}
      <DListItemButton label="Exit" icon={IoMdClose} color="red" variant="elevated"
        onClick={() => ClientMediator.sendCommand("BattleMap", "SetSimpleCreateMode", { contextId: battleMapId, enabled: false })} />
    </Flex>
  );
};

export default AreaOptions;
