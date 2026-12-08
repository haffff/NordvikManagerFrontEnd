import { fabric } from "fabric";
import { ActiveTransportManager as WebSocketManagerInstance, ActiveWebHelper as WebHelper } from "../../../helpers/transport";
import { toaster } from "../../ui/toaster";

// Undo and redo on the battle map (Ctrl+Z, Ctrl+Y): your own changes, one map at a time.
// Each entry is the opposite of what you did, sent as the same commands as by hand (so the
// server checks them as it would anything else):
// - moved, resized, turned, re-layered: the old values back (element_update);
// - added: removed (element_remove);
// - removed: added again from a copy taken before (element_add), with its properties.
// The server gives a re-added element a new id: the history's other steps follow it there.
// It loses what isn't the element's own: its turn order entry and its permissions.
//
// A step whose element someone else changed or removed since is skipped, not forced back.

export const HISTORY_LIMIT = 50;

// What a move, resize or turn changes: what's saved, and what's sent back.
export const TRANSFORM_FIELDS = ["left", "top", "scaleX", "scaleY", "angle", "skewX", "skewY", "flipX", "flipY"];

// The map's own fields kept in a copy of a removed element (as copy and paste keep them).
const COPIED_FIELDS = [
  "id", "name", "text", "radius", "tokenUiElements", "tokenData", "isTokenUI", "isToken", "cardId", "parentId",
  "originalLeft", "originalTop", "fontSize", "previewId", "playerId", "resourceId", "resourceKey",
];

const histories = new Map(); // mapId -> { undo: Entry[], redo: Entry[] }
const removing = new Set(); // ids whose remove is being sent (a token waits for its values)
const pendingAdds = new Map(); // tag -> step waiting for its id (the add's echo)
let openGroup = null;

const historyOf = (mapId) => {
  if (!histories.has(mapId)) histories.set(mapId, { undo: [], redo: [] });
  return histories.get(mapId);
};

