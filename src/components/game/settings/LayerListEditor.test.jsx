import { vi, describe, it, expect, beforeEach } from 'vitest';
import { screen, fireEvent, within } from '@testing-library/react';
import { renderWithProviders } from '../../../setupTests';

const layerList = JSON.stringify([
  { id: 'secrets', fields: { name: 'Secrets', layerId: '150', gmOnly: 'true', hidden: 'false' } },
  { id: 'decor', fields: { name: 'Decor', layerId: '50' } },
]);

vi.mock('../../../helpers/transport', () => ({
  ActiveWebHelper: {
    get: vi.fn((url, ok) => ok([{ id: 'prop-1', name: 'customLayers', entityName: 'GameModel', value: layerList }])),
  },
  ActiveTransportManager: { Send: vi.fn(), Subscribe: vi.fn(), Unsubscribe: vi.fn() },
}));
vi.mock('../../../ClientMediator', () => ({ default: { sendCommand: vi.fn() } }));

import { ActiveTransportManager } from '../../../helpers/transport';
import { LayerListEditor } from './LayerListEditor';

const sentFlags = () => ActiveTransportManager.Send.mock.calls
  .map(([cmd]) => cmd)
  .filter((cmd) => cmd.command === 'property_list_item_update')
  .map((cmd) => [cmd.data.itemId, cmd.data.fields]);

// The buttons of a layer's "who sees it" choice.
const choice = async (layer) => within(await screen.findByRole('group', { name: `${layer}: who sees it` }));

describe('LayerListEditor — hiding layers', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows which layers are GM-only or hidden', async () => {
    renderWithProviders(<LayerListEditor gameId="game-1" />);

    const secrets = await choice('Secrets');
    expect(secrets.getByRole('button', { name: /^GM only/ })).toHaveAttribute('aria-pressed', 'true');
    expect(secrets.getByRole('button', { name: 'Visible to everyone' })).toHaveAttribute('aria-pressed', 'false');
    const decor = await choice('Decor');
    expect(decor.getByRole('button', { name: 'Visible to everyone' })).toHaveAttribute('aria-pressed', 'true');
    expect(decor.getByRole('button', { name: 'Hidden for everyone' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('hides a layer, and makes one GM-only or visible, from its row', async () => {
    renderWithProviders(<LayerListEditor gameId="game-1" />);

    const decor = await choice('Decor');
    fireEvent.click(decor.getByRole('button', { name: 'Hidden for everyone' }));
    fireEvent.click(decor.getByRole('button', { name: /^GM only/ }));
    fireEvent.click((await choice('Secrets')).getByRole('button', { name: 'Visible to everyone' }));

    expect(sentFlags()).toEqual([
      ['decor', { hidden: 'true', gmOnly: 'false' }],
      ['decor', { hidden: 'false', gmOnly: 'true' }],
      ['secrets', { hidden: 'false', gmOnly: 'false' }],
    ]);
  });

  it('sends nothing when the chosen one is clicked again', async () => {
    renderWithProviders(<LayerListEditor gameId="game-1" />);

    fireEvent.click((await choice('Secrets')).getByRole('button', { name: /^GM only/ }));

    expect(sentFlags()).toEqual([]);
  });
});
