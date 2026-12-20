import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { renderWithProviders } from '../../../../setupTests';
import { AddonContextMenu } from './AddonContextMenu';
import DropDownItem from './DropDownItem';
import { addMenuItem, getMenuContext, resetMenuItems } from './menuItemsStore';

// The right-click menu of rows that have none of their own (turn order, players, chat, ...):
// only addon items, with what was clicked as the action's variables.
describe('AddonContextMenu', () => {
  beforeEach(() => resetMenuItems());
  afterEach(() => resetMenuItems());

  const addItem = (viewId, name, onClick = () => {}) =>
    act(() => addMenuItem(viewId, <DropDownItem key={name} name={name} onClick={onClick} />));

  it('renders the row alone while the location has no items', () => {
    renderWithProviders(
      <AddonContextMenu viewId="players_item" context={{ targetPlayerId: 'p1' }}><div>Alice</div></AddonContextMenu>
    );
    fireEvent.contextMenu(screen.getByText('Alice'));
    expect(screen.queryByRole('menuitem')).toBeNull();
  });

  it('shows the location\'s items and gives the item the context read when the menu opened', async () => {
    let name = 'Alice';
    const onClick = vi.fn(() => getMenuContext('players_item'));
    addItem('players_item', 'Whisper', onClick);
    renderWithProviders(
      <AddonContextMenu viewId="players_item" context={() => ({ targetPlayerId: 'p1', targetPlayerName: name })}>
        <div>Alice</div>
      </AddonContextMenu>
    );

    name = 'Alice (renamed)';
    fireEvent.contextMenu(screen.getByText('Alice'));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Whisper' }));

    expect(onClick).toHaveReturnedWith({ targetPlayerId: 'p1', targetPlayerName: 'Alice (renamed)' });
  });

  it('shows nothing of another location', () => {
    addItem('chat_message', 'Reroll');
    renderWithProviders(<AddonContextMenu viewId="players_item" context={{}}><div>Alice</div></AddonContextMenu>);
    fireEvent.contextMenu(screen.getByText('Alice'));
    expect(screen.queryByRole('menuitem')).toBeNull();
  });

  it('can make the row itself the trigger, where no wrapper is allowed (a table row)', async () => {
    addItem('properties_item', 'Use as initiative');
    renderWithProviders(
      <table><tbody>
        <AddonContextMenu viewId="properties_item" asChild context={{ propertyName: 'dex' }}>
          <tr data-testid="row"><td>dex</td></tr>
        </AddonContextMenu>
      </tbody></table>
    );
    // No element between the body and the row.
    expect(screen.getByTestId('row').parentElement.tagName).toBe('TBODY');
    fireEvent.contextMenu(screen.getByText('dex'));
    expect(await screen.findByRole('menuitem', { name: 'Use as initiative' })).toBeInTheDocument();
  });

  it('offers nothing while disabled', () => {
    addItem('properties_item', 'Use as initiative');
    renderWithProviders(
      <AddonContextMenu viewId="properties_item" disabled context={{}}><div>unsaved</div></AddonContextMenu>
    );
    fireEvent.contextMenu(screen.getByText('unsaved'));
    expect(screen.queryByRole('menuitem')).toBeNull();
  });
});
