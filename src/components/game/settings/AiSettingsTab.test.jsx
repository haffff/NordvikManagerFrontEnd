import * as React from 'react';
import { screen } from '@testing-library/react';
import { vi } from 'vitest';
import { renderWithProviders } from '../../../setupTests';
import { AiSettingsTab } from './AiSettingsTab';
import { ActiveWebHelper } from '../../../helpers/transport';
import { useGameHostInfo } from '../../../host/hostInfo';

vi.mock('../../../helpers/transport', () => ({
  ActiveWebHelper: { GameId: 'game-1', getAsync: vi.fn(), postAsync: vi.fn() },
}));
vi.mock('../../../host/hostInfo', async (original) => ({ ...(await original()), useGameHostInfo: vi.fn() }));
vi.mock('../../../ClientMediator', () => ({ default: { sendCommandWaitForRegisterAsync: vi.fn().mockResolvedValue([]) } }));
vi.mock('../../ui/toaster', () => ({ toaster: { create: vi.fn() } }));

// The AI tab of Game settings and of your own Player settings: the game's /ai assistant
// (set up by GMs in Game settings), then connecting your own AI app.
describe('AiSettingsTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useGameHostInfo.mockReturnValue(null);
    ActiveWebHelper.getAsync.mockImplementation(async (path) => {
      if (path === 'assistant/settings')
        return { enabled: false, access: 0, dailyLimitPerPlayer: 20, actAsPlayerId: null, serverConfigured: true, model: 'm', canEdit: true };
      if (path === 'agent/players') return [{ id: 'me', name: 'Gina' }];
      if (path === 'agent/connection') return { urls: ['http://localhost:8213/mcp'], public: false };
      if (path === 'agent/tokens') return [];
      return undefined;
    });
  });

  it('in Game settings, lets a GM set up the assistant and connect an AI app', async () => {
    renderWithProviders(<AiSettingsTab forGm />);

    expect(await screen.findByLabelText('Answer /ai in this game')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Make connection' })).toBeTruthy();
  });

  it('in Player settings, only says whether /ai works, pointing a GM to Game settings', async () => {
    renderWithProviders(<AiSettingsTab />);

    expect(await screen.findByText(/You change this in Game settings → AI/)).toBeTruthy();
    expect(screen.queryByLabelText('Answer /ai in this game')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(await screen.findByRole('button', { name: 'Make connection' })).toBeTruthy();
  });
});
