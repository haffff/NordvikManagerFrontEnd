import * as React from "react";
import { Box, HStack, Input, NativeSelect, Text, Textarea } from "@chakra-ui/react";
import { Switch } from "../../../../ui/switch";
import CommandExecutionHelper from "../../../../../helpers/CommandExecutionHelper";
import { T } from "../ActionEditor/editorTheme";
import { settingProblem } from "./actionSettings";

// One setting of an action, as a form field: used by the template browser and by the action
// editor's Settings tab.

// Settings that hold an id, picked by name: the lists the step fields pick from.
const PICKERS = { sound: "audioresourceid", material: "resourceid", playlist: "playlistid", map: "mapid", layout: "layoutid" };

const usePicks = (type) => {
  const [picks, setPicks] = React.useState([]);
  React.useEffect(() => {
    if (!PICKERS[type]) return undefined;
    let cancelled = false;
    Promise.resolve(CommandExecutionHelper.GetArgCompletions(PICKERS[type]))
      .then((list) => { if (!cancelled && Array.isArray(list)) setPicks(list.map((o) => ({ value: String(o.value), label: o.label ?? String(o.value) }))); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [type]);
  return picks;
};

const Select = ({ label, value, onChange, options, empty }) => (
  <NativeSelect.Root size="sm">
    <NativeSelect.Field aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {empty && <option value="">{empty}</option>}
      {/* One that's gone (or not loaded yet) stays selected, not silently swapped for another. */}
      {value && !options.some((o) => o.value === value) && <option value={value}>{value}</option>}
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </NativeSelect.Field>
    <NativeSelect.Indicator />
  </NativeSelect.Root>
);

const Control = ({ setting, value, onChange, onBlur }) => {
  const picks = usePicks(setting.type);
  const label = setting.label ?? setting.key;
  const input = { size: "sm", "aria-label": label, value, onBlur, onChange: (e) => onChange(e.target.value) };
  if (PICKERS[setting.type]) return <Select label={label} value={value} onChange={onChange} options={picks} empty="(none)" />;
  switch (setting.type) {
    case "choice": return <Select label={label} value={value} onChange={onChange} options={(setting.options ?? []).map((o) => ({ value: o, label: o }))} empty={value ? null : "(pick one)"} />;
    case "longText": return <Textarea {...input} rows={4} />;
    case "number": return <Input {...input} type="number" step="any" min={setting.min} max={setting.max} />;
    case "dice": return <Input {...input} fontFamily="mono" placeholder="2d6+3" />;
    case "color": return (
      <HStack gap={2}>
        <Input {...input} aria-label={`${label}: pick`} type="color" w="48px" p={1} value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"} />
        <Input {...input} placeholder="#e94560" />
      </HStack>
    );
    default: return <Input {...input} />;
  }
};

export const SettingField = ({ setting, value, onChange, onBlur }) => {
  const problem = settingProblem(setting, value);
  const label = (
    <Text fontSize="xs" color="gray.300" fontWeight="medium" mb="2px">
      {setting.label ?? setting.key}{setting.required && <Text as="span" color={T.missing}> *</Text>}
    </Text>
  );
  const help = setting.help && <Text fontSize="2xs" color={T.muted} mt="2px">{setting.help}</Text>;
  if (setting.type === "yesNo") {
    return (
      <HStack justify="space-between" gap={3}>
        <Box>{label}{help}</Box>
        <Switch inputProps={{ "aria-label": setting.label ?? setting.key }} checked={value === "true"} onCheckedChange={(e) => { onChange(e.checked ? "true" : "false"); onBlur?.(); }} />
      </HStack>
    );
  }
  return (
    <Box>
      {label}
      <Control setting={setting} value={value} onChange={onChange} onBlur={onBlur} />
      {problem && <Text fontSize="2xs" color="red.300" mt="2px">{problem}</Text>}
      {help}
    </Box>
  );
};

export default SettingField;
