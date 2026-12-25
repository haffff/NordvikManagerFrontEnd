import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, act } from '@testing-library/react';
import { renderWithProviders } from '../../../../setupTests';

// The Actions panel in a narrow window (a phone, a thin dock window): the list, then the
// editor with a way back that keeps the open action and its unsaved edits.

const arrive = vi.hoisted(() => ({ onAdd: null }));
vi.mock('../../../uiComponents/base/CollectionSyncer', () => ({ default: ({ onAdd }) => { arrive.onAdd = onAdd; return null; } }));
vi.mock('./ActionTemplates/TemplateBrowser', () => ({
  TemplateBrowser: ({ onCreate }) => (
    <button onClick={() => onCreate([{ prefix: 'my', name: 'Storm' }, { prefix: 'my', name: 'Storm (menu)' }])}>make it</button>
  ),
}));
vi.mock('../../../uiComponents/base/BasePanel', () => ({ BasePanel: ({ children }) => <div>{children}</div> }));
vi.mock('@hlorenzi/react-dockable', () => ({ useContentContext: () => ({ setTitle: vi.fn() }) }));
vi.mock('./ActionEditor/ActionEditor', () => ({
  fullActionName: (a) => (a ? (a.prefix ? `${a.prefix}/${a.name}` : a.name) : ''),
  ActionEditor: ({ draft }) => (
    <div data-testid="editor">
      Editing {draft.action.name}
      <span data-testid="types">{draft.steps.map((st) => st.Type + ':' + (st.Data?.Operation ?? '')).join(',')}</span>
      <span data-testid="dirty">{String(draft.dirty)}</span>
      <button onClick={() => draft.updateAction({ description: 'changed' })}>change it</button>
    </div>
  ),
}));
vi.mock('../../../../helpers/transport', () => ({
  ActiveWebHelper: { getAsync: vi.fn() },
  ActiveTransportManager: { Send: vi.fn() },
}));

import { ActiveWebHelper as WebHelper } from '../../../../helpers/transport';
import { ActionsPanel } from './ActionsPanel';

const actions = [{ id: 'a1', prefix: 'combat', name: 'Attack', hook: 0, content: '[]' }];

describe('ActionsPanel in a narrow window', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    WebHelper.getAsync.mockImplementation(async (url) => {
      if (url === 'addon/actions') return actions;
      if (url.startsWith('addon/action?id=')) return actions[0];
      if (url === 'addon/stepdefinitions') return { stepDefinitions: [] };
      return [];
    });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(360);
  });
  afterEach(() => vi.restoreAllMocks());

  it('opens the editor, goes back without asking about unsaved edits, and reopens it', async () => {
    renderWithProviders(<ActionsPanel />);
    fireEvent.click(await screen.findByText('Attack'));
    expect(await screen.findByTestId('editor')).toBeVisible();
    expect(screen.getByText('Attack')).not.toBeVisible();

    fireEvent.click(screen.getByText('change it'));
    fireEvent.click(screen.getByRole('button', { name: /back to actions/i }));
    expect(screen.getByText('Attack')).toBeVisible();
    expect(screen.queryByText('Unsaved changes')).toBeNull();

    // The same action again: the editor comes back with the edit still there.
    fireEvent.click(screen.getByText('Attack'));
    expect(screen.getByTestId('editor')).toBeVisible();
    expect(screen.queryByText('Unsaved changes')).toBeNull();
  });
});

// A list that doesn't come (an error, or no answer) isn't shown as "no actions": the panel
// says it couldn't load everything and loads again on Retry.
describe('ActionsPanel when loading gets no answer', () => {
  beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); });

  it('says so and loads again on Retry', async () => {
    let answer = false;
    WebHelper.getAsync.mockImplementation(async (url) => {
      if (!answer) return undefined;
      if (url === 'addon/actions') return actions;
      if (url === 'addon/stepdefinitions') return { stepDefinitions: [] };
      return [];
    });
    renderWithProviders(<ActionsPanel />);

    expect(await screen.findByText(/Couldn't load everything/)).toBeTruthy();
    answer = true;
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('Attack')).toBeTruthy();
    expect(screen.queryByText(/Couldn't load everything/)).toBeNull();
  });
});

// A template's menu item waits for its action: when the server refuses that one, nothing is left
// in the menu that does nothing.
describe('ActionsPanel and a template with a menu item', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    WebHelper.getAsync.mockImplementation(async (url) => (url === 'addon/stepdefinitions' ? { stepDefinitions: [] } : url.includes('?id=') ? undefined : []));
  });

  it('adds the menu item only when the action arrives, then runs it once', async () => {
    const { ActiveTransportManager } = await import('../../../../helpers/transport');
    const { default: ClientMediator } = await import('../../../../ClientMediator');
    const run = vi.spyOn(ClientMediator, 'sendCommand').mockReturnValue(undefined);
    const added = () => ActiveTransportManager.Send.mock.calls.map(([c]) => c.data.name);
    renderWithProviders(<ActionsPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Browse action templates' }));
    fireEvent.click(screen.getByText('make it'));
    expect(added()).toEqual(['Storm']);

    act(() => arrive.onAdd({ id: '1', prefix: 'my', name: 'Storm' }));
    expect(added()).toEqual(['Storm', 'Storm (menu)']);
    expect(run).not.toHaveBeenCalledWith('Action', 'Run', expect.anything());

    act(() => arrive.onAdd({ id: '2', prefix: 'my', name: 'Storm (menu)' }));
    expect(run).toHaveBeenCalledWith('Action', 'Run', { name: 'my/Storm (menu)' });
    expect(added()).toHaveLength(2);
    run.mockRestore();
  });
});

// Old step types (the catalogue's aliases) are shown in their new form when an action opens:
// an unsaved edit with a notice, never saved on its own.
describe('ActionsPanel and replaced step types', () => {
  const oldAction = { id: 'a2', prefix: '', name: 'Go there', hook: 0,
    content: JSON.stringify([{ Type: 'ChangeMap', Data: { MapId: '%map%' } }]) };

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    WebHelper.getAsync.mockImplementation(async (url) => {
      if (url === 'addon/actions') return [oldAction];
      if (url === 'addon/stepdefinitions') return {
        stepDefinitions: [{ value: 'Map', name: 'Map', arguments: [] }],
        // As it arrives over WebRTC: the helper lower-cases keys, so field names are values.
        aliases: [{ old: 'ChangeMap', new: 'Map', set: [{ field: 'Operation', value: 'Show' }], rename: [] }],
      };
      if (url.startsWith('addon/action?id=')) return oldAction;
      return [];
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('shows ChangeMap as Map Show, unsaved, with a notice', async () => {
    renderWithProviders(<ActionsPanel />);
    fireEvent.click(await screen.findByText('Go there'));

    expect(await screen.findByTestId('types')).toHaveTextContent('Map:Show');
    expect(screen.getByTestId('dirty')).toHaveTextContent('true');
    expect(screen.getByText(/1 step had a replaced step type/)).toBeInTheDocument();
    const { ActiveTransportManager } = await import('../../../../helpers/transport');
    expect(ActiveTransportManager.Send).not.toHaveBeenCalled();
  });
});
