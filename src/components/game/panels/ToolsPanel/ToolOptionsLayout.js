import * as React from "react";
import { Box, Grid, HStack, IconButton, Text } from "@chakra-ui/react";
import { IoMdClose } from "@react-icons/all-files/io/IoMdClose";
import DListItemButton from "../../../uiComponents/base/List/ListItemDetails/DListItemButton";
import { HelpIcon } from "../../../uiComponents/base/HelpIcon";

// The Draw and Measure tools' option panels (Area, Text, Paint, Measure, Sketch), shown over
// the map while a tool is on:
// one setting per row, its name on the left and the control on the right; below, the
// tool's own buttons (actions: Undo, Clean...) and Exit.

export const ToolOptions = ({ className, onExit, actions, children }) => (
  <Box className={className} minW="220px">
    <Grid templateColumns="auto 1fr" columnGap={3} rowGap={2} alignItems="center">
      {children}
    </Grid>
    <HStack justify="flex-end" mt={2} gap={1} wrap="wrap">
      {actions}
      <DListItemButton label="Exit" icon={IoMdClose} color="red" variant="elevated" onClick={onExit} />
    </HStack>
  </Box>
);

export const OptionRow = ({ label, help, children }) => (
  <>
    <HStack gap={1}>
      <Text fontSize="xs" color="gray.300" whiteSpace="nowrap">{label}</Text>
      {help && <HelpIcon text={help} />}
    </HStack>
    <Box minW={0}>{children}</Box>
  </>
);

/** A choice of icon buttons ({ value, label, icon }); the label is each one's name and tooltip. */
export const IconChoice = ({ options, value, label, onChange }) => (
  <HStack gap={1} role="group" aria-label={label}>
    {options.map((o) => (
      <IconButton key={o.value} size="xs" variant={value === o.value ? "solid" : "outline"} aria-pressed={value === o.value}
        aria-label={o.label} title={o.label} onClick={() => onChange(o.value)}>
        {o.icon}
      </IconButton>
    ))}
  </HStack>
);
