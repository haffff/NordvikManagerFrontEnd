import React from 'react';
import { render, act, fireEvent, screen } from '@testing-library/react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import * as Dockable from '@hlorenzi/react-dockable';

// A panel's tabs scroll without a scrollbar; when they don't all fit, a "+N ▾" after them
// lists every tab, and picking one switches to it.

function setup() {
  const handle = {};
  const Harness = () => {
    const state = Dockable.useDockable((s) => {
      const panel = Dockable.makePanel(s);
      for (let i = 0; i < 3; i++) Dockable.addNewContent(s, panel, <div>tab body {i}</div>);
      panel.rect = new Dockable.Rect(0, 0, 200, 100);
      handle.panel = panel;
    });
    handle.state = state;
    return <Dockable.Container state={state} />;
  };
  render(<Harness />);
  return handle;
}

// jsdom lays nothing out: make every element as wide as the tabs would be.
function tabsWiderThanTheirStrip() {
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(500);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100);
}

afterEach(() => vi.restoreAllMocks());

// The "+N ▾" of the panel holding these tabs (the dock has a root panel too).
const moreTabsOf = (panel) => {
  const firstTab = screen.getByText(`Content ${panel.contentList[0].contentId}`);
  return firstTab.closest('[draggable]').querySelector('[title="All tabs"]');
};

describe('dock tabs that do not fit', () => {
  it('shows no "+N ▾" while the tabs fit', () => {
    setup();
    expect(screen.queryByTitle('All tabs')).toBeNull();
  });

  it('lists every tab under the "+N ▾", and switches to the one picked', () => {
    tabsWiderThanTheirStrip();
    const { panel } = setup();
    const titles = panel.contentList.map((c) => `Content ${c.contentId}`);

    fireEvent.click(moreTabsOf(panel));
    const items = screen.getAllByRole('button').filter((b) => titles.includes(b.textContent));
    expect(items.map((b) => b.textContent)).toEqual(titles);
    const current = panel.currentTabIndex;
    expect(items.map((b) => b.className.includes('current'))).toEqual(titles.map((_, i) => i === current));

    const pick = current === 0 ? 1 : 0;
    act(() => { fireEvent.click(items[pick]); });
    expect(panel.currentTabIndex).toBe(pick);
    // The list closes once a tab is picked.
    expect(screen.getAllByRole('button').filter((b) => titles.includes(b.textContent))).toHaveLength(0);
  });

  it('a second click on the "+N ▾" closes the list', () => {
    tabsWiderThanTheirStrip();
    const { panel } = setup();
    const title = `Content ${panel.contentList[1].contentId}`;
    const listed = () => screen.queryAllByRole('button').some((b) => b.textContent === title);

    const more = moreTabsOf(panel);
    // "+N ▾": how many tabs are out of view (jsdom lays nothing out, so at least one).
    expect(more.textContent).toMatch(/^\+[1-9]\d*$/);
    fireEvent.click(more);
    expect(listed()).toBe(true);
    fireEvent.click(more);
    expect(listed()).toBe(false);
  });
});
