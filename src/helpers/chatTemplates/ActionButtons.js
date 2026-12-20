import * as React from "react";
import { Button, Flex } from "@chakra-ui/react";
import ClientMediator from "../../ClientMediator";

// Follow-up buttons attached to a chat message (e.g. "Roll Damage" after an attack roll).
// Each carries its own baked-in args, so clicking it doesn't need any of this
// component's own state — it just re-fires the action over the same transport
// a card's Api.FireAction would use.
export const ActionButtons = ({ actions }) => {
  const [usedIndices, setUsedIndices] = React.useState(() => new Set());

  if (!actions?.length) return null;

  const fire = (action, index) => {
    ClientMediator.sendCommand("Action", "Run", { name: action.actionName, args: action.args ?? {} });
    setUsedIndices((prev) => new Set(prev).add(index));
  };

  return (
    <Flex direction="row" flexWrap="wrap" gap="6px" mt="6px">
      {actions.map((action, index) => (
        <Button
          key={index}
          size="xs"
          disabled={usedIndices.has(index)}
          onClick={() => fire(action, index)}
        >
          {action.label || "Roll"}
        </Button>
      ))}
    </Flex>
  );
};
