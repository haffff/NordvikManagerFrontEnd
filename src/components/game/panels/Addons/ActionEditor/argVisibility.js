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
