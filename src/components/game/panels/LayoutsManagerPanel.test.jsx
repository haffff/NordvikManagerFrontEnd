import { vi, describe, it, expect, beforeEach } from 'vitest';
import { screen, waitFor, act, fireEvent } from '@testing-library/react';
import { renderWithProviders } from '../../../setupTests';

const subHandlers = {};
vi.mock('../../uiComponents/base/Subscribable', () => ({
  default: ({ commandPrefix, onMessage }) => { subHandlers[commandPrefix] = onMessage; return null; },
}));
vi.mock('../../uiComponents/base/CollectionSyncer', () => ({ default: () => null }));
vi.mock('../../uiComponents/base/BasePanel', () => ({ BasePanel: ({ children }) => <div>{children}</div> }));
vi.mock('../../uiComponents/base/Modals/InputModal', () => ({ default: () => null }));
vi.mock('../settings/LayoutSettingsPanel', () => ({ default: () => null }));

vi.mock('@hlorenzi/react-dockable', () => ({
  useContentContext: () => ({ setTitle: vi.fn(), setPreferredSize: vi.fn() }),
  spawnFloating: vi.fn(),
}));

// Flatten the Chakra Select compound into a plain <select> we can drive.
vi.mock('../../ui/select', () => ({
  SelectRoot: ({ value, onValueChange, children }) => (
    <select data-testid="default-select" value={value?.[0] ?? ''}
      onChange={(e) => onValueChange({ value: [e.target.value] })}>{children}</select>
  ),
  SelectContent: ({ children }) => <>{children}</>,
  SelectItem: ({ item, children }) => <option value={item.value}>{children}</option>,
  SelectTrigger: () => null,
  SelectValueText: () => null,
}));

vi.mock('../../../helpers/transport', () => ({
  ActiveWebHelper: { get: vi.fn(), getAsync: vi.fn() },
  ActiveTransportManager: { Send: vi.fn() },
}));
vi.mock('../../../helpers/LayoutCloneHelper', () => ({
  default: { GetCloneForSaving: vi.fn(() => ({ __clone: true })) },
}));
vi.mock('../../../ClientMediator', () => ({
  default: {
    sendCommand: vi.fn((panel, cmd) => {
      if (cmd === 'GetGameId') return 'game-1';
      if (cmd === 'GetLayout') return { id: 'layout-A' };
      return undefined;
    }),
  },
}));
vi.mock('../../BattleMap/Factories/CommandFactory', () => ({
  default: {
    CreateLayoutUpdateCommand: (data) => ({ command: 'layout_update', data }),
    CreateLayoutRemoveCommand: (id) => ({ command: 'layout_remove', data: id }),
    CreateLayoutForceCommand: (id) => ({ command: 'layout_forcechange', data: id }),
    CreateLayoutAssignCommand: (playerId, layoutId) => ({ command: 'layout_assign', data: { playerId, layoutId: layoutId ?? null } }),
    CreateLayoutAddCommand: (data) => ({ command: 'layout_add', data }),
    CreateUpdatePermissionsCommand: (id, entityType, permissions) => ({
      command: 'permission_update', data: { id, entityType, permissions },
    }),
  },
}));

import { ActiveWebHelper as WebHelper, ActiveTransportManager as Transport } from '../../../helpers/transport';
import { LayoutsManagerPanel } from './LayoutsManagerPanel';
import ClientMediator from '../../../ClientMediator';

const EMPTY = '00000000-0000-0000-0000-000000000000';
const LAYOUTS = [
  { id: 'layout-A', name: 'Combat', default: true, gameModelId: 'game-1' },
  { id: 'layout-B', name: 'Exploration', default: false, gameModelId: 'game-1' },
];

const fakeState = { ref: { current: { rootPanel: {} } } };

beforeEach(() => {
  vi.clearAllMocks();
  WebHelper.get.mockImplementation((path, cb) => cb(LAYOUTS.map((l) => ({ ...l }))));
  WebHelper.getAsync.mockResolvedValue({}); // no share rows
});

const render = () => renderWithProviders(<LayoutsManagerPanel state={fakeState} battlemapsRef={{ current: [] }} />);
const ready = () => waitFor(() => expect(screen.getAllByLabelText('Apply this layout')).toHaveLength(2));

