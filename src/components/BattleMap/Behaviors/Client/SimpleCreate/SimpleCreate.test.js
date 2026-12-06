import { vi, describe, it, expect, beforeEach } from 'vitest';

const sendMock = vi.fn();
vi.mock('../../../../../helpers/transport', () => ({
  ActiveTransportManager: { Send: (...args) => sendMock(...args) },
}));

const sendCommandMock = vi.fn();
vi.mock('../../../../../ClientMediator', () => ({
  default: { sendCommand: (...args) => sendCommandMock(...args) },
}));

vi.mock('../../../DTOConverter', () => ({
  default: { ConvertToDTO: (object) => ({ ...object }) },
}));

// enlivenObjects hands back a plain object that records set() calls, standing in
// for the fabric object made from the create element.
vi.mock('fabric', () => ({
  fabric: {
    util: {
      enlivenObjects: (elements, callback) => callback(elements.map((e) => fakeObject({ ...e }))),
    },
  },
}));

// A text's editing, as far as the tool uses it: entering, and leaving (which fires editing:exited).
function fakeObject(props) {
  return {
    ...props,
    handlers: {},
    set(values) { Object.assign(this, values); return this; },
    on(event, handler) { this.handlers[event] = handler; },
    enterEditing() { this.isEditing = true; },
    exitEditing() { this.isEditing = false; this.handlers['editing:exited']?.(); },
  };
}

import { OnMouseDownSimpleCreateClientBehavior } from './OnMouseDownSimpleCreate';
import { OnMouseMoveSimpleCreateClientBehavior } from './OnMouseMoveSimpleCreate';
import { OnMouseUpSimpleCreateClientBehavior } from './OnMouseUpSimpleCreate';
import { OnMouseDownBeforeSimpleCreateClientBehavior } from './OnMouseDownBeforeSimpleCreate';
import { isGrabbableDrawing } from './grabbable';

const down = new OnMouseDownSimpleCreateClientBehavior();
const move = new OnMouseMoveSimpleCreateClientBehavior();
const up = new OnMouseUpSimpleCreateClientBehavior();

function makeCanvas(withSizing, element) {
  const canvas = {
    simpleCreateMode: true,
    simpleCreateElement: element,
    withSizing,
    objects: [],
    pointer: { x: 0, y: 0 },
    getPointerWithAlign() { return this.pointer; },
    add(o) { this.objects.push(o); },
    remove(o) { this.objects = this.objects.filter((x) => x !== o); },
    requestRenderAll() {},
  };
  return canvas;
}

// Press at `from`, drag to `to`, release; returns the element sent (or undefined).
function drag(canvas, from, to) {
  canvas.pointer = from;
  down.Handle({}, canvas, {}, 'bm-1');
  canvas.pointer = to;
  move.Handle({}, canvas, {}, 'bm-1');
  const preview = canvas.previewObject;
  up.Handle({}, canvas, {}, 'bm-1');
  return { preview, sent: sendMock.mock.calls.at(-1)?.[0]?.data };
}

