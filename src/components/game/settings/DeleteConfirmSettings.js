import * as React from "react";
import { Box, Button, HStack, Text } from "@chakra-ui/react";
import Subscribable from "../../uiComponents/base/Subscribable";
import { ActiveTransportManager } from "../../../helpers/transport";

export const LIST_COMMAND = "delete_confirm_list";
export const FORGET_COMMAND = "delete_confirm_forget";

// An addon's prefix, or "" for the game's own actions.
const label = (prefix) => (prefix ? prefix : "This game's own actions");

/**
 * Before an action deletes something (a map, an element, a card...), the server asks whoever
 * started it, or a GM for a hook. "Yes, don't ask again" is kept on the server, for you, in this
 * game, per addon: listed here, each with a way to be asked again.
 */
export const DeleteConfirmSettings = () => {
  const [skipped, setSkipped] = React.useState(null);

  React.useEffect(() => {
    ActiveTransportManager.Send({ command: LIST_COMMAND });
  }, []);

  const onMessage = (event) => {
    if (event.command === LIST_COMMAND) {
      setSkipped(Array.isArray(event.data) ? event.data.filter((p) => typeof p === "string") : []);
    } else if (event.command === FORGET_COMMAND && typeof event.data?.prefix === "string") {
      const forgotten = event.data.prefix;
      setSkipped((list) => (list ?? []).filter((p) => p !== forgotten));
    }
  };

  const askAgain = (prefix) => ActiveTransportManager.Send({ command: FORGET_COMMAND, data: { prefix } });

  return (
    <Subscribable commandPrefix="delete_confirm" onMessage={onMessage}>
      <Box p={2} className="nm_deleteConfirmSettings">
        <Text fontSize="sm" mb={2}>Deleting from actions</Text>
        <Text fontSize="xs" color="fg.muted" mb={2}>
          Before an action deletes something, you're asked first. Where you chose "don't ask again", it goes ahead
          without asking:
        </Text>
        {skipped === null ? (
          <Text fontSize="xs" color="fg.muted">Loading…</Text>
        ) : skipped.length === 0 ? (
          <Text fontSize="xs" color="fg.muted">Every action asks.</Text>
        ) : (
          skipped.map((prefix) => (
            <HStack key={prefix || "(own)"} justify="space-between" py={1}>
              <Text fontSize="sm">{label(prefix)}</Text>
              <Button size="2xs" variant="outline" onClick={() => askAgain(prefix)}>Ask again</Button>
            </HStack>
          ))
        )}
      </Box>
    </Subscribable>
  );
};

export default DeleteConfirmSettings;
