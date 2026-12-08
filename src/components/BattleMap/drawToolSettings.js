// What each Draw tool (Tools panel: Area, Text, Paint) was last set to in this
// browser, so going back to a tool starts from it rather than from the defaults. Its options
// panel saves a change here as it applies it; the Tools panel builds the tool from it.
// Kept in localStorage (frozen older builds share it: only add keys, never reshape one).

const KEY = "nm_drawToolSettings";

// Only what a tool's options change; a value of the wrong type is ignored.
const FIELDS = {
  fill: "string",
  stroke: "string",
  strokeWidth: "number",
  color: "string",
  width: "number",
  // Area
  opacity: "number",
  style: "string",
  shape: "string",
  visibility: "string",
  // Text
  fontFamily: "string",
  // Measure and Sketch
  visibleToOthers: "boolean",
  keep: "boolean",
  highlightTokens: "boolean",
  coneAngle: "number",
};

const readAll = () => {
  try {
    const value = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "{}");
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
};

/** The remembered settings of a tool ({} when none): only known fields, of the right type. */
export const getDrawToolSettings = (tool) => {
  const saved = readAll()[tool];
  if (!saved || typeof saved !== "object") return {};
  return Object.fromEntries(Object.entries(saved).filter(([name, value]) => typeof value === FIELDS[name]));
};

/** Remembers one setting of a tool (numbers from inputs are kept as numbers). */
export const rememberDrawToolSetting = (tool, name, value) => {
  if (!FIELDS[name]) return;
  const kept = FIELDS[name] === "number" ? Number(value) : value;
  if (typeof kept !== FIELDS[name] || (typeof kept === "number" && !Number.isFinite(kept))) return;
  const all = readAll();
  all[tool] = { ...(all[tool] ?? {}), [name]: kept };
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(all));
  } catch {
    // storage full or off: the tool just won't remember
  }
};
