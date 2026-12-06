import { Input } from "@chakra-ui/react";
import { useEffect, useState } from "react";
import { FaPaintBrush } from "@react-icons/all-files/fa/FaPaintBrush";
import { FaEraser } from "@react-icons/all-files/fa/FaEraser";
import ClientMediator from "../../../../ClientMediator";
import { rememberDrawToolSetting } from "../../../BattleMap/drawToolSettings";
import { DColorPicker } from "../../../uiComponents/settingsComponents/ColorPicker";
import { IconChoice, OptionRow, ToolOptions } from "./ToolOptionsLayout";

const TOOLS = [
  { value: "brush", label: "Brush", icon: <FaPaintBrush /> },
  { value: "eraser", label: "Eraser: drag over strokes to remove them", icon: <FaEraser /> },
];

/** Tools → Draw → Paint: freehand strokes saved on the map, and an eraser for them. */
export const DrawOptions = ({ battleMapId }) => {
  const [color, setColor] = useState("rgba(0,0,0,1)");
  const [width, setWidth] = useState(5);
  const [tool, setTool] = useState("brush");

  const send = (command, data = {}) => ClientMediator.sendCommand("BattleMap", command, { contextId: battleMapId, ...data });

  useEffect(() => {
    const brush = send("GetBrush");
    if (brush) {
      setColor(brush.color);
      setWidth(brush.width);
    }
    setTool(send("GetPaintEraser") ? "eraser" : "brush");
  }, []);

  const handleUpdate = (name, value) => {
    const brush = send("GetBrush");
    if (brush) brush[name] = value;
    rememberDrawToolSetting("Paint", name, value);
  };

  const pickTool = (value) => {
    send("SetPaintEraser", { enabled: value === "eraser" });
    setTool(value);
  };

  const erasing = tool === "eraser";

  return (
    <ToolOptions className="nm_paintOptions" onExit={() => send("SetFreeDrawMode", { enabled: false })}>
      <OptionRow label="Tool"
        help={erasing ? "Removes whole strokes of paint on this layer, for everyone. Other drawings and tokens are left alone." : undefined}>
        <IconChoice options={TOOLS} value={tool} label="Tool" onChange={pickTool} />
      </OptionRow>
      {!erasing && (
        <>
          <OptionRow label="Colour">
            <DColorPicker minimal initColor={color}
              onValueChange={(value) => {
                handleUpdate("color", value);
                setColor(value);
              }} />
          </OptionRow>
          <OptionRow label="Width">
            <Input size="xs" width="56px" aria-label="Brush width" value={width}
              onChange={(e) => {
                const value = Number(e.target.value);
                setWidth(e.target.value);
                if (e.target.value === "" || !Number.isFinite(value) || value <= 0 || value > 100) return;
                handleUpdate("width", value);
              }} />
          </OptionRow>
        </>
      )}
    </ToolOptions>
  );
};
