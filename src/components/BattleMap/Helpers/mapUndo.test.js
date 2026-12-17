import { vi, describe, it, expect, beforeEach } from 'vitest';
import { fabric } from 'fabric';

const sendMock = vi.fn();
const getAsyncMock = vi.fn();
vi.mock('../../../helpers/transport', () => ({
  ActiveTransportManager: { Send: (...args) => sendMock(...args) },
  ActiveWebHelper: { getAsync: (...args) => getAsyncMock(...args) },
}));
const toastMock = vi.fn();
vi.mock('../../ui/toaster', () => ({ toaster: { create: (...args) => toastMock(...args) } }));

import {
  ADD_ECHO_TIMEOUT_MS, HISTORY_LIMIT, asOneStep, clearMapUndo, elementAdded, inGroup, recordUpdate, redo,
  sendAdd, sendRemove, transformStartStates, transformState, undo, undoCounts,
} from './mapUndo';

const MAP = 'map-1';
const sent = () => sendMock.mock.calls.map(([cmd]) => cmd);
const lastSent = () => sendMock.mock.calls.at(-1)[0];
// The server's echo of the last add: the same data, with the id it gave.
const echoLastAdd = (id) => elementAdded({ ...lastSent().data, id });
const canvasWith = (...objects) => ({ getObjects: () => objects });

beforeEach(() => {
  clearMapUndo();
  sendMock.mockReset();
  getAsyncMock.mockReset();
  toastMock.mockReset();
});

