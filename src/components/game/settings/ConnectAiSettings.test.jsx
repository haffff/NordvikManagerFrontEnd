import * as React from 'react';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { renderWithProviders } from '../../../setupTests';
import { ConnectAiSettings } from './ConnectAiSettings';
import { ActiveWebHelper } from '../../../helpers/transport';
import { useGameHostInfo } from '../../../host/hostInfo';
import { toaster } from '../../ui/toaster';
import { downloadClaudeDesktopExtension } from './claudeDesktop/claudeDesktopExtension';

vi.mock('../../../helpers/transport', () => ({
  ActiveWebHelper: { GameId: 'game-1', getAsync: vi.fn(), postAsync: vi.fn() },
}));
vi.mock('../../../host/hostInfo', async (original) => ({ ...(await original()), useGameHostInfo: vi.fn() }));
vi.mock('../../ui/toaster', () => ({ toaster: { create: vi.fn() } }));
vi.mock('./claudeDesktop/claudeDesktopExtension', () => ({ downloadClaudeDesktopExtension: vi.fn() }));

const familiar = { id: 'agent-1', name: 'Familiar', isAgent: true };
const me = { id: 'me', name: 'Alice', isAgent: false };
const mcpUrl = 'http://localhost:8213/mcp';

// The GM server's answers, as the tunnel's getAsync gives them.
function serve({ tokens = [], connection = { urls: [mcpUrl], public: false }, access } = {}) {
  ActiveWebHelper.getAsync.mockImplementation(async (path) => {
    if (path === 'agent/access') return access;
    if (path === 'agent/players') return [familiar, me]; // not necessarily the user's own first
    if (path === 'agent/connection') return connection;
    if (path === 'agent/tokens') return tokens;
    return undefined;
  });
}

const created = { token: 'nmat_secret-token', info: { id: 't1', name: 'Claude on my laptop', actAsPlayerId: 'agent-1' } };

