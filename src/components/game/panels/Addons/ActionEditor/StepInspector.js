import * as React from "react";
import { Badge, Box, Button, Flex, HStack, Input, Text } from "@chakra-ui/react";
import { FaExchangeAlt } from "@react-icons/all-files/fa/FaExchangeAlt";
import { StepField } from "./StepField";
import { StepPicker } from "./StepPicker";
import { VariablesPanel } from "./VariablesPanel";
import { T, categoryColor } from "./editorTheme";

// Editing panel for the selected step: its type, what it does, and one field per argument.
// After a traced run it also shows the variables as they were when this step finished.

// Arguments with a ShowIf condition only appear when the controlling field matches one of
// the values it lists ("rect|line"). An empty controlling field counts as its default (an
// empty Shape is a circle); one holding a token could be anything, so the argument shows.
// An argument may have several (`conditions`: Operation "Add" and Shape "cone"): all must hold.
// Older servers send only one, as conditionField / conditionValue.
const conditionHolds = (field, value, data, args) => {
  const expected = String(value).toLowerCase().split("|");
  let actual = data?.[field];
  if (typeof actual === "boolean") return expected.includes("true") ? actual : !actual;
  if (actual == null || actual === "") actual = args.find((a) => a.name === field)?.default ?? "";
  const text = String(actual).trim().toLowerCase();
  return text.includes("%") || expected.includes(text);
};

export function isArgVisible(arg, data, args = []) {
  const conditions = Array.isArray(arg.conditions) && arg.conditions.length
    ? arg.conditions.map((c) => [c?.field, c?.value])
    : [[arg.conditionField, arg.conditionValue]];
  return conditions.every(([field, value]) => !field || value == null || conditionHolds(field, value, data, args));
}

const formatValue = (v) => {
  if (v === null || v === undefined) return "null";
  if (typeof v === "string") return v;
  try { return JSON.stringify(v); } catch { return String(v); }
};

const LastRun = ({ trace }) => {
  const vars = trace?.variables;
  if (!vars) return null;
  const entries = Object.entries(vars);
  return (
    <Box mt={4}>
      <Text fontSize="2xs" color={T.muted} textTransform="uppercase" letterSpacing="wider" mb={1}>
        Last run · variables after this step
      </Text>
      <Box borderWidth="1px" borderColor={T.border} borderRadius="md" maxH="220px" overflowY="auto">
        {entries.length === 0 && <Text fontSize="xs" color={T.faint} p={2}>No variables.</Text>}
        {entries.map(([k, v]) => (
          <HStack key={k} px={2} py="2px" gap={2} align="baseline" borderBottomWidth="1px" borderColor={T.border}>
            <Text fontSize="xs" fontFamily="mono" color={T.token} flexShrink={0}>{k}</Text>
            <Text fontSize="xs" fontFamily="mono" color={T.text} wordBreak="break-all">{formatValue(v)}</Text>
          </HStack>
        ))}
      </Box>
    </Box>
  );
};

export const StepInspector = ({
  step, index, def, stepDefinitions, variables, knownNames, actionOptions, trace, values,
  onChangeType, onChangeData, onFieldBlur,
}) => {
  const [picking, setPicking] = React.useState(false);
  // The field last edited: a variable clicked in the list below goes into it.
  const [activeField, setActiveField] = React.useState(null);
  React.useEffect(() => { setActiveField(null); }, [step?.id]);

  if (!step) {
    return (
      <Flex h="100%" align="center" justify="center" p={6}>
        <Text fontSize="sm" color={T.faint} textAlign="center">Select a step to edit it,<br />or add one with “Add step”.</Text>
      </Flex>
    );
  }

  const data = step.Data ?? {};
  // Blocks (Then / Else / Do) are edited in the step list, under their step.
  const args = (def?.arguments ?? []).filter((a) => isArgVisible(a, data, def?.arguments) && (a.type ?? "").toLowerCase() !== "steps");
  const field = (name) => ({
    value: data[name],
    onChange: (v) => onChangeData(name, v),
    onBlur: onFieldBlur,
  });

  return (
    <Box p={3}>
      <HStack gap={2} mb={1}>
        <Text fontSize="xs" color={T.faint}>Step {index}</Text>
        {def && <Badge size="sm" variant="subtle" colorPalette={categoryColor(def.category)}>{def.category}</Badge>}
      </HStack>
      <HStack justify="space-between" mb={1}>
        <Text fontSize="md" color="white" fontWeight="semibold">{def?.name ?? step.Type}</Text>
        <Button size="xs" variant="ghost" onClick={() => setPicking(true)}><FaExchangeAlt /> Change type</Button>
      </HStack>
      {def?.description && <Text fontSize="xs" color={T.muted} mb={3}>{def.description}</Text>}
      {!def && (
        <Text fontSize="xs" color="orange.300" mb={3}>
          Unknown step type “{step.Type}”. The server has no step with this name, so it will be skipped.
        </Text>
      )}

      <Flex direction="column" gap={3}>
        {args.map((arg) => (
          <Box key={arg.name} onFocusCapture={() => setActiveField(arg.name)}>
            <StepField
              arg={arg} {...field(arg.name)}
              variables={variables} knownNames={knownNames} actionOptions={actionOptions}
            />
          </Box>
        ))}

        <Box pt={2} borderTopWidth="1px" borderColor={T.border}>
          <Text fontSize="xs" color="gray.300" mb="2px">Label</Text>
          <Input size="sm" borderColor={T.border} placeholder="Optional name shown above the summary"
            value={data.Label ?? ""} onChange={(e) => onChangeData("Label", e.target.value)} onBlur={onFieldBlur} />
          <Text fontSize="xs" color="gray.300" mb="2px" mt={2}>Comment</Text>
          <Input size="sm" borderColor={T.border} placeholder="Note for whoever edits this next"
            value={data.Comment ?? ""} onChange={(e) => onChangeData("Comment", e.target.value)} onBlur={onFieldBlur} />
        </Box>
      </Flex>

      <LastRun trace={trace} />

      <Box mt={4} pt={2} borderTopWidth="1px" borderColor={T.border}>
        <Text fontSize="xs" color="gray.300" mb={1}>
          Variables here {activeField ? <Text as="span" color={T.faint}>· click to insert into {activeField}</Text>
            : <Text as="span" color={T.faint}>· click a field above, then a variable to insert it</Text>}
        </Text>
        <VariablesPanel variables={variables} values={values}
          onInsert={(token) => {
            if (activeField) onChangeData(activeField, `${data[activeField] ?? ""}${token}`);
            else navigator.clipboard?.writeText?.(token);
          }} />
      </Box>

      <StepPicker
        open={picking} onClose={() => setPicking(false)} stepDefinitions={stepDefinitions}
        onPick={(d) => onChangeType(d.value)}
      />
    </Box>
  );
};

export default StepInspector;
