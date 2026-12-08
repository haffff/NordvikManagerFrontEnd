import { vi, describe, it, expect, beforeEach } from 'vitest';
import { act, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { renderWithProviders } from '../../../setupTests';

// The playlists panel shows its playlists in a folder tree (tree entries labelled "Playlist").

const { subscriptions } = vi.hoisted(() => ({ subscriptions: {} }));
vi.mock('../../uiComponents/base/Subscribable', () => ({
  default: ({ commandPrefix, onMessage }) => { subscriptions[commandPrefix] = onMessage; return null; },
}));
vi.mock('../../uiComponents/base/BasePanel', () => ({ BasePanel: ({ children }) => <div>{children}</div> }));
vi.mock('../../uiComponents/base/Modals/InputModal', () => ({ default: () => null }));
vi.mock('../settings/SettingsPanel', () => ({
  default: ({ dto, onSave }) => (
    <div data-testid="settings">Editing {dto?.name}<button onClick={() => onSave({ hideTrackNames: true })}>hide names</button></div>
  ),
}));
vi.mock('../../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canEditGame: true }) }));
vi.mock('@hlorenzi/react-dockable', () => ({ useContentContext: () => ({ setTitle: vi.fn() }) }));

const playlists = [
  { id: 'p1', name: 'Battle drums', resources: [], volume: 0.8 },
  { id: 'p2', name: 'Tavern', resources: [] },
];
const tree = [
  { id: 'f-combat', isFolder: true, name: 'Combat', head: true, next: 'e-p2', entryType: 'Playlist' },
  { id: 'e-p2', targetId: 'p2', entryType: 'Playlist' },
  { id: 'e-p1', targetId: 'p1', head: true, parentId: 'f-combat', entryType: 'Playlist' },
];

vi.mock('../../../ClientMediator', () => ({
  default: {
    sendCommand: vi.fn((panel, cmd) => (cmd === 'GetGameId' ? 'game-1' : undefined)),
    sendCommandAsync: vi.fn(),
    on: vi.fn(),
  },
}));
vi.mock('../../../helpers/transport', () => ({
  ActiveWebHelper: { get: vi.fn(), getAsync: vi.fn() },
  ActiveTransportManager: { Send: vi.fn() },
}));

import ClientMediator from '../../../ClientMediator';
import { ActiveWebHelper as WebHelper } from '../../../helpers/transport';
import { PlaylistsPanel } from './PlaylistsPanel';
import { describePlayback } from './NowPlaying';

const treeRequests = () => WebHelper.get.mock.calls.filter(([url]) => url.startsWith('battlemap/getTree'));

describe('PlaylistsPanel folder tree', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    ClientMediator.sendCommandAsync.mockImplementation(async (panel, cmd) => {
      if (cmd === 'GetPlaylists') return playlists;
      if (cmd === 'GetCurrentPlayback') return [];
      if (cmd === 'AddPlaylist') return { status: 200, body: { id: 'p3' } };
      if (cmd === 'Play') return { status: 200, body: {} };
      if (cmd === 'UpdatePlaylist') return { status: 200, body: 0 };
      return undefined;
    });
    WebHelper.get.mockImplementation((url, ok) => { if (url.startsWith('battlemap/getTree')) ok(tree); });
  });

  it('loads the Playlist folder tree', async () => {
    renderWithProviders(<PlaylistsPanel />);
    await waitFor(() => expect(treeRequests().length).toBeGreaterThan(0));
    expect(treeRequests()[0][0]).toBe('battlemap/getTree?entityType=Playlist');
  });

  it('shows playlists inside their folders', async () => {
    renderWithProviders(<PlaylistsPanel />);
    expect(await screen.findByText('Combat')).toBeInTheDocument();
    expect(screen.getByText('Tavern')).toBeInTheDocument();
    expect(screen.queryByText('Battle drums')).not.toBeInTheDocument();
    fireEvent.doubleClick(screen.getByText('Combat'));
    expect(await screen.findByText('Battle drums')).toBeInTheDocument();
  });

  it('selecting a playlist opens it in the detail pane', async () => {
    renderWithProviders(<PlaylistsPanel />);
    fireEvent.click(await screen.findByText('Tavern'));
    expect(await screen.findByTestId('settings')).toHaveTextContent('Editing Tavern');
  });

  it('saves hiding track names from players', async () => {
    renderWithProviders(<PlaylistsPanel />);
    fireEvent.click(await screen.findByText('Tavern'));
    fireEvent.click(await screen.findByText('hide names'));
    await waitFor(() => expect(ClientMediator.sendCommandAsync).toHaveBeenCalledWith('Playlist', 'UpdatePlaylist', expect.objectContaining({ Id: 'p2', HideTrackNames: true })));
  });

  it("a row's play button still plays the playlist", async () => {
    renderWithProviders(<PlaylistsPanel />);
    await screen.findByText('Tavern');
    const row = screen.getAllByRole('treeitem').find((r) => r.textContent.includes('Tavern'));
    fireEvent.click(row.querySelector('[aria-label="Play / Resume"]'));
    await waitFor(() => expect(ClientMediator.sendCommandAsync).toHaveBeenCalledWith('Playlist', 'Play', { playlistId: 'p2' }));
  });

  it('refreshes the tree after adding a playlist', async () => {
    renderWithProviders(<PlaylistsPanel />);
    await screen.findByText('Tavern');
    const before = treeRequests().length;
    fireEvent.click(screen.getByRole('button', { name: 'New playlist' }));
    await waitFor(() => expect(treeRequests().length).toBeGreaterThan(before));
  });

  it("each playlist has a volume slider that saves its volume", async () => {
    ClientMediator.sendCommandAsync.mockImplementation(async (panel, cmd) => {
      if (cmd === 'GetPlaylists') return playlists;
      if (cmd === 'GetCurrentPlayback') return [];
      if (cmd === 'SetVolume') return { status: 200, body: 0 };
      return undefined;
    });
    renderWithProviders(<PlaylistsPanel />);
    fireEvent.doubleClick(await screen.findByText('Combat')); // Battle drums is in this folder
    const slider = await screen.findByRole('slider', { name: 'Volume of Battle drums' });
    expect(slider).toHaveValue('80');

    fireEvent.change(slider, { target: { value: '50' } });
    fireEvent.pointerUp(slider);

    await waitFor(() => expect(ClientMediator.sendCommandAsync).toHaveBeenCalledWith('Playlist', 'SetVolume', { playlist: playlists[0], volume: 0.5 }));
  });
});

