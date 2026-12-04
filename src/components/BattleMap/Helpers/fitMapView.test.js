import { describe, it, expect, vi } from 'vitest';
import { fitViewport, fitMapView, isView } from './fitMapView';

const canvasOf = (w, h) => ({
  viewportTransform: [1, 0, 0, 1, 0, 0],
  getWidth: () => w, getHeight: () => h, requestRenderAll: vi.fn(),
  setViewportTransform(v) { this.viewportTransform = v; },
});

describe('fitMapView', () => {
  it.each([[1000, 500, 2000, 500], [500, 1000, 100, 900], [800, 600, 800, 600]])(
    'a %ix%i panel shows a %ix%i map whole and centred', (width, height, mw, mh) => {
      const [zoom, , , , x, y] = fitViewport({ width, height }, { width: mw, height: mh });
      expect(mw * zoom).toBeLessThanOrEqual(width);
      expect(mh * zoom).toBeLessThanOrEqual(height);
      expect(x + (mw * zoom) / 2).toBeCloseTo(width / 2);
      expect(y + (mh * zoom) / 2).toBeCloseTo(height / 2);
    });

  it('does nothing while a size is unknown', () => {
    const canvas = canvasOf(0, 0);
    expect(fitMapView(canvas, { width: 10, height: 10 })).toBeNull();
    expect(fitMapView(canvasOf(10, 10), undefined)).toBeNull();
    expect(canvas.viewportTransform).toEqual([1, 0, 0, 1, 0, 0]);
  });

  it('knows whether the view was moved since', () => {
    const canvas = canvasOf(800, 600);
    const view = fitMapView(canvas, { width: 100, height: 100 });
    expect(isView(canvas, view)).toBe(true);
    canvas.viewportTransform[4] += 5;
    expect(isView(canvas, view)).toBe(false);
  });
});
