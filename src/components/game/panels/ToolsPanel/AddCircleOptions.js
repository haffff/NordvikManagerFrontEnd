import { Box, Flex, Input, Stack, Text } from "@chakra-ui/react";
import { useEffect, useState } from "react";
import DListItemButton from "../../../uiComponents/base/List/ListItemDetails/DListItemButton";
import { IoMdClose } from "@react-icons/all-files/io/IoMdClose";
import { IoMdExit } from "@react-icons/all-files/io/IoMdExit";
import ClientMediator from "../../../../ClientMediator";
import { rememberDrawToolSetting } from "../../../BattleMap/drawToolSettings";
import { MdLineWeight } from "@react-icons/all-files/md/MdLineWeight";
import { MdCircle } from "../../../uiComponents/icons/extraIcons";
import { MdOutlineFormatColorFill } from "../../../uiComponents/icons/extraIcons";
import { MdBorderColor } from "@react-icons/all-files/md/MdBorderColor";
import { DColorPicker } from "../../../uiComponents/settingsComponents/ColorPicker";
import { DWrapItem } from "../../../uiComponents/base/DWrapItem";

export const AddCircleOptions = ({ battleMapId }) => {
  const [fillColor, setFillColor] = useState("rgba(0,0,0,1)");
  const [strokeColor, setStrokeColor] = useState("rgba(0,0,0,1)");
  const [lineWidth, setLineWidth] = useState(1);
  useEffect(() => {
    let element = ClientMediator.sendCommand("BattleMap", "GetCreateElement", {
      contextId: battleMapId,
    });

    if (element) {
      setFillColor(element.fill);
      setStrokeColor(element.stroke);
    }
    return () => {};
  }, []);

  const handleUpdate = (name, value) => {
    let element = ClientMediator.sendCommand("BattleMap", "GetCreateElement", {
      contextId: battleMapId,
    });
    element[name] = value;
    rememberDrawToolSetting("Circle", name, value);
  };

  return (
    <Flex gap={"10px"} direction={"row"}>
      <Stack alignItems={"center"}>
        <Text>
          <MdOutlineFormatColorFill />
        </Text>
        <DColorPicker
          minimal
          onValueChange={(color) => {
            handleUpdate("fill", color);
            setFillColor(color);
          }}
          initColor={fillColor}
        />
      </Stack>
      <Stack alignItems={"center"}>
        <Text>
          <MdBorderColor />
        </Text>
        <DColorPicker
          minimal
          onValueChange={(color) => {
            handleUpdate("stroke", color);
            setStrokeColor(color);
          }}
          initColor={strokeColor}
        />
      </Stack>
      <Stack alignItems={"center"}>
        <Text>
          <MdLineWeight />
        </Text>
        <Input
          boxSize={"40px"}
          variant={"outline"}
          value={lineWidth}
          onChange={(e) => {
            //Check if number
            if (isNaN(e.target.value) || e.target.value < 0) {
              return;
            }

            handleUpdate("strokeWidth", e.target.value);
            setLineWidth(e.target.value);
          }}
        />
      </Stack>
      <Stack alignItems={"center"}>
        <DWrapItem
          tooltip={"Exit"}
          boxSize={"35px"}
          padding={"1px !important"}
          color={"#ff0000"}
          backgroundColor={"rgba(0,0,0,0)"}
          onClick={() => {
            ClientMediator.sendCommand("BattleMap", "SetSimpleCreateMode", {
              contextId: battleMapId,
              enabled: false,
            });
          }}
        >
          {<IoMdClose />}
        </DWrapItem>
      </Stack>
    </Flex>
  );
};