describe('Now playing', () => {
  const music = { id: 'p1', name: 'Battle drums', repeat: true, resources: [{ id: 'a', name: 'Alpha' }, { id: 'b', name: 'Beta' }, { id: 'c', name: 'Gamma' }] };
  const state = { playlistId: 'p1', mode: 0, shuffle: false, repeat: true, trackOrder: ['a', 'b', 'c'], currentTrackIndex: 0, isPaused: false };
  let current;
  const now = () => screen.findByRole('region', { name: 'Now playing' });
  const event = (command, data) => act(() => subscriptions.playlist({ command, data: { playlistId: 'p1', ...data } }));

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    current = [state];
    ClientMediator.sendCommandAsync.mockImplementation(async (panel, cmd) => {
      if (cmd === 'GetPlaylists') return [music];
      if (cmd === 'GetCurrentPlayback') return current;
      return { status: 200, body: {} };
    });
    WebHelper.get.mockImplementation((url, ok) => { if (url.startsWith('battlemap/getTree')) ok(tree); });
  });

  it('shows the current and next track, also of a playlist in a closed folder', async () => {
    renderWithProviders(<PlaylistsPanel />);
    const region = await now();
    expect(within(region).getByText('Alpha')).toBeInTheDocument();
    expect(within(region).getByText('Next: Beta')).toBeInTheDocument();
  });

  it('follows track changes, pausing and stopping', async () => {
    renderWithProviders(<PlaylistsPanel />);
    const region = await now();
    event('playlist_track_change', { trackId: 'c', trackIndex: 2, trackOrder: ['a', 'b', 'c'] });
    expect(within(region).getByText('Gamma')).toBeInTheDocument();
    expect(within(region).getByText('Next: Alpha')).toBeInTheDocument();
    event('playlist_pause');
    expect(within(region).getByText('Battle drums (paused)')).toBeInTheDocument();
    expect(within(region).getByText('Gamma')).toBeInTheDocument();
    event('playlist_stop');
    expect(screen.queryByRole('region', { name: 'Now playing' })).not.toBeInTheDocument();
  });

  it('skips forward and back from the track shown', async () => {
    current = [{ ...state, currentTrackIndex: 1 }];
    renderWithProviders(<PlaylistsPanel />);
    const region = await now();
    fireEvent.click(region.querySelector('[aria-label="Next track"]'));
    await waitFor(() => expect(ClientMediator.sendCommandAsync).toHaveBeenCalledWith('Playlist', 'Next', { playlistId: 'p1', fromTrackIndex: 1 }));
    fireEvent.click(region.querySelector('[aria-label="Previous track"]'));
    await waitFor(() => expect(ClientMediator.sendCommandAsync).toHaveBeenCalledWith('Playlist', 'Previous', { playlistId: 'p1', fromTrackIndex: 1 }));
  });

  it('a concurrent playlist has nothing to skip', async () => {
    current = [{ ...state, mode: 1 }];
    renderWithProviders(<PlaylistsPanel />);
    const region = await now();
    expect(within(region).getByText('Alpha, Beta, Gamma')).toBeInTheDocument();
    expect(region.querySelector('[aria-label="Next track"]')).toBeNull();
  });

  it('says what follows the last track', () => {
    const last = { mode: 0, trackOrder: ['a', 'b', 'c'], index: 2 };
    expect(describePlayback(music, { ...last, repeat: false, shuffle: false }).next).toBe('end of playlist');
    expect(describePlayback(music, { ...last, repeat: true, shuffle: true }).next).toMatch(/random/);
    expect(describePlayback(music, { ...last, repeat: true, shuffle: false }).next).toBe('Alpha');
  });
});
