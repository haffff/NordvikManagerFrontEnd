import * as React from "react";
import { Button, Flex, Input, NativeSelect, Text } from "@chakra-ui/react";
import { FaRobot } from "@react-icons/all-files/fa/FaRobot";
import { ActiveTransportManager as WebSocketManagerInstance } from "../../../helpers/transport";

export const AI_PLAYER_COLOR = "#805ad5";

/**
 * GMs add an AI player: a player with no account that an AI client acts as (Connect an AI).
 * It starts with read-only rights; the GM gives it more like any player. Besides the GMs,
 * one player may drive it (`ownerPlayerId`). The server answers with agent_player_add to
 * everyone, or an error toast.
 */
export const AddAiPlayerForm = ({ humans }) => {
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [owner, setOwner] = React.useState("");

  const trimmed = name.trim();
  const add = (e) => {
    e.preventDefault();
    if (!trimmed) return;
    WebSocketManagerInstance.Send({
      command: "agent_player_add",
      data: { name: trimmed, color: AI_PLAYER_COLOR, ownerPlayerId: owner || null },
    });
    setName("");
    setOwner("");
    setOpen(false);
  };

  if (!open) {
    return (
      <Button size="xs" variant="ghost" alignSelf="flex-start" m={2} onClick={() => setOpen(true)}>
        <FaRobot /> Add AI player
      </Button>
    );
  }

  return (
    <Flex as="form" direction="column" gap={2} p={2} onSubmit={add} className="nm_addAiPlayer">
      <Text fontSize="xs" color="gray.400">
        A player an AI app acts as. It can only read the game until you give it more rights in its settings.
      </Text>
      <Input size="xs" placeholder="Name, e.g. Narrator" aria-label="AI player name" maxLength={50}
        value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      <NativeSelect.Root size="xs">
        <NativeSelect.Field aria-label="Who else may connect an AI as it" value={owner} onChange={(e) => setOwner(e.target.value)}>
          <option value="">Only GMs connect an AI as it</option>
          {humans.map((p) => (
            <option key={p.id} value={p.id}>{`GMs and ${p.name}`}</option>
          ))}
        </NativeSelect.Field>
        <NativeSelect.Indicator />
      </NativeSelect.Root>
      <Flex gap={2} justify="flex-end">
        <Button size="xs" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
        <Button size="xs" type="submit" disabled={!trimmed}>Add</Button>
      </Flex>
    </Flex>
  );
};

export default AddAiPlayerForm;
