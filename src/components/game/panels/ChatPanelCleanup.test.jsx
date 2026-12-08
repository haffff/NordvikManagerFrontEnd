import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { Provider } from '../../ui/provider';

// GMs (and co-GMs) clean up the chat in clear mode (the broom): delete one message, or clear it
// all for everyone. Outside clear mode there are no delete buttons, and players get none. The
// server deletes and tells every chat (chat_remove / chat_clear).

const game = vi.hoisted(() => ({ canEditGame: false, subscribers: new Map(), sent: [] }));

vi.mock('../../../helpers/transport', () => ({
  ActiveWebHelper: {
    getAsync: vi.fn((path) => Promise.resolve(path === 'battlemap/getchat'
      ? [
          { id: 'm2', playerId: 'ana', data: 'second', created: '2026-12-06T10:01:00Z' },
          { id: 'm1', playerId: 'ana', data: 'first', created: '2026-12-06T10:00:00Z' },
        ]
      : null)),
  },
  ActiveTransportManager: {
    Subscribe: vi.fn((name, callback) => game.subscribers.set(name, callback)),
    Unsubscribe: vi.fn((name) => game.subscribers.delete(name)),
    Send: vi.fn((command) => game.sent.push(command)),
  },
}));
vi.mock('../../../contexts/PermissionsContext', () => ({
  usePermissions: () => ({ canEditGame: game.canEditGame }),
}));
vi.mock('../../../ClientMediator', () => ({
  default: {
    register: vi.fn(),
    unregister: vi.fn(),
    fireEvent: vi.fn(),
    sendCommand: vi.fn((panel, command) => {
      if (command === 'GetPlayers') return [{ id: 'gm', name: 'Game Master' }, { id: 'ana', name: 'Ana' }];
      if (command === 'GetCurrentPlayer') return { id: 'gm' };
      if (command === 'GetOwner') return 'gm';
      return undefined;
    }),
  },
}));
vi.mock('@hlorenzi/react-dockable', () => ({ useContentContext: () => ({ setTitle: vi.fn() }) }));
vi.mock('../../uiComponents/base/BasePanel', () => ({ BasePanel: ({ children }) => <div>{children}</div> }));
vi.mock('../dice/DiceRoller', () => ({ default: () => null }));
vi.mock('../../uiComponents/PlayerAvatar', () => ({ default: () => null }));

import { ChatPanel } from './ChatPanel';

// What the GM server pushes to every chat.
const push = (event) => act(() => game.subscribers.forEach((callback) => callback({ result: 'Ok', ...event })));

const openChat = async () => {
  render(<Provider><ChatPanel /></Provider>);
  await screen.findByText('first');
};

describe('ChatPanel clean-up', () => {
  beforeEach(() => {
    game.subscribers.clear();
    game.sent = [];
  });
  afterEach(() => vi.restoreAllMocks());

  it('gives players no way to delete', async () => {
    game.canEditGame = false;
    await openChat();

    expect(screen.queryByLabelText('Clear mode')).toBeNull();
    expect(screen.queryByLabelText('Delete message')).toBeNull();
  });

  it('shows the GM no delete buttons until clear mode is on', async () => {
    game.canEditGame = true;
    await openChat();
    const broom = screen.getByLabelText('Clear mode');

    expect(screen.queryByLabelText('Delete message')).toBeNull();
    expect(broom.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(broom);
    expect(broom.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('chat-clear-mode')).toBeTruthy();
    expect(screen.getAllByLabelText('Delete message')).toHaveLength(2);

    fireEvent.click(broom);
    expect(screen.queryByLabelText('Delete message')).toBeNull();
    expect(screen.queryByTestId('chat-clear-mode')).toBeNull();
  });

  it('lets the GM delete one message in clear mode', async () => {
    game.canEditGame = true;
    await openChat();

    fireEvent.click(screen.getByLabelText('Clear mode'));
    fireEvent.click(screen.getAllByLabelText('Delete message')[1]);

    expect(game.sent).toEqual([{ command: 'chat_remove', data: 'm1' }]);
  });

  it('turns clear mode off with Done', async () => {
    game.canEditGame = true;
    await openChat();

    fireEvent.click(screen.getByLabelText('Clear mode'));
    fireEvent.click(screen.getByText('Done'));

    expect(screen.queryByLabelText('Delete message')).toBeNull();
  });

  it('clears the chat for everyone once the GM confirms Clear all, and leaves clear mode', async () => {
    game.canEditGame = true;
    await openChat();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    fireEvent.click(screen.getByLabelText('Clear mode'));

    fireEvent.click(screen.getByText('Clear all'));
    expect(game.sent).toEqual([]);
    expect(screen.getByTestId('chat-clear-mode')).toBeTruthy();

    fireEvent.click(screen.getByText('Clear all'));
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(game.sent).toEqual([{ command: 'chat_clear', data: null }]);
    expect(screen.queryByTestId('chat-clear-mode')).toBeNull();
  });

  it('drops what the server says was deleted', async () => {
    game.canEditGame = false;
    await openChat();

    push({ command: 'chat_remove', data: 'm1' });
    expect(screen.queryByText('first')).toBeNull();
    expect(screen.getByText('second')).toBeTruthy();

    push({ command: 'chat_clear', data: null });
    expect(screen.queryByText('second')).toBeNull();
    expect(screen.getByText('No messages yet')).toBeTruthy();
  });

  it('can delete a message that just arrived (it carries its id)', async () => {
    game.canEditGame = true;
    await openChat();

    fireEvent.click(screen.getByLabelText('Clear mode'));
    push({ command: 'chat_push', playerId: 'ana', data: 'live one', messageId: 'm3' });
    await screen.findByText('live one');
    fireEvent.click(screen.getAllByLabelText('Delete message')[0]);

    expect(game.sent).toEqual([{ command: 'chat_remove', data: 'm3' }]);
  });
});