const newTag = () => (window.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`);

/** Forgets every map's history (tests, leaving a game). */
export function clearMapUndo() {
  histories.clear();
  pendingAdds.clear();
  removing.clear();
  openGroup = null;
}

/** What can be undone and redone on a map, for the UI. */
export const undoCounts = (mapId) => {
  const history = histories.get(mapId);
  return { undo: history?.undo.length ?? 0, redo: history?.redo.length ?? 0 };
};

// A new change: one entry, or the open group's (several things done at once undo together).
function record(step) {
  if (!step.mapId) return;
  const history = historyOf(step.mapId);
  const top = history.undo[history.undo.length - 1];
  if (openGroup && top?.group === openGroup) {
    top.steps.push(step);
  } else {
    history.undo.push({ group: openGroup, steps: [step] });
    if (history.undo.length > HISTORY_LIMIT) history.undo.shift();
  }
  history.redo = [];
}

/** Runs fn (and what it records) as one entry: undone and redone together. */
export function asOneStep(fn) {
  const outer = openGroup;
  openGroup = outer ?? {};
  try {
    return fn();
  } finally {
    openGroup = outer;
  }
}

/**
 * A group kept open across events (an eraser's drag): what's recorded with the same key
 * goes into one entry, as long as nothing else was recorded in between.
 */
export function inGroup(key, fn) {
  const outer = openGroup;
  openGroup = key;
  try {
    return fn();
  } finally {
    openGroup = outer;
  }
}

// ── Recording ────────────────────────────────────────────────────────────

// Sends an add tagged so its echo gives the step its id.
function sendTaggedAdd(step, data) {
  const tag = newTag();
  step.id = undefined;
  step.sentAt = Date.now();
  pendingAdds.set(tag, step);
  WebSocketManagerInstance.Send({ ...step.command, command: "element_add", data: { ...data, undoTag: tag } });
}

/**
 * Adds an element (element_add data), remembered so it can be taken back. mapId: the map
 * it's on, when the data doesn't say; command: more of the command (withSelection).
 */
export function sendAdd(data, { mapId = data?.mapId, command } = {}) {
  const { undoTag, ...clean } = data ?? {}; // eslint-disable-line no-unused-vars
  const step = { kind: "add", mapId, data: clean, command };
  record(step);
  sendTaggedAdd(step, clean);
}

/** An add's echo: the step that sent it learns the element's id. */
export function elementAdded(data) {
  const step = data?.undoTag ? pendingAdds.get(data.undoTag) : undefined;
  if (!step) return;
  pendingAdds.delete(data.undoTag);
  const previous = step.replaces;
  step.id = data.id;
  step.replaces = undefined;
  if (previous) followNewId(previous, data.id);
}

// Steps that named the element by its old id now name the one added in its place.
function followNewId(oldId, newId) {
  for (const history of histories.values()) {
    for (const entry of [...history.undo, ...history.redo]) {
      for (const step of entry.steps) {
        if (step.id === oldId) step.id = newId;
      }
    }
  }
}

// A removed element as it's added again: fabric's own copy with the map's fields, without
// its id or loaded picture (the server gives a new id, the picture comes from its resource).
function addDataOf(element, mapId) {
  const object = JSON.parse(JSON.stringify(element.toObject ? element.toObject(COPIED_FIELDS) : element));
  delete object.id;
  const withoutSources = (o) => {
    if (o.resourceId || o.resourceKey || o.isToken) delete o.src;
    o.objects?.forEach(withoutSources);
  };
  withoutSources(object);
  const data = {
    object: JSON.stringify(object),
    layer: element.layer,
    mapId,
    insideLayerIndex: element.insideLayerIndex,
  };
  if (element.gmOnly) data.gmOnly = true;
  return data;
}

// The properties as new ones for the element added again (as paste sends them).
const asNewProperties = (properties) => (Array.isArray(properties) ? properties : Object.values(properties ?? {}))
  .filter((p) => p && p.name)
  // eslint-disable-next-line no-unused-vars
  .map(({ id, parentID, parentId, entityName, ...property }) => property);

// A token's values live on the server: read before it's removed (briefly; else without them).
async function propertiesOf(element) {
  if (!element.id) return [];
  try {
    const answer = WebHelper.getAsync(`properties/QueryProperties?parentIds=${encodeURIComponent(element.id)}`);
    const timeout = new Promise((resolve) => setTimeout(() => resolve(null), 3000));
    return (await Promise.race([answer, timeout])) ?? Object.values(element.properties ?? {});
  } catch {
    return Object.values(element.properties ?? {});
  }
}

/**
 * Removes an element, remembered (as a copy) so it can be added back. A token's values are
 * read first, so it comes back with them; everything else goes at once.
 */
export async function sendRemove(element, mapId) {
  if (!element?.id || removing.has(element.id)) return; // already going (Delete pressed again)
  const step = { kind: "remove", mapId, id: element.id, data: addDataOf(element, mapId) };
  record(step);
  if (element.isToken) {
    // Its values are read before it goes (the server drops them with it), which can take a
    // moment on a slow link: it's hidden meanwhile, so the Delete shows at once.
    removing.add(element.id);
    const wasVisible = element.visible !== false;
    element.visible = false;
    element.canvas?.requestRenderAll?.();
    try {
      step.data.properties = asNewProperties(await propertiesOf(element));
    } finally {
      removing.delete(element.id);
    }
    // Refused (still on the map a while after): shown again.
    if (wasVisible) {
      setTimeout(() => {
        if (element.canvas?.getObjects?.().includes(element)) {
          element.visible = true;
          element.canvas.requestRenderAll?.();
        }
      }, REMOVE_REFUSED_AFTER_MS);
    }
  }
  WebSocketManagerInstance.Send({ command: "element_remove", data: { id: element.id } });
}

// A token still on the map this long after its remove was sent was refused.
export const REMOVE_REFUSED_AFTER_MS = 5000;

const pick = (source, fields) => Object.fromEntries(fields.filter((f) => source?.[f] !== undefined).map((f) => [f, source[f]]));

/**
 * A change to an element's values (before → after): fields of the saved object, and/or its
 * layer and place in it. Nothing is recorded when nothing changed.
 */
export function recordUpdate(mapId, element, before, after) {
  if (!element?.id || !before || !after) return;
  if (sameState(before, after)) return;
  record({ kind: "update", mapId, id: element.id, before, after });
}

/** The values a move, resize or turn changes, as they are now. */
export const transformState = (object) => ({ fields: pick(object, TRANSFORM_FIELDS) });

/**
 * Where each element was when fabric's move, resize or turn started (its transform's
 * original): of the element, or of every element in the selection, on the map.
 */
export function transformStartStates(target, original) {
  const states = new Map();
  if (!target || !original) return states;
  if (target.type !== "activeSelection") {
    states.set(target, { fields: pick({ ...target, ...original }, TRANSFORM_FIELDS) });
    return states;
  }
  if (typeof target.calcOwnMatrix !== "function") return states;
  // The selection where it started; its parts sit in it as they still do.
  const start = Object.create(target);
  Object.assign(start, pick(original, TRANSFORM_FIELDS), { ownMatrixCache: null, matrixCache: null });
  const startMatrix = start.calcTransformMatrix();
  target.getObjects().forEach((part) => {
    if (typeof part.calcOwnMatrix !== "function") return;
    states.set(part, { fields: placedFields(part, fabric.util.multiplyTransformMatrices(startMatrix, part.calcOwnMatrix())) });
  });
  return states;
}

// A part's values on the map, from its matrix there: as fabric sets them when the selection
// is dropped (applyTransformToObject), so they compare with what's sent after the change.
function placedFields(part, matrix) {
  const d = fabric.util.qrDecompose(matrix);
  const placed = Object.create(part);
  Object.assign(placed, {
    flipX: false, flipY: false, scaleX: d.scaleX, scaleY: d.scaleY, skewX: d.skewX, skewY: d.skewY, angle: d.angle,
  });
  const at = placed.translateToOriginPoint(new fabric.Point(d.translateX, d.translateY), part.originX, part.originY);
  return {
    left: at.x, top: at.y, scaleX: d.scaleX, scaleY: d.scaleY, angle: d.angle,
    skewX: d.skewX, skewY: d.skewY, flipX: false, flipY: false,
  };
}

// ── Undoing ──────────────────────────────────────────────────────────────

// Half a pixel is no move, but a scale of 1 → 1.4 is a resize: each field has its own tolerance.
const TOLERANCE = { left: 0.5, top: 0.5, angle: 0.01 };
const near = (a, b, field) =>
  typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < (TOLERANCE[field] ?? 1e-3) : a === b;

function sameState(a, b) {
  const fields = new Set([...Object.keys(a.fields ?? {}), ...Object.keys(b.fields ?? {})]);
  for (const f of fields) if (!near(a.fields?.[f], b.fields?.[f], f)) return false;
  if ("layer" in a || "layer" in b) if (a.layer !== b.layer) return false;
  if ("insideLayerIndex" in a || "insideLayerIndex" in b) if ((a.insideLayerIndex ?? 0) !== (b.insideLayerIndex ?? 0)) return false;
  return true;
}

// Whether the element on the map is still as the step left it.
function stillAt(object, state) {
  for (const [f, value] of Object.entries(state.fields ?? {})) {
    if (!near(object[f], value, f)) return false;
  }
  if ("layer" in state && object.layer !== state.layer) return false;
  if ("insideLayerIndex" in state && (object.insideLayerIndex ?? 0) !== (state.insideLayerIndex ?? 0)) return false;
  return true;
}

const findOn = (canvas, id) => canvas?.getObjects?.().find((o) => o.id === id && !o.isTokenUI);

function sendState(object, step, state, battleMapId) {
  const fields = Object.keys(state.fields ?? {});
  const action = "layer" in state || "insideLayerIndex" in state
    ? "layer"
    : fields.every((f) => f === "left" || f === "top") ? "drag" : "transform";
  WebSocketManagerInstance.Send({
    command: "element_update",
    battleMapId,
    action,
    data: {
      id: step.id,
      mapId: step.mapId,
      layer: "layer" in state ? state.layer : object.layer,
      insideLayerIndex: "insideLayerIndex" in state ? state.insideLayerIndex : object.insideLayerIndex,
      object: JSON.stringify(state.fields ?? {}),
    },
  });
}

// An add undone and a remove redone take the element away; the others put it back.
const takesAway = (step, direction) => step.kind !== "update" && (step.kind === "add") === (direction === "undo");

// Waiting for the server's id (its add's echo): it can't be taken away yet.
const waiting = (step, direction) => takesAway(step, direction) && !step.id;

// An add the server never confirmed (refused): given up on after this long.
export const ADD_ECHO_TIMEOUT_MS = 10000;

// One step done back (undo) or again (redo). False: it can't be (changed or gone since).
function apply(step, direction, canvas, battleMapId) {
  const undoing = direction === "undo";
  if (step.kind === "update") {
    const object = findOn(canvas, step.id);
    const from = undoing ? step.after : step.before;
    const to = undoing ? step.before : step.after;
    if (!object || !stillAt(object, from)) return false;
    sendState(object, step, to, battleMapId);
    return true;
  }
  if (takesAway(step, direction)) {
    if (!step.id || !findOn(canvas, step.id)) return false;
    WebSocketManagerInstance.Send({ command: "element_remove", data: { id: step.id } });
  } else {
    step.replaces = step.id;
    sendTaggedAdd(step, step.data);
  }
  return true;
}

function run(direction, mapId, canvas, battleMapId) {
  const history = histories.get(mapId);
  const from = direction === "undo" ? history?.undo : history?.redo;
  if (!from?.length) return false;
  const entry = from.pop();
  const pending = entry.steps.filter((s) => waiting(s, direction));
  if (pending.length > 0) {
    // Still being saved: tried again in a moment. Never saved (refused): dropped.
    if (pending.some((s) => Date.now() - (s.sentAt ?? 0) < ADD_ECHO_TIMEOUT_MS)) {
      from.push(entry);
      toaster.create({ title: "Still being saved", description: "Try again in a moment.", type: "info", duration: 3000 });
      return false;
    }
    entry.steps = entry.steps.filter((s) => !waiting(s, direction));
    if (entry.steps.length === 0) return run(direction, mapId, canvas, battleMapId);
  }
  const steps = direction === "undo" ? [...entry.steps].reverse() : entry.steps;
  const skipped = steps.filter((step) => !apply(step, direction, canvas, battleMapId)).length;
  (direction === "undo" ? history.redo : history.undo).push(entry);
  if (skipped > 0) {
    toaster.create({
      title: skipped === steps.length ? `Nothing to ${direction}` : `Partly ${direction === "undo" ? "undone" : "redone"}`,
      description: "Someone changed or removed it since, or it's still being saved.",
      type: "info",
      duration: 4000,
    });
  }
  return true;
}

/** Undoes your last change on the map (mapId) shown on canvas. False: nothing to undo. */
export const undo = (mapId, canvas, battleMapId) => run("undo", mapId, canvas, battleMapId);

/** Does again what you last undid. False: nothing to redo. */
export const redo = (mapId, canvas, battleMapId) => run("redo", mapId, canvas, battleMapId);
