import * as React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import { renderWithProviders } from '../../../setupTests';
import { AiSettingsTab } from './AiSettingsTab';
import { ActiveTransportManager, ActiveWebHelper } from '../../../helpers/transport';
import { useGameHostInfo } from '../../../host/hostInfo';
import ClientMediator from '../../../ClientMediator';

vi.mock('../../../helpers/transport', () => ({
  ActiveWebHelper: { GameId: 'game-1', getAsync: vi.fn(), postAsync: vi.fn() },
  ActiveTransportManager: { Send: vi.fn(), Subscribe: vi.fn(), Unsubscribe: vi.fn() },
}));
vi.mock('../../../host/hostInfo', async (original) => ({ ...(await original()), useGameHostInfo: vi.fn() }));
vi.mock('../../../ClientMediator', () => ({
  default: { sendCommandWaitForRegisterAsync: vi.fn().mockResolvedValue([]), sendCommandAsync: vi.fn().mockResolvedValue(undefined) },
}));
vi.mock('../../ui/toaster', () => ({ toaster: { create: vi.fn() } }));

// jsdom has no PointerEvent; Chakra's Switch needs it when clicked.
if (!window.PointerEvent) window.PointerEvent = class PointerEvent extends MouseEvent {};

// The AI tab of Game settings and of your own Player settings: the game's AI switches (GMs),
// the game's /ai assistant (set up by GMs in Game settings), then connecting your own AI app.
describe('AiSettingsTab', () => {
  let gameProperties;

  beforeEach(() => {
    vi.clearAllMocks();
    useGameHostInfo.mockReturnValue(null);
    gameProperties = [
      { id: 'p1', name: 'enableLlms', value: 'true', parentId: 'game-1' },
      { id: 'p2', name: 'enableAiPlayers', value: 'false', parentId: 'game-1' },
    ];
    ActiveWebHelper.getAsync.mockImplementation(async (path) => {
      if (path === 'properties/QueryProperties?parentIds=game-1') return gameProperties;
      if (path === 'assistant/settings')
        return { enabled: false, access: 0, dailyLimitPerPlayer: 20, actAsPlayerId: null, serverConfigured: true, model: 'm', canEdit: true };
      if (path === 'agent/players') return [{ id: 'me', name: 'Gina' }];
      if (path === 'agent/connection') return { urls: ['http://localhost:8213/mcp'], public: false };
      if (path === 'agent/tokens') return [];
      return undefined;
    });
  });

  it('in Game settings, shows the switches, then lets a GM set up the assistant and connect an AI app', async () => {
    renderWithProviders(<AiSettingsTab forGm />);

    expect(await screen.findByLabelText('Answer /ai in this game')).toBeTruthy();
    expect(screen.getByLabelText('Enable LLMs').checked).toBe(true);
    expect(screen.getByLabelText('Enable AI players').checked).toBe(false);
    expect(screen.getByLabelText('Allow changing the game').checked).toBe(false);
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Make connection' })).toBeTruthy();
  });

  it('in Player settings, only says whether /ai works, pointing a GM to Game settings', async () => {
    renderWithProviders(<AiSettingsTab />);

    expect(await screen.findByText(/You change this in Game settings → AI/)).toBeTruthy();
    expect(screen.queryByLabelText('Enable LLMs')).toBeNull();
    expect(screen.queryByLabelText('Answer /ai in this game')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(await screen.findByRole('button', { name: 'Make connection' })).toBeTruthy();
  });

  it('with LLMs off, shows nothing about AI to a player but that it is off', async () => {
    gameProperties = [];
    renderWithProviders(<AiSettingsTab />);

    expect(await screen.findByText('AI is off in this game')).toBeTruthy();
    expect(screen.getByText(/A GM turns it on/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Make connection' })).toBeNull();
    expect(screen.queryByText(/AI assistant/)).toBeNull();
  });

  it('a GM turns LLMs on: a new game property, and the AI settings appear', async () => {
    gameProperties = [];
    renderWithProviders(<AiSettingsTab forGm />);
    const llms = await screen.findByLabelText('Enable LLMs');
    // Off until the game's properties are in: a click before that does nothing.
    await waitFor(() => expect(llms.disabled).toBe(false));
    expect(screen.getByLabelText('Enable AI players').disabled).toBe(true);

    fireEvent.click(llms);

    await waitFor(() => expect(ActiveTransportManager.Send).toHaveBeenCalledWith({
      command: 'property_add',
      data: { name: 'enableLlms', value: 'true', parentId: 'game-1', EntityName: 'GameModel' },
    }));
    expect(await screen.findByLabelText('Answer /ai in this game')).toBeTruthy();
  });

  it('a GM turns AI players on: the existing property is updated', async () => {
    renderWithProviders(<AiSettingsTab forGm />);
    const aiPlayers = await screen.findByLabelText('Enable AI players');
    await waitFor(() => expect(aiPlayers.disabled).toBe(false));

    fireEvent.click(aiPlayers);

    await waitFor(() => expect(ClientMediator.sendCommandAsync).toHaveBeenCalledWith('properties', 'UpdateBulk', {
      properties: [{ id: 'p2', name: 'enableAiPlayers', value: 'true', parentId: 'game-1' }],
    }));
  });

  it('a GM allows changing the game: a new game property', async () => {
    renderWithProviders(<AiSettingsTab forGm />);
    const changes = await screen.findByLabelText('Allow changing the game');
    await waitFor(() => expect(changes.disabled).toBe(false));

    fireEvent.click(changes);

    await waitFor(() => expect(ActiveTransportManager.Send).toHaveBeenCalledWith({
      command: 'property_add',
      data: { name: 'allowAiGameChanges', value: 'true', parentId: 'game-1', EntityName: 'GameModel' },
    }));
    expect(screen.getByLabelText('Allow changing the game').checked).toBe(true);
  });

  it('follows a switch another GM flips', async () => {
    renderWithProviders(<AiSettingsTab forGm />);
    await screen.findByLabelText('Answer /ai in this game');
    // The switches' own subscription (the hook also listens for reconnects).
    const onMessage = ActiveTransportManager.Subscribe.mock.calls.find(([key]) => String(key).startsWith('aiSwitches'))[1];

    gameProperties = [{ id: 'p1', name: 'enableLlms', value: 'false', parentId: 'game-1' }];
    onMessage({ command: 'property_update', data: { name: 'enableLlms', value: 'false' } });

    expect(await screen.findByText(/Turn on Enable LLMs to set up/)).toBeTruthy();
    expect(screen.queryByLabelText('Answer /ai in this game')).toBeNull();
  });
});
