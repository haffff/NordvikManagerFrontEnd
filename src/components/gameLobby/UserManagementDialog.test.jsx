import * as React from 'react';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { renderWithProviders } from '../../setupTests';
import { UserManagementDialog } from './UserManagementDialog';
import WebHelper from '../../helpers/WebHelper';
import { toaster } from '../ui/toaster';

vi.mock('../../helpers/WebHelper', () => ({
  default: {
    getAsync: vi.fn(),
    postAsync: vi.fn(),
    getResourceString: vi.fn((path) => path),
  },
}));

vi.mock('../../helpers/CentralWebHelper', () => ({
  default: {
    BaseUrl: 'https://central.example/api',
    getAsync: vi.fn(async (path) => ({ userName: path.includes('central-bob') ? 'bob' : 'alice' })),
  },
}));

vi.mock('../ui/toaster', () => ({
  toaster: { create: vi.fn() },
}));

const alice = { id: 'p1', name: 'Alice the Bold', color: '#f00', centralServerUserId: 'central-alice' };
const bobBan = { centralServerUserId: 'central-bob', bannedAt: '2026-11-01T10:00:00Z' };

// The backend's answers, as getAsync gives them: players by page, and the banned users.
// (A ban deletes the user's players, so a banned user is never in the player list.)
function serve({ pages = { 1: [alice] }, total, banned = [bobBan] } = {}) {
  const count = 10;
  const all = total ?? Object.values(pages).flat().length;
  WebHelper.getAsync.mockImplementation(async (path) => {
    if (path === 'user/getbannedusers') return banned;
    const page = Number(/page=(\d+)/.exec(path)?.[1] ?? 1);
    return { page, count, total: all, data: pages[page] ?? [] };
  });
}

function openDialog() {
  const openRef = { current: null };
  renderWithProviders(<UserManagementDialog openRef={openRef} />);
  act(() => openRef.current());
}

const lastToast = () => toaster.create.mock.calls.at(-1)[0];
const playerLoads = () => WebHelper.getAsync.mock.calls.map(([p]) => p).filter((p) => p.startsWith('user/getplayers'));

describe('UserManagementDialog moderation actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  it('lists banned users from getbannedusers and unbans through unbanuser', async () => {
    const user = userEvent.setup();
    serve();
    WebHelper.postAsync.mockResolvedValue({ ok: true, status: 200 });
    openDialog();

    expect(await screen.findByText(/Banned users \(1\)/)).toBeInTheDocument();
    expect(await screen.findByText('bob')).toBeInTheDocument();
    serve({ banned: [] });
    await user.click(screen.getByTitle('Unban user'));

    await waitFor(() => expect(toaster.create).toHaveBeenCalled());
    expect(WebHelper.postAsync).toHaveBeenCalledWith('user/unbanuser', { centralUserId: 'central-bob' });
    expect(lastToast()).toMatchObject({ type: 'success', description: '"bob" unbanned.' });
    await waitFor(() => expect(screen.queryByText(/Banned users/)).not.toBeInTheDocument());
  });

  it('offers a ban, not an unban, on a player with characters', async () => {
    serve({ banned: [] });
    openDialog();

    expect(await screen.findByTitle('Ban user from this server')).toBeInTheDocument();
    expect(screen.queryByTitle('Unban user')).not.toBeInTheDocument();
  });

  it("reports a refused unban with the server's message", async () => {
    const user = userEvent.setup();
    serve();
    WebHelper.postAsync.mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: 'This user is not banned' }) });
    openDialog();

    await user.click(await screen.findByTitle('Unban user'));

    await waitFor(() => expect(toaster.create).toHaveBeenCalled());
    expect(lastToast()).toMatchObject({ type: 'error', description: 'Failed to unban user: This user is not banned.' });
  });

  it.each([
    [404, /does not know this action or user\.$/],
    [401, /you are not allowed to do this\.$/],
    [403, /you are not allowed to do this\.$/],
  ])('explains a bare %i', async (status, message) => {
    const user = userEvent.setup();
    serve();
    WebHelper.postAsync.mockResolvedValue({ ok: false, status, json: async () => { throw new Error('no body'); } });
    openDialog();

    await user.click(await screen.findByTitle('Unban user'));

    await waitFor(() => expect(toaster.create).toHaveBeenCalled());
    expect(lastToast()).toMatchObject({ type: 'error' });
    expect(lastToast().description).toMatch(message);
  });

  it("doesn't add a period after the server's own punctuation", async () => {
    const user = userEvent.setup();
    serve();
    WebHelper.postAsync.mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: "Can't do that!" }) });
    openDialog();

    await user.click(await screen.findByTitle('Ban user from this server'));

    await waitFor(() => expect(toaster.create).toHaveBeenCalled());
    expect(lastToast().description).toBe("Failed to ban user: Can't do that!");
  });

  it('reloads the lists after a failed ban too (the ban may have been saved)', async () => {
    const user = userEvent.setup();
    serve({ banned: [] });
    WebHelper.postAsync.mockResolvedValue(undefined);
    openDialog();
    const banButton = await screen.findByTitle('Ban user from this server');
    const loadsBefore = playerLoads().length;

    // The ban was saved; only closing alice's connections failed.
    serve({ pages: { 1: [] }, banned: [{ centralServerUserId: 'central-alice', bannedAt: '2026-12-01T00:00:00Z' }] });
    await user.click(banButton);
    await waitFor(() => expect(toaster.create).toHaveBeenCalled());

    expect(WebHelper.postAsync).toHaveBeenCalledWith('user/banuser', { centralUserId: 'central-alice' });
    expect(lastToast()).toMatchObject({ type: 'error', description: 'Failed to ban user: the server could not be reached.' });
    await waitFor(() => expect(playerLoads().length).toBeGreaterThan(loadsBefore));
    expect(await screen.findByText(/Banned users \(1\)/)).toBeInTheDocument();
    expect(await screen.findByText('No players found.')).toBeInTheDocument();
  });

  it('goes back to the last page left when the current one empties', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 10 }, (_, i) => ({ ...alice, id: `a${i}` }));
    const carol = { id: 'c1', name: 'Carol', color: '#0f0', centralServerUserId: 'central-carol' };
    serve({ pages: { 1: many, 2: [carol] }, banned: [] });
    WebHelper.postAsync.mockResolvedValue({ ok: true, status: 200 });
    openDialog();

    await user.click(await screen.findByRole('button', { name: /next page/i }));
    await waitFor(() => expect(playerLoads()).toContain('user/getplayers?page=2'));
    serve({ pages: { 1: many }, banned: [] });
    await user.click(await screen.findByTitle('Ban user from this server'));

    await waitFor(() => expect(playerLoads().at(-1)).toBe('user/getplayers?page=1'));
    expect(screen.queryByText('No players found.')).not.toBeInTheDocument();
  });
});
