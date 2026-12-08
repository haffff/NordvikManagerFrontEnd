import * as React from "react";
import { Alert, Card, Field, FieldErrorText, Flex, HStack, Heading, Separator, Stack, Tabs } from "@chakra-ui/react";
import { HelpIcon } from "../../uiComponents/base/HelpIcon";

// The look of every settings tab: titled groups (SettingsGroup) of cards, one setting each
// (SettingFieldCard / SettingCard), in a scrolling column (SettingsColumn), with buttons below
// (SettingsActions). SettingsPanel builds its tabs from these; hand-built tabs (the AI tab) use
// them directly. Kept free of the inputs, so using them pulls in nothing else.

// ─── Field card wrapper ────────────────────────────────────────────────────────

// One setting in its own card: its label (with ⓘ help: editable.toolTip, editable.docUrl), then
// its control. Settings built by hand (the AI tab) use it too, so every settings tab looks alike.
export const SettingFieldCard = ({ fieldKey, editable, disabled, validationError, children }) => (
  <Card.Root
    key={fieldKey}
    data-testid={`setting-card-${fieldKey}`}
    style={{
      // Game themes set these (a light theme would show grey boxes otherwise).
      backgroundColor: "var(--nordvik-surface-card, rgba(40,40,40,0.5))",
      color: "var(--nordvik-text-color, white)",
      opacity: disabled ? 0.5 : 1,
      transition: "opacity 0.15s ease",
    }}
    variant="outline"
    padding={3}
    margin={1}
    size="sm"
  >
    <Field.Root invalid={!!validationError} required={editable.required} disabled={disabled}>
      <Field.Label fontWeight="medium" fontSize="sm" color="gray.200">
        {editable.label}
        <Field.RequiredIndicator />
        <HelpIcon text={editable.toolTip} docUrl={editable.docUrl} />
      </Field.Label>
      {validationError && (
        <FieldErrorText fontSize="xs">
          <Field.ErrorIcon boxSize="14px" />
          {validationError}
        </FieldErrorText>
      )}
      {children}
    </Field.Root>
  </Card.Root>
);

// The same card for a setting built by hand: <SettingCard id label help docUrl>control</SettingCard>.
// A note under the control: <Field.HelperText> (it's inside the card's Field).
export const SettingCard = ({ id, label, help, docUrl, disabled, error, children }) => (
  <SettingFieldCard fieldKey={id} editable={{ label, toolTip: help, docUrl }} disabled={disabled} validationError={error}>
    {children}
  </SettingFieldCard>
);

// The column the cards of a hand-built settings tab sit in, as SettingsPanel's.
export const SettingsColumn = ({ children, ...props }) => (
  <Flex overflowY="auto" overflowX="hidden" direction="column" flex="1" width="100%" height="100%" pb={2} gap={1} {...props}>
    {children}
  </Flex>
);

// A row of buttons under a group's cards (its Save), as SettingsPanel's footer.
export const SettingsActions = ({ children }) => (
  <HStack gap={2} px={2} pt={2} mt={1} borderTop="1px solid" borderColor="whiteAlpha.100">
    {children}
  </HStack>
);

// ─── Group of settings ─────────────────────────────────────────────────────────

// A titled group of setting cards: the title, then a line to the right.
export const SettingsGroup = ({ title, children }) => (
  <Stack gap={0} mt={2}>
    <HStack px={3} py={1} gap={2}>
      <Heading size="sm" color="gray.300" whiteSpace="nowrap">
        {title}
      </Heading>
      <Separator flex="1" borderColor="whiteAlpha.200" />
    </HStack>
    {children}
  </Stack>
);

// Why the settings below can't be used here (the server's setup, not a choice in this game):
// shown above the greyed-out cards, as a short explanation.
export const SettingsNotice = ({ title, children, status = "info" }) => (
  <Alert.Root status={status} variant="subtle" size="sm" mx={1} my={1} width="auto" className="nm_settingsNotice">
    <Alert.Indicator />
    <Alert.Content>
      {title && <Alert.Title fontSize="sm">{title}</Alert.Title>}
      <Alert.Description fontSize="xs">{children}</Alert.Description>
    </Alert.Content>
  </Alert.Root>
);

// ─── Tabs ──────────────────────────────────────────────────────────────────────

// The tabs of a settings window (game, map, element, card) fill it, and each tab fits in what's
// left under the tab row (SettingsTabContent). So a tab that is one SettingsPanel scrolls only its
// fields and keeps its Save in view at the bottom, as the player settings do; a tab with more in it
// scrolls as a whole. (Without this the window itself scrolled, Save included.)
export const SettingsTabsRoot = ({ children, ...props }) => (
  <Tabs.Root flex="1" minHeight={0} display="flex" flexDirection="column" {...props}>
    {children}
  </Tabs.Root>
);

// One tab of a SettingsTabsRoot: a column, so a settings form (a SettingsPanel) shrinks to scroll
// its own fields and what's under it (the card's Template, "Update from template") stays in view
// instead of below the fold. Such a form keeps some height; past that the tab scrolls as a whole.
// The display only applies to the shown tab: Chakra hides the others with the hidden attribute.
const tabColumn = {
  "&:not([hidden])": { display: "flex", flexDirection: "column" },
  "& > .nm_basePanel:not(:only-child)": { minHeight: "240px" },
};

export const SettingsTabContent = ({ children, ...props }) => (
  <Tabs.Content flex="1" minHeight={0} overflowY="auto" css={tabColumn} {...props}>
    {children}
  </Tabs.Content>
);

// The tab row of a settings window (game, map, element, card): one line of short labels that
// scrolls sideways when the window is narrow, instead of wrapping or running past its edge.
export const SettingsTabsList = ({ children, ...props }) => (
  <Tabs.List
    className="nm_settingsTabs"
    flexWrap="nowrap"
    overflowX="auto"
    overflowY="hidden"
    css={{
      scrollbarWidth: "thin",
      "& [role=tab]": { flexShrink: 0, whiteSpace: "nowrap" },
    }}
    {...props}
  >
    {children}
  </Tabs.List>
);
