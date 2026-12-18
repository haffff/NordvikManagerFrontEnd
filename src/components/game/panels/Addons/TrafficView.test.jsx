import { vi, describe, it, expect, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '../../../../setupTests';

// The debug console's Traffic tab: start and stop a recording, read it by kind and player, export it.

vi.mock('../../../../helpers/transport', () => ({
  ActiveWebHelper: { getAsync: vi.fn(), postAsync: vi.fn() },
}));

import { ActiveWebHelper as WebHelper } from '../../../../helpers/transport';
import { TrafficView, formatBytes, formatRate, formatSeconds } from './TrafficView';

const empty = { recording: false, seconds: 0, in: { messages: 0, bytes: 0 }, out: { messages: 0, bytes: 0 }, kinds: [], players: [] };
const recorded = {
  recording: true,
  seconds: 65,
  in: { messages: 3, bytes: 900, peakBytes1s: 600, peakBytes5s: 900 },
  out: { messages: 2, bytes: 3_000_000, peakBytes1s: 2_500_000, peakBytes5s: 3_000_000 },
  kinds: [
    { direction: 'out', kind: 'GET api/materials/resourcewebrtc', messages: 1, bytes: 2_900_000, chunks: 200, largest: 2_900_000 },
    { direction: 'in', kind: 'element_update', messages: 3, bytes: 900, chunks: 3, largest: 400 },
  ],
  players: [{ playerId: 'p1', name: 'Alice', in: { messages: 3, bytes: 900 }, out: { messages: 2, bytes: 3_000_000 } }],
};

describe('formatting', () => {
  it('formats sizes, rates in bits and durations', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 MB');
    expect(formatRate(125)).toBe('1.0 kbit/s');
    expect(formatRate(2_500_000)).toBe('20.00 Mbit/s');
    expect(formatSeconds(65)).toBe('1m 5s');
  });
});

describe('TrafficView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('starts a recording and shows it by kind and player', async () => {
    // The data channel helper answers a POST with { status, body }; the view reads the state again.
    WebHelper.getAsync.mockResolvedValueOnce(empty).mockResolvedValue(recorded);
    WebHelper.postAsync.mockResolvedValue({ status: 200, body: recorded });
    renderWithProviders(<TrafficView />);

    fireEvent.click(await screen.findByRole('button', { name: /Start recording/ }));

    await waitFor(() => expect(WebHelper.postAsync).toHaveBeenCalledWith('traffic/start', null));
    expect(await screen.findByText('GET api/materials/resourcewebrtc')).toBeInTheDocument();
    expect(within(screen.getByTestId('traffic-players')).getByText('Alice')).toBeInTheDocument();
    expect(within(screen.getByTestId('traffic-To players')).getByText('2.9 MB')).toBeInTheDocument();
    expect(screen.getByText(/Recording · 1m 5s/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Stop recording/ })).toBeInTheDocument();
  });

  it('stops a recording', async () => {
    WebHelper.getAsync.mockResolvedValueOnce(recorded).mockResolvedValue({ ...recorded, recording: false });
    WebHelper.postAsync.mockResolvedValue({ status: 200, body: { ...recorded, recording: false } });
    renderWithProviders(<TrafficView />);

    fireEvent.click(await screen.findByRole('button', { name: /Stop recording/ }));

    await waitFor(() => expect(WebHelper.postAsync).toHaveBeenCalledWith('traffic/stop', null));
    expect(await screen.findByRole('button', { name: /Go on recording/ })).toBeInTheDocument();
  });

  it('says so when the server has no traffic to give', async () => {
    WebHelper.getAsync.mockResolvedValue(undefined);
    renderWithProviders(<TrafficView />);
    expect(await screen.findByText(/Couldn't load the traffic/)).toBeInTheDocument();
  });
});
