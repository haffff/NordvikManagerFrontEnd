import { screen } from '@testing-library/react';
import { vi } from 'vitest';
import { renderWithProviders } from '../../setupTests';
import { PlayerLoginPanel } from './PlayerLoginPanel';

vi.mock('../../helpers/CentralWebHelper', () => ({
  default: {
    BaseUrl: 'https://central.example/api',
    getAsync: vi.fn(),
    post: vi.fn(),
  },
}));

vi.mock('../ui/toaster', () => ({
  toaster: { create: vi.fn() },
}));

import CentralWebHelper from '../../helpers/CentralWebHelper';

describe('PlayerLoginPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("links to Central's account page when it can mail a reset link", async () => {
    CentralWebHelper.getAsync.mockResolvedValue({ passwordRecovery: true });
    renderWithProviders(<PlayerLoginPanel OnSuccess={vi.fn()} />);

    const link = await screen.findByRole('link', { name: /forgot your password/i });
    expect(link).toHaveAttribute('href', 'https://central.example/profile');
    expect(CentralWebHelper.getAsync).toHaveBeenCalledWith('meta');
  });

  it('offers no link when password recovery is not set up', async () => {
    CentralWebHelper.getAsync.mockResolvedValue({ passwordRecovery: false });
    renderWithProviders(<PlayerLoginPanel OnSuccess={vi.fn()} />);

    await screen.findByRole('button', { name: /login/i });
    expect(screen.queryByRole('link', { name: /forgot your password/i })).not.toBeInTheDocument();
  });

  it('offers no link when Central cannot be reached', async () => {
    CentralWebHelper.getAsync.mockResolvedValue(undefined);
    renderWithProviders(<PlayerLoginPanel OnSuccess={vi.fn()} />);

    await screen.findByRole('button', { name: /login/i });
    expect(screen.queryByRole('link', { name: /forgot your password/i })).not.toBeInTheDocument();
  });
});
