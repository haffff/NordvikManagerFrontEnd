import { describe, it, expect } from 'vitest';
import { areaStyle, withAlpha, AREA_DASH } from './areaStyle';

describe('areaStyle', () => {
  it('an area: the colour see-through inside, a dashed line of it around, the same at any zoom', () => {
    expect(areaStyle({ color: 'rgba(200,50,50,1)', opacity: 0.3, strokeWidth: 2 })).toEqual({
      fill: 'rgba(200,50,50,0.3)', stroke: 'rgba(200,50,50,1)', strokeWidth: 2, strokeDashArray: AREA_DASH, strokeUniform: true,
    });
  });

  it('solid: filled in, a black line, no dashes', () => {
    expect(areaStyle({ color: '#ff0000', style: 'solid' })).toMatchObject({ fill: 'rgba(255,0,0,1)', stroke: 'rgba(0,0,0,1)', strokeDashArray: null });
  });

  it('reads rgb, rgba and hex; leaves anything else', () => {
    expect(withAlpha('rgb(1, 2, 3)', 0.5)).toBe('rgba(1,2,3,0.5)');
    expect(withAlpha('#0a0b0c', 1)).toBe('rgba(10,11,12,1)');
    expect(withAlpha('red', 0.5)).toBe('red');
  });
});
