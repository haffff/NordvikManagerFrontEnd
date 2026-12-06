import { useEffect, useState } from "react";
import ClientMediator from "../../../../ClientMediator";
import { rememberDrawToolSetting } from "../../../BattleMap/drawToolSettings";
import { DColorPicker } from "../../../uiComponents/settingsComponents/ColorPicker";
import { OptionRow, ToolOptions } from "./ToolOptionsLayout";

const HOW =
  "Click on the map and type. Click elsewhere or press Esc when done; nothing typed, nothing added. Drag instead of clicking to make the letters as tall as the drag.";

/** Tools → Draw → Text: its colours, for the next text placed (its size comes from the drag). */
export const AddTextOptions = ({ battleMapId }) => {
  const [fill, setFill] = useState("rgba(0,0,0,1)");
  const [stroke, setStroke] = useState("rgba(0,0,0,1)");

  const element = () => ClientMediator.sendCommand("BattleMap", "GetCreateElement", { contextId: battleMapId });

  useEffect(() => {
    const text = element();
    if (text) {
      setFill(text.fill);
      setStroke(text.stroke);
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
      <OptionRow label="Colour" help={HOW}>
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
