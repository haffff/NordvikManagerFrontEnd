import * as React from "react";
import { Badge, Box, Button, HStack, Icon, Input, NativeSelect, Text } from "@chakra-ui/react";
import { IoMdAdd } from "@react-icons/all-files/io/IoMdAdd";
import { ActiveTransportManager as WebSocketManagerInstance } from "../../../helpers/transport";
import CommandFactory from "../../BattleMap/Factories/CommandFactory";
import { useCustomLayers } from "../../uiComponents/hooks/useCustomLayers";
import { FaEye } from "@react-icons/all-files/fa/FaEye";
import { FaEyeSlash } from "@react-icons/all-files/fa/FaEyeSlash";
import { FaBan } from "@react-icons/all-files/fa/FaBan";
import { layerFlagUpdate, layerState } from "../../BattleMap/Helpers/layerVisibility";
import { IconChoice } from "../panels/ToolsPanel/ToolOptionsLayout";

// One row for an existing custom layer: name (rename on blur), who sees it,
// move up/down, remove.
const LayerRow = React.memo(({ row, propertyId, canMoveUp, canMoveDown, onRemove, onMove }) => {
  const [name, setName] = React.useState(row.name);
  React.useEffect(() => { setName(row.name); }, [row.name]);

  const commitRename = () => {
    if (name.trim() && name !== row.name) {
      WebSocketManagerInstance.Send(
        CommandFactory.CreatePropertyListItemUpdateCommand(propertyId, row.id, { name: name.trim() })
      );
    } else {
      setName(row.name);
    }
  };

  return (
    <HStack gap={1} py="2px">
      <Button size="2xs" variant="ghost" disabled={!canMoveUp} onClick={() => onMove(row.id, 1)} aria-label="Move layer up">▲</Button>
      <Button size="2xs" variant="ghost" disabled={!canMoveDown} onClick={() => onMove(row.id, -1)} aria-label="Move layer down">▼</Button>
      <Input
        size="xs"
        variant="flushed"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={commitRename}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      />
      <LayerVisibilityButtons row={row} propertyId={propertyId} />
      <Button
        size="2xs"
        variant="ghost"
        color="red.400"
        onClick={() => onRemove(row.id)}
        aria-label={`Remove layer ${row.name}`}
      >
        ✕
      </Button>
    </HStack>
  );
});

// Who sees the layer: one of three, the chosen one pressed. The icons are the GM-only
// areas' (Tools → Area): an eye for everyone, a crossed-out eye for the GMs only.
const LAYER_VISIBILITY = [
  { value: "visible", label: "Visible to everyone", icon: <FaEye /> },
  { value: "gmOnly", label: "GM only: players don't see it (you see it faded)", icon: <FaEyeSlash /> },
  { value: "hidden", label: "Hidden for everyone", icon: <FaBan /> },
];

const LayerVisibilityButtons = ({ row, propertyId }) => {
  const state = layerState(row);
  return (
    <IconChoice options={LAYER_VISIBILITY} value={state} label={`${row.name}: who sees it`}
      onChange={(next) => {
        if (next !== state) WebSocketManagerInstance.Send(layerFlagUpdate(propertyId, row, next));
      }} />
  );
};

// A Grid/Token/Background row — shown so the GM can see where custom layers sit
// relative to them, but never editable/movable/removable.
const ReservedRow = React.memo(({ row }) => (
  <HStack gap={2} py="2px" pl={1}>
    <Badge size="xs" variant="subtle" colorPalette="gray">Reserved</Badge>
    <Text fontSize="xs" color="gray.400">{row.name}</Text>
  </HStack>
));

export const LayerListEditor = ({ gameId }) => {
  const { propertyId, layers } = useCustomLayers(gameId);
  const [newName, setNewName] = React.useState("");
  const [insertAfterLayerId, setInsertAfterLayerId] = React.useState(null);

  // layers is topmost-first; default the picker to the current topmost row,
  // i.e. "insert above everything" — the old part-1 default behavior.
  const effectiveInsertAfter = insertAfterLayerId ?? layers[0]?.layerId ?? null;

  const handleAdd = () => {
    const name = newName.trim();
    if (!name) return;
    WebSocketManagerInstance.Send(CommandFactory.CreateCustomLayerAddCommand(name, effectiveInsertAfter));
    setNewName("");
  };

  const handleRemove = (itemId) => {
    WebSocketManagerInstance.Send(CommandFactory.CreateCustomLayerRemoveCommand(itemId));
  };

  const handleMove = (itemId, direction) => {
    WebSocketManagerInstance.Send(CommandFactory.CreateCustomLayerMoveCommand(itemId, direction));
  };

  return (
    <Box>
      {layers.map((row, idx) =>
        row.kind === "custom" ? (
          <LayerRow
            key={row.key}
            row={row}
            propertyId={propertyId}
            canMoveUp={idx > 0}
            canMoveDown={idx < layers.length - 1}
            onRemove={handleRemove}
            onMove={handleMove}
          />
        ) : (
          <ReservedRow key={row.key} row={row} />
        )
      )}

      <HStack gap={2} mt={2}>
        <Input
          size="xs"
          variant="flushed"
          placeholder="New layer name"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") handleAdd(); }}
        />
        <NativeSelect.Root size="xs" width="180px">
          <NativeSelect.Field
            value={effectiveInsertAfter !== null ? String(effectiveInsertAfter) : ""}
            onChange={(e) => setInsertAfterLayerId(Number(e.target.value))}
          >
            {layers.map((l) => (
              <option key={l.key} value={l.layerId}>Above: {l.name}</option>
            ))}
          </NativeSelect.Field>
          <NativeSelect.Indicator />
        </NativeSelect.Root>
        <Button size="2xs" variant="outline" onClick={handleAdd}>
          <Icon as={IoMdAdd} mr={1} /> Add layer
        </Button>
      </HStack>

      <Text fontSize="2xs" color="gray.500" mt={1}>
        Removing a layer moves any elements on it back to the Map layer.
      </Text>
      <Text fontSize="2xs" color="gray.500">
        Hidden layers aren't drawn for anyone; GM-only layers are drawn only for those who can edit the game (faded).
      </Text>
    </Box>
  );
};

export default LayerListEditor;
