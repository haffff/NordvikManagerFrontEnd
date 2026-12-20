import * as React from "react";
import { Box, Text } from "@chakra-ui/react";
import themeColors from "../themeColors";
import { asText } from "./asText";
import { ActionButtons } from "./ActionButtons";

// Renders the backend's "BigNumber" chat template (SendChat with Template "BigNumber"):
// one value shown large, with an optional title and message.
export const BigNumberChatTemplate = ({ object }) => {
  const title   = asText(object?.title);
  const number  = String(asText(object?.number) ?? ""); // text, so a 0 shows too
  const message = asText(object?.message);
  if (!title && !number && !message) return null;

  return (
    <Box
      borderRadius="6px"
      borderWidth="1px"
      borderColor={object.borderColor || themeColors.border}
      bg={object.color || themeColors.surfaceRaised}
      px="10px"
      py="8px"
      my="2px"
      maxW="100%"
    >
      {title && (
        <Text fontSize="12px" fontWeight="bold" color={themeColors.text} mb="4px">
          {title}
        </Text>
      )}
      {number && (
        <Text fontSize="32px" fontWeight="bold" lineHeight="1.2" textAlign="center" color={themeColors.text} overflowWrap="anywhere">
          {number}
        </Text>
      )}
      {message && (
        <Text fontSize="12px" color={themeColors.textMuted} whiteSpace="pre-wrap">
          {message}
        </Text>
      )}
      <ActionButtons actions={object.actions} />
    </Box>
  );
};
