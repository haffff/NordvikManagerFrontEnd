import React from 'react';
import { act, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { renderWithProviders } from '../../../setupTests';

vi.mock('../../uiComponents/base/BasePanel', () => ({ BasePanel: ({ children }) => <div>{children}</div> }));
vi.mock('@hlorenzi/react-dockable', () => ({ useContentContext: () => ({ setTitle: vi.fn() }) }));
vi.mock('../turnOrder/TurnOrderService', () => {
  const fn = () => vi.fn(() => Promise.resolve(true));
  return {
    TurnOrderService: {
      Next: fn(), Previous: fn(), Sort: fn(), Reset: fn(), EndTurn: fn(), GoTo: fn(),
      Add: fn(), Remove: fn(), SetInitiative: fn(), SetHidden: fn(), Reorder: fn(),
    },
  };
});
vi.mock('../../../ClientMediator', () => ({
  default: {
    sendCommand: vi.fn(),
    sendCommandAsync: vi.fn(async (panel, command) => (command === 'GetActiveBattleMapId' ? 'bm-1' : undefined)),
  },
}));

import ClientMediator from '../../../ClientMediator';
import { TurnOrderService } from '../turnOrder/TurnOrderService';
import { setTurnOrderState } from '../turnOrder/turnOrderStore';
import { TurnOrderPanel } from './TurnOrderPanel';
import { addMenuItem, getMenuContext, resetMenuItems } from '../../uiComponents/base/DDItems/menuItemsStore';
import DropDownItem from '../../uiComponents/base/DDItems/DropDownItem';

const entries = [
  { id: 'e1', name: 'Hero', initiative: 18, elementId: 't1', hidden: false },
  { id: 'e2', name: 'Goblin', initiative: 12, elementId: 't2', hidden: true },
  { id: 'e3', name: 'Lair action', initiative: 20, elementId: null, hidden: false },
];
const gmState = { mapId: 'map-1', round: 2, currentEntryId: 'e1', currentHidden: false, canEdit: true, canEndTurn: true, entries };
const playerState = (over) => ({
  mapId: 'map-1', round: 2, currentEntryId: 'e1', currentHidden: false, canEdit: false, canEndTurn: false,
  entries: entries.filter((e) => !e.hidden), ...over,
});

const show = (state) => {
  act(() => setTurnOrderState(state));
  return renderWithProviders(<TurnOrderPanel />);
};
const row = (name) => screen.getByText(name).closest('[data-entry]');

describe('TurnOrderPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    act(() => setTurnOrderState(null));
  });

  it('without a map on screen, says so', () => {
    show(null);
    expect(screen.getByText(/open a battle map/i)).toBeInTheDocument();
  });

  describe('as the GM', () => {
    it('shows the round, every entry (hidden ones marked) and whose turn it is', () => {
      show(gmState);

      expect(screen.getByText('Round 2')).toBeInTheDocument();
      expect(row('Hero')).toHaveAttribute('aria-current', 'true');
      expect(row('Goblin')).toHaveAttribute('data-hidden', 'true');
      expect(row('Lair action')).toHaveAttribute('aria-current', 'false');
    });

    it('Previous, Next, Sort and Reset drive the order', async () => {
      show(gmState);

      await userEvent.click(screen.getByRole('button', { name: 'Previous turn' }));
      await userEvent.click(screen.getByRole('button', { name: 'Next turn' }));
      await userEvent.click(screen.getByRole('button', { name: 'Sort by initiative' }));
      await userEvent.click(screen.getByRole('button', { name: 'Restart at round 1' }));

      expect(TurnOrderService.Previous).toHaveBeenCalled();
      expect(TurnOrderService.Next).toHaveBeenCalled();
      expect(TurnOrderService.Sort).toHaveBeenCalled();
      expect(TurnOrderService.Reset).toHaveBeenCalledWith({ clear: false });
    });

    // Dragged by the grip only, so the initiative field and buttons stay usable.
    it('entries are reordered by dragging their grip, not the row', () => {
      show(gmState);
      expect(row('Hero')).not.toHaveAttribute('draggable', 'true');

      const grip = row('Lair action').querySelector('[data-drag-handle]');
      expect(grip).toHaveAttribute('draggable', 'true');
      fireEvent.dragStart(grip);
      fireEvent.drop(row('Hero'));

      expect(TurnOrderService.Reorder).toHaveBeenCalledWith({ entryIds: ['e3', 'e1', 'e2'] });
    });

    it('initiative is saved when leaving the field', async () => {
      show(gmState);
      const field = screen.getByRole('textbox', { name: 'Initiative of Goblin' });

      await userEvent.clear(field);
      await userEvent.type(field, '14');
      fireEvent.blur(field);

      expect(TurnOrderService.SetInitiative).toHaveBeenCalledWith({ entryId: 'e2', initiative: '14' });
    });

    it('entries can be hidden, shown, removed, made current, and free entries added', async () => {
      show(gmState);

      await userEvent.click(screen.getByRole('button', { name: 'Show Goblin to players' }));
      await userEvent.click(screen.getByRole('button', { name: 'Hide Hero from players' }));
      await userEvent.click(screen.getByRole('button', { name: 'Remove Lair action' }));
      await userEvent.click(screen.getByRole('button', { name: "Make it Goblin's turn" }));
      await userEvent.type(screen.getByRole('textbox', { name: 'New entry' }), 'Reinforcements{Enter}');

      expect(TurnOrderService.SetHidden).toHaveBeenCalledWith({ entryId: 'e2', hidden: false });
      expect(TurnOrderService.SetHidden).toHaveBeenCalledWith({ entryId: 'e1', hidden: true });
      expect(TurnOrderService.Remove).toHaveBeenCalledWith({ entryIds: ['e3'] });
      expect(TurnOrderService.GoTo).toHaveBeenCalledWith({ entryId: 'e2' });
      expect(TurnOrderService.Add).toHaveBeenCalledWith({ name: 'Reinforcements' });
    });
  });

  describe('as a player', () => {
    it('sees no editing controls', () => {
      show(playerState());

      expect(screen.queryByRole('button', { name: 'Next turn' })).toBeNull();
      expect(screen.queryByRole('textbox', { name: /Initiative of/ })).toBeNull();
      expect(screen.queryByRole('button', { name: /Remove/ })).toBeNull();
      expect(screen.getByText('18')).toBeInTheDocument();
    });

    it("on a hidden entry's turn, sees that someone unseen is acting", () => {
      show(playerState({ currentEntryId: null, currentHidden: true }));

      expect(screen.getByLabelText('A hidden turn')).toBeInTheDocument();
      expect(row('Hero')).toHaveAttribute('aria-current', 'false');
    });

    it('can end their own turn, and only then', async () => {
      const view = show(playerState({ canEndTurn: true }));
      await userEvent.click(screen.getByRole('button', { name: 'End my turn' }));
      expect(TurnOrderService.EndTurn).toHaveBeenCalled();

      view.unmount();
      show(playerState({ canEndTurn: false }));
      expect(screen.queryByRole('button', { name: 'End my turn' })).toBeNull();
    });
  });

  it("clicking a token's entry shows it on the map", async () => {
    show(playerState());

    await userEvent.click(screen.getByText('Hero'));

    await waitFor(() => expect(ClientMediator.sendCommand).toHaveBeenCalledWith('BattleMap', 'FocusElement', { contextId: 'bm-1', elementId: 't1' }));
  });
});

