import * as React from "react";
import { HStack, Input, Text } from "@chakra-ui/react";
import { FaRuler } from "@react-icons/all-files/fa/FaRuler";
import { FaRegCircle } from "@react-icons/all-files/fa/FaRegCircle";
import { FaPlay } from "@react-icons/all-files/fa/FaPlay";
import { FaVectorSquare } from "@react-icons/all-files/fa/FaVectorSquare";
import { FaTrash } from "@react-icons/all-files/fa/FaTrash";
import { Switch } from "../../../ui/switch";
import ClientMediator from "../../../../ClientMediator";
import DListItemButton from "../../../uiComponents/base/List/ListItemDetails/DListItemButton";
import { getDrawToolSettings, rememberDrawToolSetting } from "../../../BattleMap/drawToolSettings";
import { IconChoice, OptionRow, ToolOptions } from "./ToolOptionsLayout";

// The Measure tool (Tools panel → Measure): a line, a radius, a cone or a square, shown to
// the others as you drag unless switched off, gone when released unless kept. Areas light up
// the tokens they cover (on this screen). Starts from what it was last set to in this
// browser (drawToolSettings "Measure").

// type: SetMeasureMode's (the line is its default, no type).
export const MEASURE_SHAPES = [
  { value: "line", label: "Line", icon: <FaRuler />, type: undefined },
  { value: "circle", label: "Radius", icon: <FaRegCircle />, type: "Circle" },
  { value: "cone", label: "Cone", icon: <FaPlay style={{ transform: "rotate(270deg)" }} />, type: "Cone" },
  { value: "rect", label: "Square", icon: <FaVectorSquare />, type: "Rect" },
];

const shapeOf = (value) => MEASURE_SHAPES.find((s) => s.value === value) ?? MEASURE_SHAPES[0];

export const measureToolSettings = () => ({
  shape: "line",
  visibleToOthers: true,
  keep: false,
  highlightTokens: true,
  coneAngle: 53, // D&D 5e's cone: as wide as it is long
  ...getDrawToolSettings("Measure"),
});

/** Turns the Measure tool on (or on again, after its shape changed), with its options panel. */
export function startMeasureTool(battleMapId, playerColor) {
  const settings = measureToolSettings();
  const shape = shapeOf(settings.shape);
  ClientMediator.sendCommand("BattleMap", "SetMeasureMode", { contextId: battleMapId, enabled: false });
  return ClientMediator.sendCommand("BattleMap", "SetMeasureMode", {
    contextId: battleMapId,
    enabled: true,
    playerColor,
    type: shape.type,
    options: {
      visibleToOthers: settings.visibleToOthers,
      dissappearAfter: settings.keep,
      highlightTokens: settings.highlightTokens,
      coneAngle: settings.coneAngle,
    },
    overlayContent: <MeasureOptions key={`${battleMapId}_Measure_${shape.value}`} battleMapId={battleMapId} playerColor={playerColor} />,
  });
}

const Toggle = ({ label, checked, onChange }) => (
  <Switch size="sm" checked={checked} inputProps={{ "aria-label": label }} onCheckedChange={(e) => onChange(e.checked)} />
);

export const MeasureOptions = ({ battleMapId, playerColor }) => {
  const [settings, setSettings] = React.useState(measureToolSettings);
  const [angle, setAngle] = React.useState(String(settings.coneAngle));

  const send = (command, data = {}) => ClientMediator.sendCommand("BattleMap", command, { contextId: battleMapId, ...data });
  // The live measuring's options (canvas.measure): a change applies to the next measurement.
  const live = (name, value) => {
    const measure = send("GetMeasureOptions");
    if (measure) measure[name] = value;
  };

  const apply = (patch) => {
    setSettings((s) => ({ ...s, ...patch }));
    Object.entries(patch).forEach(([name, value]) => rememberDrawToolSetting("Measure", name, value));
    if (patch.shape && patch.shape !== settings.shape) startMeasureTool(battleMapId, playerColor);
  };

  const shape = settings.shape;
  const isArea = shape !== "line";

  return (
    <ToolOptions className="nm_measureOptions" onExit={() => send("SetMeasureMode", { enabled: false })}>
      <OptionRow label="Shape">
        <IconChoice options={MEASURE_SHAPES} value={shape} label="Shape" onChange={(value) => apply({ shape: value })} />
      </OptionRow>
      {shape === "cone" && (
        <OptionRow label="Angle">
          <HStack gap={1}>
            <Input size="xs" width="56px" aria-label="Cone angle" value={angle}
              onChange={(e) => {
                setAngle(e.target.value);
                const value = parseInt(e.target.value, 10);
                if (!Number.isFinite(value) || value <= 0 || value >= 360) return;
                live("coneAngle", value);
                apply({ coneAngle: value });
              }} />
            <Text fontSize="xs">°</Text>
          </HStack>
        </OptionRow>
      )}
      <OptionRow label="Visible to others">
        <Toggle label="Visible to others" checked={settings.visibleToOthers}
          onChange={(on) => {
            // What the others already see of it goes when it's hidden.
            if (!on) send("CleanPreviews");
            live("visibleToOthers", on);
            apply({ visibleToOthers: on });
          }} />
      </OptionRow>
      <OptionRow label="Keep on map" help="Measurements stay until cleaned, instead of going when released. Never saved: a reload clears them.">
        <HStack gap={2}>
          <Toggle label="Keep on map" checked={settings.keep}
            onChange={(on) => {
              send("CleanPreviews");
              live("dissappearAfter", on);
              apply({ keep: on });
            }} />
          {settings.keep && (
            <DListItemButton label="Clean" icon={FaTrash} color="red" variant="elevated" onClick={() => send("CleanPreviews")} />
          )}
        </HStack>
      </OptionRow>
      {isArea && (
        <OptionRow label="Highlight tokens" help="Lights up the tokens the area covers, on your screen.">
          <Toggle label="Highlight tokens" checked={settings.highlightTokens}
            onChange={(on) => {
              live("highlightTokens", on);
              apply({ highlightTokens: on });
            }} />
        </OptionRow>
      )}
    </ToolOptions>
  );
};

export default MeasureOptions;
