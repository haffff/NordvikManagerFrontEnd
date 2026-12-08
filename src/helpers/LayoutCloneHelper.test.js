import { describe, it, expect, vi } from 'vitest';
import * as Dockable from '@hlorenzi/react-dockable';
import LayoutHelper from './LayoutCloneHelper';

function Notes() { return null; }
function Dice() { return null; }

const element = (type, props = {}) => ({ type, props });
const content = (id, type, props) => ({ contentId: id, title: type.name, element: element(type, props) });

// A dock with Notes docked, Dice minimized and an open floating Notes window.
function liveDock() {
  const dock = Dockable.makeState();
  dock.rootPanel.contentList = [content(10, Notes, { page: 1 })];
  const minimized = Dockable.makePanel(dock);
  minimized.contentList = [content(11, Dice, { sides: 20 }), content(12, Notes, { page: 2 })];
  minimized.currentTabIndex = 1;
  minimized.rect = new Dockable.Rect(40, 50, 320, 200);
  Dockable.minimizePanel(dock, minimized);
  const open = Dockable.makePanel(dock);
  open.contentList = [content(13, Notes, { page: 3 })];
  open.rect = new Dockable.Rect(5, 5, 100, 100);
  return dock;
}

const save = (dock) => JSON.stringify(LayoutHelper.GetCloneForSaving(dock.rootPanel, {}, dock.floatingPanels));

const createElement = (c) => element(c.type === 'Dice' ? Dice : Notes, c.props);

function load(dock, json) {
  const state = { ref: { current: dock }, commit: vi.fn() };
  LayoutHelper.LoadLayoutState(state, json, createElement);
  return state;
}

describe('LayoutHelper: minimized windows', () => {
  it('saves the minimized windows, not the open floating ones', () => {
    const saved = JSON.parse(save(liveDock()));

    expect(saved.minimizedPanels).toHaveLength(1);
    expect(saved.minimizedPanels[0].contentList).toEqual([11, 12]);
    expect(saved.minimizedPanels[0].rect).toEqual({ x: 40, y: 50, w: 320, h: 200 });
    const ids = saved._contents.map(c => c.contentId);
    expect(ids).toEqual(expect.arrayContaining([10, 11, 12]));
    expect(ids).not.toContain(13);
    expect(saved._contents.find(c => c.contentId === 11)).toMatchObject({ type: 'Dice', props: { sides: 20 } });
  });

  it('brings them back minimized, replacing the ones minimized now', () => {
    const json = save(liveDock());
    const target = Dockable.makeState();
    const stale = Dockable.makePanel(target);
    stale.contentList = [content(2, Dice)];
    Dockable.minimizePanel(target, stale);
    const open = Dockable.makePanel(target);
    open.contentList = [content(3, Notes)];

    const state = load(target, json);

    const minimized = Dockable.getMinimizedPanels(target);
    expect(minimized).toHaveLength(1);
    const panel = minimized[0];
    expect(panel.floating).toBe(true);
    expect(panel.contentList.map(c => c.element.type)).toEqual([Dice, Notes]);
    expect(panel.contentList[0].element.props).toEqual({ sides: 20 });
    expect(panel.currentTabIndex).toBe(1);
    expect(panel.rect).toBeInstanceOf(Dockable.Rect);
    expect(panel.rect.xCenter).toBe(200);
    // The open floating window stays; ids don't clash.
    expect(target.floatingPanels).toContain(open);
    expect(panel.id).not.toBe(open.id);
    expect(target.idNext).toBeGreaterThan(Math.max(panel.id, 12));
    expect(target.rootPanel.contentList.map(c => c.contentId)).toEqual([10]);
    expect(target.rootPanel.minimizedPanels).toBeUndefined();
    expect(state.commit).toHaveBeenCalled();
  });

  it('a layout saved before minimized windows were kept leaves them alone', () => {
    const old = JSON.parse(save(liveDock()));
    delete old.minimizedPanels;
    const target = Dockable.makeState();
    const kept = Dockable.makePanel(target);
    kept.contentList = [content(2, Dice)];
    Dockable.minimizePanel(target, kept);

    load(target, JSON.stringify(old));

    expect(Dockable.getMinimizedPanels(target)).toEqual([kept]);
  });

  it('saving without the floating windows writes no minimizedPanels', () => {
    const dock = liveDock();
    const saved = LayoutHelper.GetCloneForSaving(dock.rootPanel, {});
    expect(saved.minimizedPanels).toBeUndefined();
  });
});
