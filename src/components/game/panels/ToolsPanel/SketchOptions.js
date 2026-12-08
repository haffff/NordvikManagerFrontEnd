import { Input } from "@chakra-ui/react";
import { useEffect, useState } from "react";
import DListItemButton from "../../../uiComponents/base/List/ListItemDetails/DListItemButton";
import { FaTrash } from "@react-icons/all-files/fa/FaTrash";
import { FaUndo } from "@react-icons/all-files/fa/FaUndo";
import { FaUsersSlash } from "../../../uiComponents/icons/extraIcons";
import ClientMediator from "../../../../ClientMediator";
import { Switch } from "../../../ui/switch";
import { rememberDrawToolSetting } from "../../../BattleMap/drawToolSettings";
import { DColorPicker } from "../../../uiComponents/settingsComponents/ColorPicker";
import { OptionRow, ToolOptions } from "./ToolOptionsLayout";

/**
 * Options of Tools → Sketch: freehand marks anyone can draw, shown to the others but
 * never saved — a reload, or joining later, starts with none. Remembered in this browser
 * (drawToolSettings "Sketch"); the Tools panel starts the tool from it.
 */
export const SketchOptions = ({ battleMapId }) => {
  const [color, setColor] = useState("rgba(0,0,0,1)");
  const [width, setWidth] = useState(3);
  const [visibleToOthers, setVisibleToOthers] = useState(true);
  // Other players' screens accept "clear everyone's" only from the owner (OnPreviewEnd).
  const isOwner = ClientMediator.sendCommand("Game", "GetCurrentPlayer")?.id === ClientMediator.sendCommand("Game", "GetOwner");

  const send = (command, data = {}) =>
    ClientMediator.sendCommand("BattleMap", command, { contextId: battleMapId, ...data });

  useEffect(() => {
    const brush = send("GetBrush");
    if (brush) {
      setColor(brush.color);
      setWidth(brush.width);
    }
    const options = send("GetSketchOptions");
    if (options) setVisibleToOthers(options.visibleToOthers);
  }, []);

  const updateBrush = (name, value) => {
    const brush = send("GetBrush");
    if (brush) brush[name] = value;
    rememberDrawToolSetting("Sketch", name, value);
  };

  return (
    <ToolOptions className="nm_sketchOptions" onExit={() => send("SetFreeDrawMode", { enabled: false })}
      actions={
        <>
          <DListItemButton label={"Undo"} icon={FaUndo} variant={"elevated"} onClick={() => send("UndoSketch")} />
          <DListItemButton label={"Clean"} icon={FaTrash} color={"red"} variant={"elevated"} onClick={() => send("CleanSketches")} />
          {isOwner && (
            <DListItemButton label={"Clear everyone's"} icon={FaUsersSlash} color={"red"} variant={"elevated"}
              onClick={() => send("CleanSketches", { everyone: true })} />
          )}
        </>
      }>
      <OptionRow label="Colour" help="Sketches are shown to everyone on this map but never saved: a reload, or joining later, starts without them.">
        <DColorPicker minimal initColor={color}
          onValueChange={(value) => {
            updateBrush("color", value);
            setColor(value);
          }} />
      </OptionRow>
      <OptionRow label="Width">
        <Input size="xs" width="56px" aria-label="Sketch width" value={width}
          onChange={(e) => {
            setWidth(e.target.value);
            const value = Number(e.target.value);
            if (e.target.value === "" || !Number.isFinite(value) || value <= 0 || value > 100) return;
            updateBrush("width", value);
          }} />
      </OptionRow>
      <OptionRow label="Visible to others">
        <Switch size="sm" checked={visibleToOthers} inputProps={{ "aria-label": "Visible to others" }}
          onCheckedChange={(e) => {
            const options = send("GetSketchOptions");
            if (options) options.visibleToOthers = e.checked;
            rememberDrawToolSetting("Sketch", "visibleToOthers", e.checked);
            setVisibleToOthers(e.checked);
          }} />
      </OptionRow>
    </ToolOptions>
  );
};
