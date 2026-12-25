import React from 'react';
import { screen, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { renderWithProviders } from '../../../setupTests';

const { perms } = vi.hoisted(() => ({ perms: { canEditGame: false, isLocalAdmin: false } }));

vi.mock('../../uiComponents/base/BasePanel', () => ({ BasePanel: ({ children }) => <div>{children}</div> }));
const sync = vi.hoisted(() => ({ onAdd: null }));
vi.mock('../../uiComponents/base/CollectionSyncer', () => ({ default: ({ onAdd }) => { sync.onAdd = onAdd; return null; } }));
vi.mock('@hlorenzi/react-dockable', () => ({ useContentContext: () => ({ setTitle: vi.fn() }) }));
vi.mock('../../../contexts/PermissionsContext', () => ({
  usePermissions: () => ({ ...perms, hasEntityPermission: () => perms.canEditGame }),
}));
// The tree draws each folder's add row (Upload files / Link local file or folder…).
// Its items' buttons are drawn for two sample resources: a JSON file and a picture.
const SAMPLE_ITEMS = vi.hoisted(() => [
  { id: 'r-json', name: 'token_hero.json', mimeType: 'application/json', storage: 0 },
  { id: 'r-png', name: 'hero.png', mimeType: 'image/png', storage: 0 },
]);
// thumbnails: whether the game's backend makes them; bodies: render each item's row body too.
const view = vi.hoisted(() => ({ thumbnails: true, bodies: false }));
vi.mock('../../../host/hostInfo', () => ({ useHasThumbnails: () => view.thumbnails }));
vi.mock('../../uiComponents/base/List/DTreeListItem', () => ({ default: ({ children }) => <div>{children}</div> }));
vi.mock('../../uiComponents/ResourceImage', () => ({ default: ({ id, thumbnail }) => <img alt="" data-testid={`image-${id}${thumbnail ? '-thumbnail' : ''}`} /> }));
// Each tree hands out how to load its folders again, as the real one does.
const trees = vi.hoisted(() => {
  const refreshed = new Set();
  return { refreshed, mount: (ref) => { if (ref) ref.current = () => { refreshed.add(ref); }; return null; } };
});
vi.mock('../../uiComponents/treeList/DTreeList', () => ({
  default: ({ renderAddRow, onGenerateEditButtons, generateItem, refreshRef }) => (
    <>
      {trees.mount(refreshRef)}
      {renderAddRow ? renderAddRow(null) : null}
      {view.bodies && generateItem && SAMPLE_ITEMS.map((item) => <div key={item.id} data-testid={`body-${item.id}`}>{generateItem(item)}</div>)}
      {onGenerateEditButtons && SAMPLE_ITEMS.map((item) => <div key={item.id} data-testid={`item-${item.id}`}>{onGenerateEditButtons(item)}</div>)}
    </>
  ),
  AddRow: ({ label, onClick, children }) => <div><button onClick={onClick}>{label}</button>{children}</div>,
}));
vi.mock('../../uiComponents/base/Modals/InputModal', () => ({ default: () => null }));
vi.mock('../../../ClientMediator', () => ({
  default: {
    on: vi.fn(),
    off: vi.fn(),
    sendCommand: vi.fn((panel, command) => {
      if (command === 'GetCurrentPlayer') return { id: 'player-1' };
      if (command === 'GetGameId') return 'game-1';
      return undefined;
    }),
  },
}));
vi.mock('../../../helpers/ProgressToastManager', () => ({ default: {} }));
vi.mock('../../../helpers/transport', () => ({
  ActiveWebHelper: { getAsync: vi.fn(async () => []), postAsync: vi.fn(), get: vi.fn(), getResourceString: (id) => `/api/Materials/Resource?id=${id}` },
  ActiveTransportManager: { Send: vi.fn(), Subscribe: vi.fn(), Unsubscribe: vi.fn() },
}));

const tokenEditing = vi.hoisted(() => ({ editTokenResource: vi.fn() }));
vi.mock('../tokenEditing', async (importOriginal) => ({ ...(await importOriginal()), editTokenResource: tokenEditing.editTokenResource }));

vi.mock('../../ui/toaster', () => ({ toaster: { create: vi.fn() } }));

import { MaterialsPanel } from './MaterialsPanel';
import { ActiveWebHelper as WebHelper } from '../../../helpers/transport';
import { toaster } from '../../ui/toaster';
import { fireEvent, within } from '@testing-library/react';

const LINK = 'Link local file or folder…';

// Linking reaches into the disk of whoever runs the server, so only its local admin gets
// it; seeing every player's materials follows Edit on the game.
describe('MaterialsPanel', () => {
  beforeEach(() => {
    perms.canEditGame = false;
    perms.isLocalAdmin = false;
    view.thumbnails = true;
    view.bodies = false;
  });

  // A GM has two lists, My Materials and All Resources: what's added must show in both.
  it('loads the folders of both lists again when a material is added', () => {
    perms.canEditGame = true;
    renderWithProviders(<MaterialsPanel state={{}} />);
    trees.refreshed.clear();

    sync.onAdd();

    expect(trees.refreshed.size).toBe(2);
  });

  it('offers shared content to whoever runs the game', () => {
    const { unmount } = renderWithProviders(<MaterialsPanel state={{}} />);
    expect(screen.queryByText('Shared content…')).toBeNull();
    unmount();

    perms.canEditGame = true;
    renderWithProviders(<MaterialsPanel state={{}} />);
    expect(screen.getAllByText('Shared content…').length).toBeGreaterThan(0);
  });

  // A game hosted in a browser has no thumbnails: each preview would be the whole image.
  it('shows image thumbnails when the backend makes them', async () => {
    view.bodies = true;
    renderWithProviders(<MaterialsPanel state={{}} />);

    await waitFor(() => expect(screen.queryByTestId('image-r-png-thumbnail')).not.toBeNull());
    expect(screen.queryByTestId('material-preview-eye')).toBeNull();
  });

  it('shows an eye instead of loading the image when the backend makes no thumbnails', async () => {
    view.bodies = true;
    view.thumbnails = false;
    renderWithProviders(<MaterialsPanel state={{}} />);

    await waitFor(() => expect(screen.queryByTestId('material-preview-eye')).not.toBeNull());
    expect(screen.queryByTestId('image-r-png-thumbnail')).toBeNull();
    expect(screen.getByLabelText('Preview hero.png')).toBeTruthy();
  });

  it.each([
    { name: 'an editor who is not the local admin sees all resources but cannot link files', canEditGame: true, isLocalAdmin: false, allResources: true, link: false },
    { name: 'the local admin can link files', canEditGame: true, isLocalAdmin: true, allResources: true, link: true },
    { name: 'a player sees only their own materials and no link button', canEditGame: false, isLocalAdmin: false, allResources: false, link: false },
  ])('$name', async ({ canEditGame, isLocalAdmin, allResources, link }) => {
    perms.canEditGame = canEditGame;
    perms.isLocalAdmin = isLocalAdmin;

    renderWithProviders(<MaterialsPanel state={{}} />);

    await waitFor(() => {
      expect(screen.queryByText('All Resources') !== null).toBe(allResources);
      expect(screen.queryAllByText(LINK).length > 0).toBe(link);
    });
  });
});

describe('MaterialsPanel add row', () => {
  it('offers Upload files as a real button, and opens the file picker', async () => {
    perms.canEditGame = true;
    const { container } = renderWithProviders(<MaterialsPanel state={{}} />);

    const upload = (await screen.findAllByRole('button', { name: /Upload files/ }))[0];
    const input = container.querySelector('input[type="file"]');
    const click = vi.spyOn(input, 'click');
    upload.click();

    expect(click).toHaveBeenCalled();
  });
});

// A JSON resource can be a token file: an editor of the game opens it in the token
// editor, whose "Save to game" writes it back (components/game/tokenEditing.js).
describe('MaterialsPanel token files', () => {
  beforeEach(() => { perms.canEditGame = false; });

  it('JSON resources get "Edit in token editor" for an editor of the game', async () => {
    perms.canEditGame = true;
    renderWithProviders(<MaterialsPanel state={{}} />);

    const json = (await screen.findAllByTestId('item-r-json'))[0];
    fireEvent.click(within(json).getByRole('button', { name: 'Edit in token editor' }));
    expect(tokenEditing.editTokenResource).toHaveBeenCalledWith({ id: 'r-json', name: 'token_hero.json' });
    expect(within(screen.getAllByTestId('item-r-png')[0]).queryByRole('button', { name: 'Edit in token editor' })).toBeNull();
  });

  it('not for players', async () => {
    renderWithProviders(<MaterialsPanel state={{}} />);
    await waitFor(() => expect(screen.queryAllByText(/Upload files/).length).toBeGreaterThan(0));
    expect(screen.queryByRole('button', { name: 'Edit in token editor' })).toBeNull();
  });
});

describe('MaterialsPanel linking several files', () => {
  const file = (dir, name) => ({ name, fullPath: `${dir}/${name}`, isDirectory: false });
  const FOLDERS = {
    root: [{ name: 'Music', fullPath: 'C:/Music', isDirectory: true }, file('C:', 'a.mp3'), file('C:', 'b.mp3'), file('C:', 'c.mp3')],
    'C:/Music': [file('C:/Music', 'd.mp3')],
  };
  beforeEach(() => {
    vi.clearAllMocks();
    perms.canEditGame = true;
    perms.isLocalAdmin = true;
    view.bodies = false;
    WebHelper.getAsync.mockImplementation(async (url) => {
      if (!url.startsWith('Materials/BrowseLocalDirectory')) return [];
      const path = new URLSearchParams(url.split('?')[1] ?? '').get('path');
      return FOLDERS[path ?? 'root'];
    });
    WebHelper.postAsync.mockResolvedValue({ status: 200, body: { id: 'new' } });
  });

  const openDialog = async () => {
    renderWithProviders(<MaterialsPanel state={{}} />);
    fireEvent.click((await screen.findAllByText(LINK))[0]);
    await screen.findByText('a.mp3');
  };
  const tick = async (name) => fireEvent.click(await screen.findByRole('checkbox', { name }));
  const linkButton = (n) => screen.findByRole('button', { name: `Link selected (${n})` });
  const linkedPaths = () => WebHelper.postAsync.mock.calls.map(([, body]) => body.LocalPath);

  it('links only the ticked files, then closes', async () => {
    await openDialog();
    await tick('Select a.mp3');
    await tick('Select c.mp3');
    fireEvent.click(await linkButton(2));

    await waitFor(() => expect(screen.queryByText('Link local files or folders')).toBeNull());
    expect(linkedPaths()).toEqual(['C:/a.mp3', 'C:/c.mp3']);
    expect(WebHelper.postAsync.mock.calls[0][0]).toBe('Materials/LinkResource');
  });

  it('keeps files ticked while browsing another folder', async () => {
    await openDialog();
    await tick('Select b.mp3');
    fireEvent.click(screen.getByText('Music'));
    await tick('Select d.mp3');
    fireEvent.click(await linkButton(2));

    await waitFor(() => expect(linkedPaths()).toEqual(['C:/b.mp3', 'C:/Music/d.mp3']));
  });

  it('ticks and unticks every file of the folder', async () => {
    await openDialog();
    await tick('Select all files here');
    await linkButton(3);
    await tick('Select all files here');
    await waitFor(() => expect(screen.queryByRole('button', { name: /Link selected/ })).toBeNull());
  });

  it('stays open with the failed files ticked, and says which failed', async () => {
    WebHelper.postAsync.mockImplementation(async (_url, body) =>
      body.Name === 'a.mp3' ? { status: 500, body: { error: 'Gone' } } : { status: 200, body: {} });
    await openDialog();
    await tick('Select a.mp3');
    await tick('Select b.mp3');
    fireEvent.click(await linkButton(2));

    await linkButton(1);
    expect(linkedPaths()).toEqual(['C:/a.mp3', 'C:/b.mp3']);
    expect(toaster.create).toHaveBeenCalledWith(expect.objectContaining({ title: 'Failed to link 1 of 2 files', description: 'a.mp3: Gone' }));
  });

  it('stops after the current file when the dialog is closed', async () => {
    let finish;
    WebHelper.postAsync.mockImplementation(() => new Promise((resolve) => { finish = () => resolve({ status: 200, body: {} }); }));
    await openDialog();
    await tick('Select a.mp3');
    await tick('Select b.mp3');
    fireEvent.click(await linkButton(2));
    await waitFor(() => expect(WebHelper.postAsync).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1));
    await waitFor(() => expect(screen.queryByText('Link local files or folders')).toBeNull());
    finish();
    await new Promise((r) => setTimeout(r, 50));

    expect(linkedPaths()).toEqual(['C:/a.mp3']);
  });

  it('still links a single file with its own button', async () => {
    await openDialog();
    fireEvent.click(screen.getAllByRole('button', { name: 'Link' })[0]);
    await waitFor(() => expect(linkedPaths()).toEqual(['C:/a.mp3']));
  });
});
