import { describe, it, expect, beforeEach } from 'vitest';
import { getDrawToolSettings, rememberDrawToolSetting } from './drawToolSettings';

describe('drawToolSettings', () => {
  beforeEach(() => localStorage.clear());

  it('remembers each tool on its own, across reads', () => {
    rememberDrawToolSetting('Rectangle', 'fill', 'rgba(255,0,0,0.3)');
    rememberDrawToolSetting('Rectangle', 'strokeWidth', '4'); // from an input
    rememberDrawToolSetting('Paint', 'width', 12);

    expect(getDrawToolSettings('Rectangle')).toEqual({ fill: 'rgba(255,0,0,0.3)', strokeWidth: 4 });
    expect(getDrawToolSettings('Paint')).toEqual({ width: 12 });
    expect(getDrawToolSettings('Circle')).toEqual({});
  });

  it('keeps nothing it does not know, or of the wrong type', () => {
    rememberDrawToolSetting('Rectangle', 'left', 100);
    rememberDrawToolSetting('Rectangle', 'strokeWidth', 'abc');
    localStorage.setItem('nm_drawToolSettings', JSON.stringify({ Text: { fill: 5, stroke: 'red' } }));

    expect(getDrawToolSettings('Rectangle')).toEqual({});
    expect(getDrawToolSettings('Text')).toEqual({ stroke: 'red' });
  });

  it('survives broken storage', () => {
    localStorage.setItem('nm_drawToolSettings', '{not json');
    expect(getDrawToolSettings('Rectangle')).toEqual({});
    rememberDrawToolSetting('Rectangle', 'fill', 'blue');
    expect(getDrawToolSettings('Rectangle')).toEqual({ fill: 'blue' });
  });
});
