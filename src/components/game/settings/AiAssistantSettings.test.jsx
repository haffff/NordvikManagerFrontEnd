import * as React from 'react';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { renderWithProviders } from '../../../setupTests';
import { AiAssistantSettings } from './AiAssistantSettings';
import { ActiveWebHelper } from '../../../helpers/transport';
import ClientMediator from '../../../ClientMediator';
import { toaster } from '../../ui/toaster';
import { useGameHostInfo } from '../../../host/hostInfo';

// jsdom has no PointerEvent; the Switch (Zag) makes one when its input loses focus.
if (!window.PointerEvent) window.PointerEvent = class PointerEvent extends MouseEvent {};

vi.mock('../../../helpers/transport', () => ({
  ActiveWebHelper: { GameId: 'game-1', getAsync: vi.fn(), postAsync: vi.fn() },
}));
vi.mock('../../../host/hostInfo', async (original) => ({ ...(await original()), useGameHostInfo: vi.fn() }));
vi.mock('../../../ClientMediator', () => ({ default: { sendCommandWaitForRegisterAsync: vi.fn() } }));
vi.mock('../../ui/toaster', () => ({ toaster: { create: vi.fn() } }));

const settings = (overrides = {}) => ({
  enabled: false, access: 0, dailyLimitPerPlayer: 20, actAsPlayerId: null,
  serverConfigured: true, model: 'gpt-4.1-mini', canEdit: true, ...overrides,
});

describe('AiAssistantSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useGameHostInfo.mockReturnValue(null);
    ClientMediator.sendCommandWaitForRegisterAsync.mockResolvedValue([
      { id: 'gm', name: 'Gina' }, { id: 'narrator', name: 'Narrator', isAgent: true },
    ]);
  });

  it('lets a GM turn it on for everyone, acting as an AI player', async () => {
    const user = userEvent.setup();
    ActiveWebHelper.getAsync.mockResolvedValue(settings());
    ActiveWebHelper.postAsync.mockResolvedValue({ status: 200, body: settings({ enabled: true }) });
    renderWithProviders(<AiAssistantSettings />);

    expect(await screen.findByText('Answers with gpt-4.1-mini.')).toBeTruthy();
    await user.click(screen.getByLabelText('Answer /ai in this game'));
    await user.selectOptions(screen.getByLabelText('Who may ask'), '1');
    await user.clear(screen.getByLabelText('Questions per player a day'));
    await user.type(screen.getByLabelText('Questions per player a day'), '5');
    await waitFor(() => expect(screen.getByLabelText('Speaks as').options.length).toBe(2));
    await user.selectOptions(screen.getByLabelText('Speaks as'), 'narrator');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(ActiveWebHelper.postAsync).toHaveBeenCalledWith('assistant/settings', {
      gameId: 'game-1', enabled: true, access: 1, dailyLimitPerPlayer: 5, actAsPlayerId: 'narrator',
    }));
    expect(toaster.create).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }));
  });

  it('tells players what the GM chose, without the settings', async () => {
    ActiveWebHelper.getAsync.mockResolvedValue(settings({ enabled: true, access: 'Everyone', dailyLimitPerPlayer: 10, canEdit: false }));
    renderWithProviders(<AiAssistantSettings />);

    expect(await screen.findByText('Every player may ask, 10 questions a day.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('says when the AI player it spoke as is gone', async () => {
    ActiveWebHelper.getAsync.mockResolvedValue(settings({ actAsPlayerId: 'gone' }));
    renderWithProviders(<AiAssistantSettings />);

    const select = await screen.findByLabelText('Speaks as');
    await waitFor(() => expect(select.selectedOptions[0]?.text).toBe('A removed AI player: choose another'));
  });

  it("says a game hosted in a browser can't use it", async () => {
    useGameHostInfo.mockReturnValue({ kind: 'browser', unavailable: [{ path: 'api/Agent' }] });
    ActiveWebHelper.getAsync.mockResolvedValue(settings({ serverConfigured: false }));
    renderWithProviders(<AiAssistantSettings />);

    expect(await screen.findByText(/needs a GM server/)).toBeTruthy();
    // the settings stay in view, greyed out
    expect(screen.getByLabelText('Answer /ai in this game')).toBeDisabled();
    expect(screen.getByLabelText('Who may ask')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(ActiveWebHelper.getAsync).not.toHaveBeenCalled();
  });

  it('says when the server has no AI provider', async () => {
    ActiveWebHelper.getAsync.mockResolvedValue(settings({ serverConfigured: false, model: null }));
    renderWithProviders(<AiAssistantSettings />);

    expect(await screen.findByText(/has no AI provider/)).toBeTruthy();
    expect(screen.getByLabelText('Answer /ai in this game')).toBeDisabled();
    expect(screen.getByLabelText('Speaks as')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(screen.queryByText(/Answers with/)).toBeNull();
  });

  it('shows the server\'s reason when saving is refused', async () => {
    const user = userEvent.setup();
    ActiveWebHelper.getAsync.mockResolvedValue(settings());
    ActiveWebHelper.postAsync.mockResolvedValue({ status: 400, body: { error: 'Not an AI player of this game.' } });
    renderWithProviders(<AiAssistantSettings />);

    await user.click(await screen.findByRole('button', { name: 'Save' }));

    await waitFor(() => expect(toaster.create).toHaveBeenCalledWith(expect.objectContaining({
      type: 'error', description: "Couldn't save: Not an AI player of this game.",
    })));
  });
});
