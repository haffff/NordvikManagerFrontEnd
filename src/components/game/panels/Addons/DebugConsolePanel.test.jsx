import { vi, describe, it, expect, beforeEach } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { renderWithProviders } from '../../../../setupTests';

// The debug console's Traffic button swaps the message columns for the Traffic view, without debug mode.

vi.mock('../../../uiComponents/base/BasePanel', () => ({ BasePanel: ({ children }) => <div>{children}</div> }));
vi.mock('../../../uiComponents/base/Subscribable', () => ({ default: () => null }));
vi.mock('@hlorenzi/react-dockable', () => ({ useContentContext: () => ({ setTitle: vi.fn() }) }));
vi.mock('./TrafficView', () => ({ TrafficView: () => <div data-testid="traffic-view" /> }));
vi.mock('../../../../helpers/transport', () => ({
  ActiveWebHelper: { getAsync: vi.fn(async () => []), postAsync: vi.fn() },
  ActiveTransportManager: { Send: vi.fn(), Subscribe: vi.fn(), Unsubscribe: vi.fn() },
}));

import { DebugConsolePanel } from './DebugConsolePanel';

describe('DebugConsolePanel Traffic button', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Element.prototype.scrollIntoView = vi.fn(); // jsdom has none
  });

  it('shows the Traffic view and goes back to the messages', () => {
    renderWithProviders(<DebugConsolePanel state={{}} />);
    expect(screen.queryByTestId('traffic-view')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Traffic/ }));
    expect(screen.getByTestId('traffic-view')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Messages/ }));
    expect(screen.queryByTestId('traffic-view')).toBeNull();
  });
});
