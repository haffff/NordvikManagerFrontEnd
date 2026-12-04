import { describe, it, expect, vi, beforeEach } from 'vitest';

const pending = vi.hoisted(() => []);
vi.mock('fabric', () => ({ fabric: { util: { enlivenObjects: (objects, done) => pending.push(() => done(objects.map(() => ({ set(v) { Object.assign(this, v); } })))) } } }));
vi.mock('../../../../../ClientMediator', () => ({ default: { sendCommand: () => ({ id: 'me' }) } }));
vi.mock('../../../../../helpers/transport', () => ({ ActiveTransportManager: { Send: vi.fn() } }));
vi.mock('../../../Helpers/buildArea', () => ({ buildAreaObject: vi.fn() }));
vi.mock('../../../Helpers/areaGlow', () => ({ glowTokensIn: vi.fn() }));

import { ActiveTransportManager } from '../../../../../helpers/transport';
import { OnMouseDownMeasureStartClientBehavior } from './OnMouseDownMeasureStart';
import { OnMouseUpMeasureEndsClientBehavior } from './OnMouseUpMeasureEnds';

const makeCanvas = () => ({
  objects: [],
  measureMode: true,
  measure: { visibleToOthers: true, measureType: 'Line' },
  getPointerWithAlign: () => ({ x: 1, y: 2 }),
  add(o) { this.objects.push(o); },
  remove(o) { this.objects = this.objects.filter((x) => x !== o); },
  requestRenderAll: () => {},
});
const LEFT = { type: 'mousedown', button: 0 };
const down = (canvas, e = LEFT) => new OnMouseDownMeasureStartClientBehavior().Handle({ e }, canvas, {}, 'bm');
const up = (canvas, e = LEFT) => new OnMouseUpMeasureEndsClientBehavior().Handle({ e }, canvas, {}, 'bm');
const flush = () => pending.splice(0).forEach((f) => f());
const sent = (command) => ActiveTransportManager.Send.mock.calls.filter(([m]) => m.command === command);

describe('a measurement clears', () => {
  beforeEach(() => { vi.clearAllMocks(); pending.length = 0; });

  it('when the button is released, for the others too', () => {
    const canvas = makeCanvas();
    down(canvas); flush();
    expect(canvas.objects).toHaveLength(2);
    up(canvas);
    expect(canvas.objects).toHaveLength(0);
    expect(sent('preview_end')).toHaveLength(1);
  });

  it('when the finger is lifted', () => {
    const canvas = makeCanvas();
    down(canvas, { type: 'touchstart' }); flush();
    up(canvas, { type: 'touchend' });
    expect(canvas.objects).toHaveLength(0);
  });

  it('is not started by the right button, which would not end it', () => {
    const canvas = makeCanvas();
    down(canvas, { type: 'mousedown', button: 2 }); flush();
    expect(canvas.objects).toHaveLength(0);
  });

  it('when released before its shapes were ready', () => {
    const canvas = makeCanvas();
    down(canvas); up(canvas); flush();
    expect(canvas.objects).toHaveLength(0);
    expect(sent('preview_start')).toHaveLength(0);
  });

  it('when its release never came and the next one starts', () => {
    const canvas = makeCanvas();
    down(canvas); flush();
    down(canvas); flush();
    expect(canvas.objects).toHaveLength(2);
    expect(sent('preview_end')).toHaveLength(1);
  });

  it('but stays when measurements are to stay visible', () => {
    const canvas = makeCanvas();
    canvas.measure.dissappearAfter = true;
    down(canvas); flush(); up(canvas);
    expect(canvas.objects).toHaveLength(2);
    expect(sent('preview_end')).toHaveLength(0);
  });
});
