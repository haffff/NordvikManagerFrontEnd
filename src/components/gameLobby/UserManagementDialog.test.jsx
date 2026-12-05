import * as React from 'react';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { renderWithProviders } from '../../setupTests';
import { UserManagementDialog } from './UserManagementDialog';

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
    getAsync: vi.fn().mockResolvedValue({ userName: 'alice' }),
  },
}));

vi.mock('../ui/toaster', () => ({
  toaster: { create: vi.fn() },
}));

import WebHelper from '../../helpers/WebHelper';
import { toaster } from '../ui/toaster';

const players = (banned) => ({
  page: 1,
  count: 10,
  total: 1,
  data: [{ id: 'p1', name: 'Alice the Bold', color: '#f00', centralServerUserId: 'central-alice', banned }],
});

async function openDialog(banned) {
  WebHelper.getAsync.mockResolvedValue(players(banned));
  const openRef = { current: null };
  renderWithProviders(<UserManagementDialog openRef={openRef} />);
  act(() => openRef.current());
  return screen.findByTitle(banned ? 'Unban user' : /^Ban /);
}

const lastToast = () => toaster.create.mock.calls.at(-1)[0];

describe('UserManagementDialog moderation actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  it("unbans through the backend's unbanuser route and says so", async () => {
    const user = userEvent.setup();
    WebHelper.postAsync.mockResolvedValue({ ok: true, status: 200 });

    await user.click(await openDialog(true));

    await waitFor(() => expect(WebHelper.postAsync).toHaveBeenCalled());
    expect(WebHelper.postAsync).toHaveBeenCalledWith('user/unbanuser', { centralUserId: 'central-alice' });
    expect(lastToast()).toMatchObject({ type: 'success' });
    expect(lastToast().description).toMatch(/unbanned/);
  });

  it('reports a refused unban with the server\'s message instead of claiming success', async () => {
    const user = userEvent.setup();
    WebHelper.postAsync.mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ error: 'This user is not banned.' }),
    });

    await user.click(await openDialog(true));

    await waitFor(() => expect(toaster.create).toHaveBeenCalled());
    expect(lastToast()).toMatchObject({ type: 'error', description: 'Failed to unban user: This user is not banned.' });
  });

  it('reports a route the backend does not have (404 without a body)', async () => {
    const user = userEvent.setup();
    WebHelper.postAsync.mockResolvedValue({ ok: false, status: 404, json: async () => { throw new Error('no body'); } });

    await user.click(await openDialog(true));

    await waitFor(() => expect(toaster.create).toHaveBeenCalled());
    expect(lastToast()).toMatchObject({ type: 'error' });
    expect(lastToast().description).toMatch(/does not know this action or user/);
  });

  it('reports an unreachable server when banning', async () => {
    const user = userEvent.setup();
    WebHelper.postAsync.mockResolvedValue(undefined);

    await user.click(await openDialog(false));

    await waitFor(() => expect(toaster.create).toHaveBeenCalled());
    expect(WebHelper.postAsync).toHaveBeenCalledWith('user/banuser', { centralUserId: 'central-alice' });
    expect(lastToast()).toMatchObject({ type: 'error', description: 'Failed to ban user: the server could not be reached.' });
  });
});
