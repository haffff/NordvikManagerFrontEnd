// Old step types that were folded into another step (the backend's StepAliases, sent with the
// step catalogue as `aliases`: [{ old, new, set: [{ field, value }], rename: [{ from, to }] }]).
// Field names come as values: the WebRTC helper lower-cases every key of an answer.
// An old "ChangeMap" is now "Map" with Operation "Show". The server runs old steps as they
// are; the editor shows them in their new form, so saving the action stores that form.
// Nothing is saved on its own.

const isStepList = (v) => Array.isArray(v) && v.length > 0 && v.every((s) => s && typeof s === "object" && "Type" in s);

const byOld = (aliases) => new Map((aliases ?? []).filter((a) => a?.old && a?.new).map((a) => [a.old, a]));

// The data key of a field, matched without case (the server reads fields that way).
export const keyOf = (data, field) => Object.keys(data).find((k) => k.toLowerCase() === String(field).toLowerCase());

// [name, value] pairs of an alias's list ([{ field, value }]) or, from an older server, its map.
const pairs = (list, a, b) => (Array.isArray(list) ? list.map((x) => [x?.[a], x?.[b]]) : Object.entries(list ?? {}))
  .filter(([name]) => typeof name === "string" && name);

/** An old step's data in the new step's terms (a copy). */
export function translateData(alias, data) {
  const out = { ...(data ?? {}) };
  for (const [from, to] of pairs(alias.rename, "from", "to")) {
    const key = keyOf(out, from);
    if (key === undefined) continue;
    const value = out[key];
    delete out[key];
    out[to] = value;
  }
  for (const [field, value] of pairs(alias.set, "field", "value")) {
    const key = keyOf(out, field);
    if (key !== undefined) delete out[key];
    out[field] = value;
  }
  return out;
}

/**
 * The steps with every old step (inside If / For Each blocks too) in its new form:
 * { steps, count }. Unchanged steps keep their identity; with nothing to upgrade the list
 * itself comes back.
 */
export function upgradeSteps(steps, aliases) {
  const table = aliases instanceof Map ? aliases : byOld(aliases);
  let count = 0;
  const visit = (list) => {
    let changed = false;
    const out = list.map((step) => {
      if (!step || typeof step !== "object") return step;
      let next = step;
      const alias = table.get(step.Type);
      if (alias) {
        next = { ...step, Type: alias.new, Data: translateData(alias, step.Data) };
        count++;
      }
      for (const [name, value] of Object.entries(next.Data ?? {})) {
        if (!isStepList(value)) continue;
        const inner = visit(value);
        if (inner !== value) next = { ...next, Data: { ...next.Data, [name]: inner } };
      }
      if (next !== step) changed = true;
      return next;
    });
    return changed ? out : list;
  };
  const result = Array.isArray(steps) ? visit(steps) : steps;
  return { steps: result, count };
}

/** The old step types, still accepted where steps are typed or pasted. */
export const oldStepTypes = (aliases) => (aliases ?? []).map((a) => a?.old).filter(Boolean);
