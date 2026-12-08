import { vi, describe, it, expect, beforeEach } from 'vitest';

const sendMock = vi.fn();
vi.mock('../../../../../helpers/transport', () => ({
  ActiveTransportManager: { Send: (...args) => sendMock(...args) },
}));
vi.mock('../../../DTOConverter', () => ({
  default: { ConvertToDTO: (object) => ({ type: object.type, points: object.points, fill: object.fill, layer: object.layer, mapId: object.mapId }) },
}));

import { addPolygonPoint, finishPolygon, movePolygonPointer, polygonInProgress, undoPolygonPoint, cancelPolygon } from './polygonCreate';
import { OnMouseDownSimpleCreateClientBehavior } from './OnMouseDownSimpleCreate';
import { OnDoubleClickSimpleCreateClientBehavior } from './OnDoubleClickSimpleCreate';

vi.mock('../../../../../ClientMediator', () => ({ default: { sendCommand: vi.fn() } }));

function makeCanvas() {
  return {
    simpleCreateMode: true,
    withSizing: 'points',
    simpleCreateElement: { fill: 'rgba(1,2,3,0.25)', stroke: 'rgba(1,2,3,1)', strokeDashArray: [12, 8], layer: 3, mapId: 'map-1' },
    objects: [],
    pointer: { x: 0, y: 0 },
    getPointerWithAlign() { return this.pointer; },
    add(o) { this.objects.push(o); },
    remove(o) { this.objects = this.objects.filter((x) => x !== o); },
    requestRenderAll() {},
  };
}

const click = (canvas, x, y, target) => {
  canvas.pointer = { x, y };
  new OnMouseDownSimpleCreateClientBehavior().Handle({ target, e: { button: 0 } }, canvas, {}, 'bm-1');
};

describe('drawing a polygon area', () => {
  beforeEach(() => sendMock.mockClear());

  it('a click per corner, a double-click closes it: saved with the style, layer and map', () => {
    const canvas = makeCanvas();
    click(canvas, 0, 0);
    click(canvas, 100, 0);
    click(canvas, 100, 80);
    click(canvas, 100, 80); // the double-click's presses
    new OnDoubleClickSimpleCreateClientBehavior().Handle({}, canvas);

    const sent = sendMock.mock.calls[0][0];
    expect(sent.command).toBe('element_add');
    expect(sent.data).toMatchObject({ type: 'polygon', fill: 'rgba(1,2,3,0.25)', layer: 3, mapId: 'map-1' });
    expect(sent.data.points).toHaveLength(3);
    expect(canvas.objects).toHaveLength(0); // the preview is gone
    expect(polygonInProgress(canvas)).toBe(false);
  });

  it('the outline follows the pointer to the next corner', () => {
    const canvas = makeCanvas();
    click(canvas, 0, 0);
    click(canvas, 50, 0);
    movePolygonPointer(canvas, { x: 50, y: 50 });

    expect(canvas.objects).toHaveLength(1);
    expect(canvas.objects[0].points).toHaveLength(3);
  });

  it('once started, a click on a drawing is a corner, not a grab', () => {
    const canvas = makeCanvas();
    click(canvas, 0, 0);
    click(canvas, 40, 40, { type: 'rect', selectable: true });

    expect(canvas.polygonPoints).toHaveLength(2);
  });

  it('Backspace takes a corner back; fewer than three corners is no polygon', () => {
    const canvas = makeCanvas();
    addPolygonPoint(canvas, { x: 0, y: 0 });
    addPolygonPoint(canvas, { x: 10, y: 0 });
    addPolygonPoint(canvas, { x: 10, y: 10 });
    undoPolygonPoint(canvas);

    expect(finishPolygon(canvas)).toBe(false);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('Esc drops it', () => {
    const canvas = makeCanvas();
    addPolygonPoint(canvas, { x: 0, y: 0 });
    cancelPolygon(canvas);

    expect(polygonInProgress(canvas)).toBe(false);
    expect(canvas.objects).toHaveLength(0);
  });
});