describe('TurnOrderPanel, when is my turn', () => {
  const mine = (id) => entries.filter((e) => !e.hidden).map((e) => ({ ...e, controlled: e.id === id }));

  it('tells a player how many turns until theirs', () => {
    // visible order: Hero (current), Lair action — the player's token is two turns away
    show(playerState({ entries: [...mine('none'), { id: 'e4', name: 'Rogue', controlled: true }] }));
    expect(screen.getByText('Your turn in 2 turns')).toBeInTheDocument();
  });

  it("says when they're up next", () => {
    show(playerState({ entries: mine('e3') }));
    expect(screen.getByText("You're up next")).toBeInTheDocument();
  });

  it("says when it's their turn", () => {
    show(playerState({ canEndTurn: true, entries: mine('e1') }));
    expect(screen.getByText("It's your turn")).toBeInTheDocument();
  });

  it('shows nothing to the GM or to a player with no token in the order', () => {
    show(gmState);
    expect(screen.queryByText(/your turn|up next/i)).toBeNull();
  });
});

// Location "turnorder_entry": addon items on an entry's right-click menu.
describe('TurnOrderPanel addon menu', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMenuItems();
    act(() => setTurnOrderState(null));
  });
  afterEach(() => resetMenuItems());

  it('passes the right-clicked entry, its token and the map', async () => {
    const onClick = vi.fn(() => getMenuContext('turnorder_entry'));
    act(() => addMenuItem('turnorder_entry', <DropDownItem key="delay" name="Delay turn" onClick={onClick} />));
    show(playerState());

    fireEvent.contextMenu(row('Hero'));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delay turn' }));

    expect(onClick).toHaveReturnedWith({ mapId: 'map-1', entryId: 'e1', elementId: 't1', entryName: 'Hero', initiative: 18 });
  });

  it('gives an entry without a token an empty elementId', async () => {
    const onClick = vi.fn(() => getMenuContext('turnorder_entry'));
    act(() => addMenuItem('turnorder_entry', <DropDownItem key="delay" name="Delay turn" onClick={onClick} />));
    show(gmState);

    fireEvent.contextMenu(row('Lair action'));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delay turn' }));

    expect(onClick).toHaveReturnedWith(expect.objectContaining({ entryId: 'e3', elementId: '' }));
  });

  it('keeps the rows as they are without addon items', () => {
    show(gmState);
    fireEvent.contextMenu(row('Hero'));
    expect(screen.queryByRole('menuitem')).toBeNull();
  });
});
