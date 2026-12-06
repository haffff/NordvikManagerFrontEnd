import { vi, describe, it, expect, beforeEach } from 'vitest';
import { waitFor, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../../../setupTests';

vi.mock('../../../helpers/WebHelper', () => ({ default: { putAsync: vi.fn() } }));
vi.mock('../../ui/toaster', () => ({ toaster: { create: vi.fn() } }));

import WebHelper from '../../../helpers/WebHelper';
import { McpSection } from './McpSection';

const ok = (body) => ({ ok: true, json: async () => body });

describe('McpSection', () => {
  beforeEach(() => vi.clearAllMocks());

  it('lets the server owner make it GMs only', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    WebHelper.putAsync.mockResolvedValue(ok({ mcp: { enabled: true, gmOnly: true } }));
    renderWithProviders(<McpSection mcp={{ enabled: true, gmOnly: false }} canEdit onSaved={onSaved} />);

    await user.click(screen.getByLabelText('Only GMs may connect AI apps'));

    await waitFor(() => expect(WebHelper.putAsync).toHaveBeenCalledWith('serversettings/mcp', { enabled: true, gmOnly: true }));
    expect(onSaved).toHaveBeenCalledWith({ mcp: { enabled: true, gmOnly: true } });
  });

  it('turned off, GMs only is greyed out', () => {
    renderWithProviders(<McpSection mcp={{ enabled: false, gmOnly: false }} canEdit onSaved={vi.fn()} />);

    expect(screen.getByLabelText('Allow connecting AI apps')).not.toBeChecked();
    expect(screen.getByLabelText('Only GMs may connect AI apps')).toBeDisabled();
    expect(screen.getByText('Off')).toBeInTheDocument();
  });

  it('read-only when the server owner locked the settings', () => {
    renderWithProviders(<McpSection mcp={{ enabled: true, gmOnly: false }} canEdit={false} onSaved={vi.fn()} />);

    expect(screen.getByLabelText('Allow connecting AI apps')).toBeDisabled();
  });
});