describe('simple create — pressing on a drawing', () => {
  const before = new OnMouseDownBeforeSimpleCreateClientBehavior();
  beforeEach(() => { sendMock.mockClear(); sendCommandMock.mockClear(); });

  it('moves it (fabric does) instead of drawing a second shape under it', () => {
    const canvas = makeCanvas('box', { type: 'rect' });
    const drawn = { type: 'rect', selectable: true };
    canvas.pointer = { x: 10, y: 10 };
    down.Handle({ target: drawn }, canvas, {}, 'bm-1');

    expect(canvas.previewObject).toBeUndefined();
    expect(canvas.objects).toHaveLength(0);
    up.Handle({ target: drawn }, canvas, {}, 'bm-1');
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('draws over what it may not move (the map image, a token, another layer)', () => {
    const canvas = makeCanvas('box', { type: 'rect' });
    const { sent } = (() => {
      canvas.pointer = { x: 0, y: 0 };
      down.Handle({ target: { type: 'image', selectable: false } }, canvas, {}, 'bm-1');
      canvas.pointer = { x: 50, y: 40 };
      move.Handle({}, canvas, {}, 'bm-1');
      up.Handle({}, canvas, {}, 'bm-1');
      return { sent: sendMock.mock.calls.at(-1)?.[0]?.data };
    })();

    expect(sent).toMatchObject({ width: 50, height: 40 });
  });

  it('with Alt held, draws over a drawing and leaves it grabbable afterwards', () => {
    const canvas = makeCanvas('box', { type: 'rect' });
    canvas.discardActiveObject = vi.fn();
    const drawn = { type: 'rect', selectable: true };
    const opt = { e: { altKey: true }, target: drawn };

    before.Handle(opt, canvas);
    canvas.pointer = { x: 0, y: 0 };
    down.Handle(opt, canvas, {}, 'bm-1');
    canvas.pointer = { x: 30, y: 30 };
    move.Handle({}, canvas, {}, 'bm-1');
    up.Handle({}, canvas, {}, 'bm-1');

    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(drawn.selectable).toBe(true);
  });

  it('a right-click leaves the tool, drawing nothing', () => {
    const canvas = makeCanvas('box', { type: 'rect' });
    down.Handle({ e: { button: 2 } }, canvas, {}, 'bm-1');

    expect(canvas.previewObject).toBeUndefined();
    expect(sendCommandMock).toHaveBeenCalledWith('BattleMap', 'SetSimpleCreateMode', { contextId: 'bm-1', enabled: false });
  });

  it('only your drawings on the layer you draw on are grabbable', () => {
    const canvas = { selectedLayer: 2 };
    const mine = { type: 'rect', layer: 2, beforeSimpleCreateSelectable: true };

    expect(isGrabbableDrawing(mine, canvas)).toBe(true);
    expect(isGrabbableDrawing({ ...mine, beforeSimpleCreateSelectable: false }, canvas)).toBe(false); // no right to it
    expect(isGrabbableDrawing({ ...mine, layer: 1 }, canvas)).toBe(false);
    expect(isGrabbableDrawing({ ...mine, type: 'image' }, canvas)).toBe(false);
    expect(isGrabbableDrawing({ ...mine, isToken: true }, canvas)).toBe(false);
  });
});

describe('simple create — circle sized by dragging from its center', () => {
  beforeEach(() => sendMock.mockClear());

  it('grows the preview from the pressed point, radius = drag distance', () => {
    const canvas = makeCanvas('radius', { type: 'circle', radius: 100 });
    canvas.pointer = { x: 100, y: 100 };
    down.Handle({}, canvas, {}, 'bm-1');
    canvas.pointer = { x: 130, y: 140 };
    move.Handle({}, canvas, {}, 'bm-1');

    expect(canvas.previewObject).toMatchObject({ left: 100, top: 100, originX: 'center', originY: 'center', radius: 50 });
  });

  it('places the circle with a top-left origin around that center', () => {
    const canvas = makeCanvas('radius', { type: 'circle', radius: 100 });
    const { sent } = drag(canvas, { x: 100, y: 100 }, { x: 130, y: 140 });

    expect(sent).toMatchObject({ left: 50, top: 50, radius: 50, originX: 'left', originY: 'top' });
    expect(canvas.objects).toHaveLength(0);
  });

  it('discards a circle too small to have been meant', () => {
    const canvas = makeCanvas('radius', { type: 'circle', radius: 100 });
    drag(canvas, { x: 100, y: 100 }, { x: 102, y: 101 });

    expect(sendMock).not.toHaveBeenCalled();
  });
});

describe('simple create — text sized by the drag height', () => {
  beforeEach(() => sendMock.mockClear());

  // Place it, type, click elsewhere: what's sent.
  function placeAndType(canvas, from, to, typed) {
    const { preview } = drag(canvas, from, to);
    preview.text = typed;
    canvas.pointer = { x: 500, y: 500 };
    down.Handle({}, canvas, {}, 'bm-1');
    return { preview, sent: sendMock.mock.calls.at(-1)?.[0]?.data };
  }

  it.each([
    ['font size follows the dragged height', { x: 10, y: 20 }, { x: 60, y: 78 }, { left: 10, top: 20, fontSize: 50 }],
    ['dragging upward puts the text at the top of the box', { x: 10, y: 100 }, { x: 60, y: 42 }, { left: 10, top: 42, fontSize: 50 }],
    ['a click without dragging still places the text at its default size', { x: 10, y: 20 }, { x: 11, y: 22 }, { left: 10, top: 20, fontSize: 40 }],
  ])('%s', (_name, from, to, expected) => {
    const canvas = makeCanvas('fontSize', { type: 'i-text', text: 'Text', fontSize: 40, lineHeight: 1.16 });
    const { sent } = placeAndType(canvas, from, to, 'Here be dragons');

    expect(sent).toMatchObject({ ...expected, text: 'Here be dragons' });
  });

  it('is typed where it was placed: nothing is saved until the typing ends', () => {
    const canvas = makeCanvas('fontSize', { type: 'i-text', text: 'Text', fontSize: 40 });
    const { preview } = drag(canvas, { x: 10, y: 20 }, { x: 10, y: 20 });

    expect(preview.isEditing).toBe(true);
    expect(preview.text).toBe('');
    expect(canvas.objects).toContain(preview);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('the click that ends the typing saves it and starts no other text', () => {
    const canvas = makeCanvas('fontSize', { type: 'i-text', text: 'Text', fontSize: 40 });
    const { preview } = placeAndType(canvas, { x: 10, y: 20 }, { x: 10, y: 20 }, 'Trap');

    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendMock.mock.calls[0][0].command).toBe('element_add');
    expect(canvas.objects).not.toContain(preview);
    expect(canvas.previewObject).toBeFalsy();
    expect(canvas.textEditing).toBeNull();
  });

  it('nothing typed (or only spaces) is not saved', () => {
    const canvas = makeCanvas('fontSize', { type: 'i-text', text: 'Text', fontSize: 40 });
    const { preview } = placeAndType(canvas, { x: 10, y: 20 }, { x: 10, y: 20 }, '   ');

    expect(sendMock).not.toHaveBeenCalled();
    expect(canvas.objects).not.toContain(preview);
  });

});

describe('simple create — rectangle box sizing is unchanged', () => {
  beforeEach(() => sendMock.mockClear());

  it.each(['box', true])('withSizing %s sizes a box from the anchor', (withSizing) => {
    const canvas = makeCanvas(withSizing, { type: 'rect', width: 21, height: 21 });
    const { sent } = drag(canvas, { x: 100, y: 100 }, { x: 40, y: 160 });

    expect(sent).toMatchObject({ left: 40, top: 100, width: 60, height: 60 });
  });

  it('discards a tiny box', () => {
    const canvas = makeCanvas('box', { type: 'rect', width: 21, height: 21 });
    drag(canvas, { x: 100, y: 100 }, { x: 105, y: 104 });

    expect(sendMock).not.toHaveBeenCalled();
  });
});
