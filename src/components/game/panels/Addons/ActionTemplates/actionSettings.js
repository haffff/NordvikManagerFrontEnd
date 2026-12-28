// An action's settings: values a GM fills in without touching its steps, each a variable with
// the setting's key when the action runs. Stored as JSON text on the action (`settings`), checked
// by the server (ActionSettings). A template's have defaults; an action's also what the GM set.
//   { key, label, type, default?, value?, help?, options?, min?, max?, required? }

/** The settings in an action's or template's `settings` (JSON text, or a list already). */
export function readSettings(settings) {
  let list = settings;
  if (typeof settings === "string") {
    try { list = JSON.parse(settings || "[]"); } catch { return []; }
  }
  return Array.isArray(list) ? list.filter((s) => s && typeof s === "object" && s.key) : [];
}

/** What a setting holds now: what was set, else its default. */
export const settingValue = (setting) => String(setting.value ?? setting.default ?? "");

/** The settings as JSON text, with these values ({ key: value }) set. */
export const withValues = (settings, values) => JSON.stringify(readSettings(settings).map((s) =>
  (Object.hasOwn(values, s.key) ? { ...s, value: String(values[s.key] ?? "") } : s)));

// As the server's ActionSettings.ColorPattern.
const COLOR = /^(#[0-9a-f]{3,8}|rgba?\([0-9., %]+\)|[a-z]{3,30})$/i;

// As the server's ActionSettings.MaxValueLength.
const MAX_LENGTH = 10_000;

/** What's wrong with a value, in words, or null. The server checks the same. */
export function settingProblem(setting, value) {
  const text = String(value ?? "").trim();
  if (!text) return setting.required ? "Fill this in." : null;
  if (String(value).length > MAX_LENGTH) return `At most ${MAX_LENGTH.toLocaleString("en")} characters.`;
  if (setting.type === "number") {
    const n = Number(text);
    if (!Number.isFinite(n)) return "This is a number.";
    if (setting.min != null && n < setting.min) return `At least ${setting.min}.`;
    if (setting.max != null && n > setting.max) return `At most ${setting.max}.`;
  }
  if (setting.type === "color" && !COLOR.test(text)) return "A colour, e.g. #e94560.";
  return null;
}
