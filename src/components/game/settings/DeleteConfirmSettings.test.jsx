import { vi, describe, it, expect, beforeEach } from 'vitest';
import { screen, fireEvent, act } from '@testing-library/react';
import { renderWithProviders } from '../../../setupTests';

const listeners = new Map();
vi.mock('../../../helpers/transport', () => ({
  ActiveTransportManager: {
    Send: vi.fn(),
    Subscribe: vi.fn((key, cb) => listeners.set(key, cb)),
    Unsubscribe: vi.fn((key) => listeners.delete(key)),
  },
}));

import { ActiveTransportManager } from '../../../helpers/transport';
import { DeleteConfirmSettings, LIST_COMMAND, FORGET_COMMAND } from './DeleteConfirmSettings';

// What the server answers the sender (camelized keys, as over WebRTC).
const answer = (command, data) => act(() => listeners.forEach((cb) => cb({ command, result: 'Ok', data })));

describe('DeleteConfirmSettings', () => {
  beforeEach(() => { vi.clearAllMocks(); listeners.clear(); });

  it('asks the server for your "don\'t ask again" answers and lists them', async () => {
    renderWithProviders(<DeleteConfirmSettings />);
    expect(ActiveTransportManager.Send).toHaveBeenCalledWith({ command: LIST_COMMAND });

    answer(LIST_COMMAND, ['poll', '']);

    expect(await screen.findByText('poll')).toBeInTheDocument();
    expect(screen.getByText("This game's own actions")).toBeInTheDocument();
  });

  it('asks again for one, and drops it once the server says so', async () => {
    renderWithProviders(<DeleteConfirmSettings />);
    answer(LIST_COMMAND, ['poll', 'dnd5e']);
    const buttons = await screen.findAllByRole('button', { name: 'Ask again' });

    fireEvent.click(buttons[0]);
    expect(ActiveTransportManager.Send).toHaveBeenCalledWith({ command: FORGET_COMMAND, data: { prefix: 'poll' } });
    answer(FORGET_COMMAND, { prefix: 'poll' });

    expect(screen.queryByText('poll')).toBeNull();
    expect(screen.getByText('dnd5e')).toBeInTheDocument();
  });

  it('says when every action asks', async () => {
    renderWithProviders(<DeleteConfirmSettings />);
    answer(LIST_COMMAND, []);
    expect(await screen.findByText('Every action asks.')).toBeInTheDocument();
  });
});