describe('LayoutsManagerPanel', () => {
  it('renders one row per layout with the default marked', async () => {
    render();
    await ready();
    expect(screen.getByText('★ default')).toBeInTheDocument();
    expect(screen.getByTestId('default-select')).toHaveValue('layout-A');
  });

  it('changing the default combobox sends layout_update{default:true} and flips the badge', async () => {
    render();
    await ready();

    fireEvent.change(screen.getByTestId('default-select'), { target: { value: 'layout-B' } });

    expect(Transport.Send).toHaveBeenCalledWith({
      command: 'layout_update',
      data: { id: 'layout-B', default: true, gameModelId: 'game-1' },
    });
    // optimistic: the select now shows B
    expect(screen.getByTestId('default-select')).toHaveValue('layout-B');
  });

  it('"Overwrite with current arrangement" sends layout_update with a value string', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render();
    await ready();

    fireEvent.click(screen.getAllByLabelText('Overwrite with current arrangement')[1]); // row B

    expect(Transport.Send).toHaveBeenCalledWith({
      command: 'layout_update',
      data: { id: 'layout-B', gameModelId: 'game-1', value: JSON.stringify({ __clone: true }) },
    });
  });

  it('"Share with all players" sends permission_update granting SEE to everyone', async () => {
    render();
    await ready();

    fireEvent.click(screen.getAllByLabelText('Share with all players')[1]); // row B

    expect(Transport.Send).toHaveBeenCalledWith({
      command: 'permission_update',
      data: { id: 'layout-B', entityType: 'LayoutModel', permissions: { [EMPTY]: 1 } },
    });
  });

  it('"Force onto other players" is disabled until the layout is shared', async () => {
    render();
    await ready();

    const forceButtons = screen.getAllByLabelText('Force onto other players');
    expect(forceButtons[0]).toBeDisabled(); // row A, not shared
    expect(forceButtons[1]).toBeDisabled(); // row B, not shared

    fireEvent.click(forceButtons[1]);
    expect(Transport.Send).not.toHaveBeenCalledWith(
      expect.objectContaining({ command: 'layout_forcechange' })
    );
  });

  it('"Force onto other players" is enabled once the layout is shared, and sends layout_forcechange', async () => {
    WebHelper.getAsync.mockImplementation((url) =>
      Promise.resolve(url.includes('layout-B') ? { [EMPTY]: 1 } : {})
    );
    render();
    await ready();

    const forceButtons = screen.getAllByLabelText('Force onto other players');
    await waitFor(() => expect(forceButtons[1]).not.toBeDisabled());
    expect(forceButtons[0]).toBeDisabled(); // row A still unshared

    fireEvent.click(forceButtons[1]);
    expect(Transport.Send).toHaveBeenCalledWith({ command: 'layout_forcechange', data: 'layout-B' });
  });

  it('an incoming layout_update{default:true} moves the default badge', async () => {
    render();
    await ready();

    act(() => subHandlers['layout_update']({ data: { id: 'layout-B', default: true } }));

    expect(screen.getByTestId('default-select')).toHaveValue('layout-B');
  });

  describe('layout for each player', () => {
    const PLAYERS = [
      { id: 'p-alice', name: 'Alice' },
      { id: 'p-gm', name: 'Gina' },
      { id: 'p-bot', name: 'Bot', isAgent: true },
    ];
    beforeEach(() => {
      ClientMediator.sendCommand.mockImplementation((panel, cmd) => {
        if (cmd === 'GetGameId') return 'game-1';
        if (cmd === 'GetLayout') return { id: 'layout-A' };
        if (cmd === 'GetPlayers') return PLAYERS;
        if (cmd === 'GetCurrentPlayer') return { id: 'p-gm' };
        return undefined;
      });
      WebHelper.get.mockImplementation((path, cb) => cb([
        { ...LAYOUTS[0] },
        { ...LAYOUTS[1], playerIds: ['p-gm'] },
      ]));
    });
    const selectOf = (playerId) => screen.getByTestId(`player-layout-${playerId}`).querySelector('select');

    it('lists the people (you first, no AI players) with the layout each gets', async () => {
      render();
      await ready();

      const rows = screen.getAllByTestId(/^player-layout-/);
      expect(rows.map((r) => r.dataset.testid)).toEqual(['player-layout-p-gm', 'player-layout-p-alice']);
      // Her row, and the badge on Exploration (her layout).
      expect(screen.getAllByText('Gina (you)')).toHaveLength(2);
      expect(screen.queryByText('Bot')).toBeNull();
      expect(screen.getByText('1 with their own')).toBeInTheDocument(); // the accordion's header
      expect(selectOf('p-gm')).toHaveValue('layout-B');
      expect(selectOf('p-alice')).toHaveValue('__default');
    });

    it('picking a layout sends layout_assign; the game default sends null', async () => {
      render();
      await ready();

      fireEvent.change(selectOf('p-alice'), { target: { value: 'layout-A' } });
      expect(Transport.Send).toHaveBeenCalledWith({ command: 'layout_assign', data: { playerId: 'p-alice', layoutId: 'layout-A' } });
      expect(selectOf('p-alice')).toHaveValue('layout-A');

      fireEvent.change(selectOf('p-gm'), { target: { value: '__default' } });
      expect(Transport.Send).toHaveBeenCalledWith({ command: 'layout_assign', data: { playerId: 'p-gm', layoutId: null } });
      expect(selectOf('p-gm')).toHaveValue('__default');
    });

    it("another GM's layout_assign moves the player", async () => {
      render();
      await ready();

      act(() => subHandlers['layout_assign']({ result: 'Ok', data: { playerId: 'p-alice', layoutId: 'layout-B' } }));

      expect(selectOf('p-alice')).toHaveValue('layout-B');
    });
  });
});
