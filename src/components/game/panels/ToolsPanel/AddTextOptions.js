import { useEffect, useState } from "react";
import { NativeSelect } from "@chakra-ui/react";
import ClientMediator from "../../../../ClientMediator";
import { rememberDrawToolSetting } from "../../../BattleMap/drawToolSettings";
import { DColorPicker } from "../../../uiComponents/settingsComponents/ColorPicker";
import { OptionRow, ToolOptions } from "./ToolOptionsLayout";

// Every player's browser draws the text with its own fonts: only ones nearly every system
// has, each with fallbacks (fabric passes a list with commas to the canvas as it is).
export const TEXT_FONTS = [
  { value: "Times New Roman", label: "Classic serif" },
  { value: "'Palatino Linotype', 'Book Antiqua', Palatino, serif", label: "Old book" },
  { value: "Georgia, 'Times New Roman', serif", label: "Georgia" },
  { value: "Arial, Helvetica, sans-serif", label: "Plain" },
  { value: "Impact, 'Arial Black', sans-serif", label: "Bold headline" },
  { value: "'Courier New', Courier, monospace", label: "Typewriter" },
  { value: "'Comic Sans MS', 'Comic Neue', cursive", label: "Handwritten" },
];

const HOW =
  "Click on the map and type. Click elsewhere or press Esc when done; nothing typed, nothing added. Drag instead of clicking to make the letters as tall as the drag.";

/** Tools → Draw → Text: its font and colours, for the next text placed (its size comes from the drag). */
export const AddTextOptions = ({ battleMapId }) => {
  const [fill, setFill] = useState("rgba(0,0,0,1)");
  const [stroke, setStroke] = useState("rgba(0,0,0,1)");
  const [fontFamily, setFontFamily] = useState(TEXT_FONTS[0].value);

  const element = () => ClientMediator.sendCommand("BattleMap", "GetCreateElement", { contextId: battleMapId });

  useEffect(() => {
    const text = element();
    if (text) {
      setFill(text.fill);
      setStroke(text.stroke);
      if (text.fontFamily) setFontFamily(text.fontFamily);
    }
  }, []);

  const handleUpdate = (name, value) => {
    const text = element();
    if (text) text[name] = value;
    rememberDrawToolSetting("Text", name, value);
  };

  return (
    <ToolOptions className="nm_textOptions"
      onExit={() => ClientMediator.sendCommand("BattleMap", "SetSimpleCreateMode", { contextId: battleMapId, enabled: false })}>
      <OptionRow label="Font" help={HOW}>
        <NativeSelect.Root size="xs">
          <NativeSelect.Field aria-label="Font" value={fontFamily} fontFamily={fontFamily}
            onChange={(e) => {
              handleUpdate("fontFamily", e.target.value);
              setFontFamily(e.target.value);
            }}>
            {/* a font picked elsewhere (an addon, an older list) stays shown */}
            {!TEXT_FONTS.some((f) => f.value === fontFamily) && <option value={fontFamily}>{fontFamily}</option>}
            {TEXT_FONTS.map((f) => (
              <option key={f.value} value={f.value} style={{ fontFamily: f.value }}>{f.label}</option>
            ))}
          </NativeSelect.Field>
          <NativeSelect.Indicator />
        </NativeSelect.Root>
      </OptionRow>
      <OptionRow label="Colour">
        <DColorPicker minimal initColor={fill}
          onValueChange={(color) => {
            handleUpdate("fill", color);
            setFill(color);
          }} />
      </OptionRow>
      <OptionRow label="Outline">
        <DColorPicker minimal isAbsolute initColor={stroke}
          onValueChange={(color) => {
            handleUpdate("stroke", color);
            setStroke(color);
          }} />
      </OptionRow>
    </ToolOptions>
  );
};
