import * as React from 'react';
import { fireEvent, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { renderWithProviders } from '../../setupTests';
import { WebRTCBlockedNotice } from './WebRTCBlockedNotice';

describe('WebRTCBlockedNotice', () => {
  it('names the likely cause, tries again, and can be closed', () => {
    const onRetry = vi.fn();
    renderWithProviders(<WebRTCBlockedNotice onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toHaveTextContent(/VPN extension/);

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