describe('ConnectAiSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useGameHostInfo.mockReturnValue(null);
  });

  it('offers the user first, then the AI players they drive', async () => {
    serve();
    renderWithProviders(<ConnectAiSettings />);

    const select = await screen.findByLabelText('Act as');
    await waitFor(() => expect([...select.options].map((o) => o.text)).toEqual(['As Alice (you)', 'As Familiar (AI player)']));
    expect(select.value).toBe('me');
  });

  it('makes a connection and shows its token once, in each app\'s setup', async () => {
    const user = userEvent.setup();
    serve();
    ActiveWebHelper.postAsync.mockResolvedValue({ status: 200, body: created });
    renderWithProviders(<ConnectAiSettings />);

    await waitFor(() => expect(screen.getByLabelText('Act as').options.length).toBe(2));
    await user.selectOptions(screen.getByLabelText('Act as'), 'agent-1');
    await user.type(screen.getByLabelText('Connection name'), 'Claude on my laptop');
    await user.click(screen.getByRole('button', { name: 'Make connection' }));

    expect(ActiveWebHelper.postAsync).toHaveBeenCalledWith('agent/tokens', {
      gameId: 'game-1', actAsPlayerId: 'agent-1', name: 'Claude on my laptop', expiresInDays: 30,
    });
    expect(await screen.findByText(/the token can't be shown again/)).toBeInTheDocument();
    expect(screen.getByText('nmat_secret-token')).toBeInTheDocument();
    expect(screen.getByText(
      `claude mcp add --transport http nordvik ${mcpUrl} --header "Authorization: Bearer nmat_secret-token"`,
    )).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByText('nmat_secret-token')).not.toBeInTheDocument();
  });

  it('offers Claude Desktop as a download that asks for the token, the setup by hand below', async () => {
    const user = userEvent.setup();
    serve();
    ActiveWebHelper.postAsync.mockResolvedValue({ status: 200, body: created });
    renderWithProviders(<ConnectAiSettings />);

    await waitFor(() => expect(screen.getByLabelText('Act as').options.length).toBe(2));
    await user.click(screen.getByRole('button', { name: 'Make connection' }));
    await user.click(await screen.findByRole('tab', { name: 'Claude Desktop' }));
    await user.click(await screen.findByRole('button', { name: /Download for Claude Desktop/ }));

    expect(downloadClaudeDesktopExtension).toHaveBeenCalledWith(mcpUrl, created.info);
    expect(screen.getByText(/paste the token above/)).toBeInTheDocument();
    expect(screen.getByText('Or set it up by hand')).toBeInTheDocument();
  });

  it("reports a refused connection with the server's reason", async () => {
    const user = userEvent.setup();
    serve();
    ActiveWebHelper.postAsync.mockResolvedValue({ status: 400, body: { error: 'You already have 10 AI connections in this game; revoke one first.' } });
    renderWithProviders(<ConnectAiSettings />);

    await waitFor(() => expect(screen.getByLabelText('Act as').options.length).toBe(2));
    await user.click(screen.getByRole('button', { name: 'Make connection' }));

    await waitFor(() => expect(toaster.create).toHaveBeenCalledWith({
      type: 'error', description: "Couldn't make the connection: You already have 10 AI connections in this game; revoke one first.",
    }));
  });

  it('lists the connections, and disconnects one', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    serve({ tokens: [{ id: 't1', name: 'Claude Desktop', actAsPlayerName: 'Alice', lastUsedAt: null }] });
    ActiveWebHelper.postAsync.mockResolvedValue({ status: 200 });
    renderWithProviders(<ConnectAiSettings />);

    expect(await screen.findByText('Claude Desktop')).toBeInTheDocument();
    serve({ tokens: [] });
    await user.click(screen.getByRole('button', { name: 'Disconnect' }));

    expect(ActiveWebHelper.postAsync).toHaveBeenCalledWith('agent/tokens/revoke', { id: 't1' });
    expect(await screen.findByText('None yet.')).toBeInTheDocument();
  });

  it('says when the address only works on the GM\'s computer, not when the GM set a public one', async () => {
    serve();
    const { unmount } = renderWithProviders(<ConnectAiSettings />);
    expect(await screen.findByText(/works on the GM's own computer/)).toBeInTheDocument();
    unmount();

    serve({ connection: { urls: ['https://dnd.example.com/mcp'], public: true } });
    renderWithProviders(<ConnectAiSettings />);
    expect(await screen.findByText('https://dnd.example.com/mcp')).toBeInTheDocument();
    expect(screen.queryByText(/works on the GM's own computer/)).not.toBeInTheDocument();
  });

  it('when the server owner turned MCP off, greys the form out and says why', async () => {
    serve({ access: { enabled: false, gmOnly: false, allowed: false, reason: "The server's owner turned off connecting AI apps." } });
    renderWithProviders(<ConnectAiSettings />);

    expect(await screen.findByText("The server's owner turned off connecting AI apps.")).toBeInTheDocument();
    expect(screen.getByText('Turned off on this server')).toBeInTheDocument();
    expect(screen.getByLabelText('Act as')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Make connection' })).toBeDisabled();
  });

  it('when only GMs may connect, shows a player nothing', async () => {
    serve({ access: { enabled: true, gmOnly: true, allowed: false, reason: 'Only GMs.' } });
    const { container } = renderWithProviders(<ConnectAiSettings />);

    await waitFor(() => expect(container.querySelector('.nm_connectAi')).toBeNull());
    expect(screen.queryByText(/Connect your own AI app/)).toBeNull();
  });

  it('when only GMs may connect, a GM connects as usual', async () => {
    serve({ access: { enabled: true, gmOnly: true, allowed: true, reason: null } });
    renderWithProviders(<ConnectAiSettings />);

    await waitFor(() => expect(screen.getByLabelText('Act as').options.length).toBe(2));
    expect(screen.getByRole('button', { name: 'Make connection' })).toBeEnabled();
  });

  it('on a game hosted in a browser, explains why and asks nothing', async () => {
    useGameHostInfo.mockReturnValue({ unavailable: [{ path: 'api/Agent/tokens', reason: '...' }] });
    serve();
    renderWithProviders(<ConnectAiSettings />);

    expect(screen.getByText(/needs a GM server/)).toBeInTheDocument();
    // the form stays in view, greyed out
    expect(screen.getByLabelText('Act as')).toBeDisabled();
    expect(screen.getByLabelText('Connection name')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Make connection' })).toBeDisabled();
    expect(ActiveWebHelper.getAsync).not.toHaveBeenCalled();
  });
});