describe('mapUndo: adds', () => {
  it('takes back an add by the id its echo gave, and adds it again on redo', () => {
    sendAdd({ object: '{"type":"rect"}', mapId: MAP, layer: 1 }, { command: { withSelection: true } });
    expect(lastSent()).toMatchObject({ command: 'element_add', withSelection: true, data: { mapId: MAP, layer: 1 } });
    expect(lastSent().data.undoTag).toBeTruthy();
    echoLastAdd('e1');

    expect(undo(MAP, canvasWith({ id: 'e1' }), 'bm')).toBe(true);
    expect(lastSent()).toEqual({ command: 'element_remove', data: { id: 'e1' } });

    expect(redo(MAP, canvasWith(), 'bm')).toBe(true);
    expect(lastSent()).toMatchObject({ command: 'element_add', withSelection: true, data: { object: '{"type":"rect"}', mapId: MAP } });
    echoLastAdd('e2');

    // The element added again is the one taken back next time.
    undo(MAP, canvasWith({ id: 'e2' }), 'bm');
    expect(lastSent()).toEqual({ command: 'element_remove', data: { id: 'e2' } });
  });

  it("waits for the add's echo, and drops an add the server never confirmed", () => {
    vi.useFakeTimers();
    try {
      sendAdd({ object: '{}', mapId: MAP });
      sendMock.mockReset();

      expect(undo(MAP, canvasWith(), 'bm')).toBe(false);
      expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({ title: 'Still being saved' }));
      expect(sendMock).not.toHaveBeenCalled();
      expect(undoCounts(MAP).undo).toBe(1);

      vi.advanceTimersByTime(ADD_ECHO_TIMEOUT_MS + 1);
      undo(MAP, canvasWith(), 'bm');
      expect(sendMock).not.toHaveBeenCalled();
      expect(undoCounts(MAP).undo).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("ignores other players' adds", () => {
    sendAdd({ object: '{}', mapId: MAP });
    elementAdded({ id: 'x', undoTag: 'someone-elses' });
    elementAdded({ id: 'y' });
    expect(undo(MAP, canvasWith({ id: 'x' }, { id: 'y' }), 'bm')).toBe(false);
  });
});

describe('mapUndo: removes', () => {
  const rect = () => {
    const r = new fabric.Rect({ left: 10, top: 20, width: 30, height: 40, fill: 'red' });
    Object.assign(r, { id: 'r1', layer: 2, insideLayerIndex: 3 });
    return r;
  };

  it('adds a removed element back from its copy, and the history follows its new id', async () => {
    const r = rect();
    recordUpdate(MAP, r, { fields: { left: 0 } }, { fields: { left: 10 } });
    await sendRemove(r, MAP);
    expect(lastSent()).toEqual({ command: 'element_remove', data: { id: 'r1' } });

    undo(MAP, canvasWith(), 'bm');
    const add = lastSent();
    expect(add.command).toBe('element_add');
    expect(add.data).toMatchObject({ mapId: MAP, layer: 2, insideLayerIndex: 3 });
    const object = JSON.parse(add.data.object);
    expect(object).toMatchObject({ type: 'rect', left: 10, top: 20, width: 30, fill: 'red' });
    expect(object.id).toBeUndefined();
    echoLastAdd('r2');

    // The move before the delete now undoes on the element added back.
    undo(MAP, canvasWith({ id: 'r2', left: 10, layer: 2 }), 'bm');
    expect(lastSent()).toMatchObject({ command: 'element_update', data: { id: 'r2', object: '{"left":0}' } });
  });

  it("keeps a token's values: read before it's removed, added back as new ones", async () => {
    const r = rect();
    r.isToken = true;
    getAsyncMock.mockResolvedValue([{ id: 'p1', parentID: 'r1', entityName: 'Element', name: 'hp', value: '7' }]);

    await sendRemove(r, MAP);
    expect(getAsyncMock).toHaveBeenCalledWith('properties/QueryProperties?parentIds=r1');
    undo(MAP, canvasWith(), 'bm');

    expect(lastSent().data.properties).toEqual([{ name: 'hp', value: '7' }]);
  });

  it("hides a token at once while its values are read, and a second Delete doesn't remove it twice", async () => {
    const r = rect();
    r.isToken = true;
    r.visible = true;
    let answer;
    getAsyncMock.mockReturnValue(new Promise((resolve) => { answer = resolve; }));

    const first = sendRemove(r, MAP);
    expect(r.visible).toBe(false); // gone from view before the server answers
    await sendRemove(r, MAP); // Delete pressed again meanwhile
    answer([]);
    await first;

    expect(sent().filter((c) => c.command === 'element_remove')).toHaveLength(1);
    expect(undoCounts(MAP).undo).toBe(1);
  });

  it('removes together what was removed together (undone in one go)', async () => {
    const a = rect();
    const b = rect();
    b.id = 'r9';
    asOneStep(() => { sendRemove(a, MAP); sendRemove(b, MAP); });
    sendMock.mockReset();

    undo(MAP, canvasWith(), 'bm');
    expect(sent().filter((c) => c.command === 'element_add')).toHaveLength(2);
    expect(undoCounts(MAP)).toEqual({ undo: 0, redo: 1 });
  });

  it('puts what one eraser press removed in one entry', async () => {
    const press = {};
    const a = rect();
    const b = rect();
    b.id = 'r9';
    inGroup(press, () => sendRemove(a, MAP));
    inGroup(press, () => sendRemove(b, MAP));
    inGroup({}, () => sendRemove({ ...rect(), id: 'r10', toObject: undefined }, MAP));
    expect(undoCounts(MAP).undo).toBe(2);
  });
});

describe('mapUndo: changes', () => {
  const token = (fields) => ({ id: 't1', layer: 1, insideLayerIndex: 0, ...fields });

  it('sends the old values back, animated as a move when only the place changed', () => {
    const t = token({ left: 100, top: 100 });
    recordUpdate(MAP, t, { fields: { left: 0, top: 0 } }, { fields: { left: 100, top: 100 } });

    undo(MAP, canvasWith(t), 'bm-7');
    expect(lastSent()).toEqual({
      command: 'element_update', battleMapId: 'bm-7', action: 'drag',
      data: { id: 't1', mapId: MAP, layer: 1, insideLayerIndex: 0, object: '{"left":0,"top":0}' },
    });

    t.left = 0; t.top = 0; // its echo
    redo(MAP, canvasWith(t), 'bm-7');
    expect(lastSent().data.object).toBe('{"left":100,"top":100}');
  });

  it('skips a change someone else changed since, and says so', () => {
    const t = token({ left: 100, top: 100, angle: 0 });
    recordUpdate(MAP, t, { fields: { left: 0, top: 0 } }, { fields: { left: 100, top: 100 } });
    t.left = 300; // someone moved it

    undo(MAP, canvasWith(t), 'bm');
    expect(sendMock).not.toHaveBeenCalled();
    expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({ title: 'Nothing to undo' }));
    // Gone from the undo list, so the next Ctrl+Z goes on.
    expect(undoCounts(MAP).undo).toBe(0);
  });

  it('records a resize under 50% (scale has its own, small tolerance), not a half-pixel move', () => {
    const t = token({ left: 0, top: 0, scaleX: 1.4, scaleY: 1.4 });
    recordUpdate(MAP, t, { fields: { left: 0, top: 0, scaleX: 1, scaleY: 1 } }, { fields: { left: 0, top: 0, scaleX: 1.4, scaleY: 1.4 } });
    recordUpdate(MAP, t, { fields: { left: 0, top: 0 } }, { fields: { left: 0.3, top: 0.2 } });
    expect(undoCounts(MAP).undo).toBe(1);

    undo(MAP, canvasWith(t), 'bm');
    expect(lastSent()).toMatchObject({ action: 'transform' });
    expect(JSON.parse(lastSent().data.object)).toMatchObject({ scaleX: 1, scaleY: 1 });
  });

  it('skips a change to an element that is gone', () => {
    recordUpdate(MAP, token({}), { fields: { left: 0 } }, { fields: { left: 5 } });
    undo(MAP, canvasWith(), 'bm');
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('undoes a layer change as a layer change', () => {
    const t = token({ layer: 5, insideLayerIndex: 0 });
    recordUpdate(MAP, t, { layer: 1, insideLayerIndex: 2 }, { layer: 5, insideLayerIndex: 0 });
    undo(MAP, canvasWith(t), 'bm');
    expect(lastSent()).toMatchObject({ action: 'layer', data: { layer: 1, insideLayerIndex: 2, object: '{}' } });
  });

  it("records nothing that didn't change, and a new change ends what could be redone", () => {
    const t = token({ left: 5 });
    recordUpdate(MAP, t, { fields: { left: 5 } }, { fields: { left: 5.1 } });
    expect(undoCounts(MAP).undo).toBe(0);

    recordUpdate(MAP, t, { fields: { left: 0 } }, { fields: { left: 5 } });
    undo(MAP, canvasWith(t), 'bm');
    expect(undoCounts(MAP).redo).toBe(1);
    recordUpdate(MAP, t, { fields: { left: 5 } }, { fields: { left: 9 } });
    expect(undoCounts(MAP).redo).toBe(0);
  });

  it(`keeps the last ${HISTORY_LIMIT} changes per map`, () => {
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) {
      recordUpdate(MAP, token({}), { fields: { left: i } }, { fields: { left: i + 1 } });
    }
    recordUpdate('map-2', token({}), { fields: { left: 0 } }, { fields: { left: 1 } });
    expect(undoCounts(MAP).undo).toBe(HISTORY_LIMIT);
    expect(undoCounts('map-2').undo).toBe(1);
  });
});

describe('mapUndo: where a move started', () => {
  it('is the transform\'s original for one element', () => {
    const r = new fabric.Rect({ left: 50, top: 60, width: 10, height: 10 });
    const states = transformStartStates(r, { left: 1, top: 2, scaleX: 1, scaleY: 1, angle: 0, skewX: 0, skewY: 0, flipX: false, flipY: false });
    expect(states.get(r).fields).toMatchObject({ left: 1, top: 2 });
  });

  it("is each part's place on the map for a selection moved together", () => {
    // No render on add, and disposed at the end: a frame drawn after the test (jsdom torn
    // down) throws in fabric's clearContext and fails the whole run.
    const canvas = new fabric.StaticCanvas(null, { width: 500, height: 500, renderOnAddRemove: false });
    const a = new fabric.Rect({ left: 10, top: 20, width: 30, height: 30, angle: 15 });
    const b = new fabric.Rect({ left: 100, top: 120, width: 20, height: 40, scaleX: 2 });
    canvas.add(a, b);
    const before = { a: transformState(a).fields, b: transformState(b).fields };

    const selection = new fabric.ActiveSelection([a, b], { canvas });
    const original = fabric.util.saveObjectTransform(selection);
    selection.set({ left: selection.left + 70, top: selection.top - 30, angle: 30 });
    const states = transformStartStates(selection, original);

    for (const [part, expected] of [[a, before.a], [b, before.b]]) {
      const start = states.get(part).fields;
      for (const field of ['left', 'top', 'angle', 'scaleX', 'scaleY']) {
        expect(start[field]).toBeCloseTo(expected[field], 4);
      }
    }
    canvas.dispose();
  });
});
