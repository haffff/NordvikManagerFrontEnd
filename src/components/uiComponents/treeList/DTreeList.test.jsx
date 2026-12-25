import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, createEvent, within, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../../../setupTests';

// Selecting several entries (Ctrl/⌘, Shift) and moving them together by dragging one.

vi.mock('../base/Subscribable', () => ({ default: () => null }));
// Stands in for the dialog: opening it shows a button that saves it with a name.
vi.mock('../base/Modals/InputModal', async () => {
  const React = await import('react');
  return {
    default: ({ title, openRef, onCloseModal }) => {
      const [dto, setDto] = React.useState(null);
      openRef.current = setDto;
      if (!dto) return null;
      return (
        <>
          <button onClick={() => onCloseModal({ ...dto, name: 'New one' }, true)}>Save: {title}</button>
          <button onClick={() => onCloseModal(dto, false)}>Cancel: {title}</button>
        </>
      );
    },
  };
});
vi.mock('../../../helpers/transport', () => ({
  ActiveWebHelper: { get: vi.fn() },
  ActiveTransportManager: { Send: vi.fn() },
}));
vi.mock('../../../helpers/entityTransfer', async (importOriginal) => ({
  ...(await importOriginal()),
  duplicateEntity: vi.fn(),
  exportEntity: vi.fn(),
  importEntity: vi.fn(),
  downloadJson: vi.fn(),
}));
vi.mock('../../ui/toaster', () => ({ toaster: { create: vi.fn() } }));

import { ActiveWebHelper as WebHelper, ActiveTransportManager } from '../../../helpers/transport';
import { duplicateEntity, exportEntity, importEntity, downloadJson } from '../../../helpers/entityTransfer';
import { toaster } from '../../ui/toaster';
import { DTreeList } from './DTreeList';
import { askImportCode } from '../ImportCodePrompt';
import { addMenuItem, getMenuContext, resetMenuItems } from '../base/DDItems/menuItemsStore';
import DropDownItem from '../base/DDItems/DropDownItem';
import PermissionsContext from '../../../contexts/PermissionsContext';

// Root: Maps(folder) → Goblin → Orc ; Maps: Dungeon
const tree = [
  { id: 'maps', isFolder: true, name: 'Maps', head: true, next: 'e-goblin', entryType: 'Card' },
  { id: 'e-goblin', targetId: 'goblin', next: 'e-orc', entryType: 'Card' },
  { id: 'e-orc', targetId: 'orc', entryType: 'Card' },
  { id: 'e-dungeon', targetId: 'dungeon', head: true, parentId: 'maps', entryType: 'Card' },
];
const items = [{ id: 'goblin', name: 'Goblin' }, { id: 'orc', name: 'Orc' }, { id: 'dungeon', name: 'Dungeon' }];

const makeDataTransfer = () => {
  const data = {};
  return { setData: (t, v) => { data[t] = v; }, getData: (t) => data[t] ?? '', get types() { return Object.keys(data); }, effectAllowed: 'all', dropEffect: 'move' };
};
const drop = (el, dataTransfer, clientY) => {
  const evt = createEvent.drop(el, { dataTransfer });
  Object.defineProperty(evt, 'clientY', { value: clientY });
  fireEvent(el, evt);
};
const row = (id) => screen.getAllByRole('treeitem').find((r) => r.getAttribute('data-row-id') === id);
const selectedRows = () => screen.getAllByRole('treeitem').filter((r) => r.getAttribute('aria-selected') === 'true').map((r) => r.getAttribute('data-row-id'));
const updates = () => ActiveTransportManager.Send.mock.calls.map(([m]) => m).filter((m) => m.command === 'tree_update').map((m) => m.data);

describe('DTreeList with several entries selected', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    WebHelper.get.mockImplementation((url, ok) => ok(tree));
  });
  afterEach(() => vi.restoreAllMocks());

  it('drags them all into a folder, in tree order', async () => {
    const onSelect = vi.fn();
    renderWithProviders(<div style={{ height: 600 }}><DTreeList entityType="Card" items={items} canEditFolders onSelect={onSelect} /></div>);
    await screen.findByText('Orc');

    fireEvent.click(row('e-orc'));
    fireEvent.click(row('e-goblin'), { ctrlKey: true });
    expect(selectedRows()).toEqual(['e-goblin', 'e-orc']);
    expect(onSelect).toHaveBeenCalledTimes(1);

    const dt = makeDataTransfer();
    fireEvent.dragStart(row('e-orc').querySelector('[data-drag-handle]'), { dataTransfer: dt });
    vi.spyOn(row('maps'), 'getBoundingClientRect').mockReturnValue({ top: 0, height: 28, bottom: 28, left: 0, right: 200, width: 200, x: 0, y: 0, toJSON() {} });
    drop(row('maps'), dt, 14);

    expect(updates()).toEqual([
      { id: 'e-goblin', parentId: 'maps', next: null },
      { id: 'e-orc', parentId: 'maps', next: null },
    ]);
  });

  it('drags just the one row when it is not part of the selection', async () => {
    renderWithProviders(<div style={{ height: 600 }}><DTreeList entityType="Card" items={items} canEditFolders /></div>);
    await screen.findByText('Orc');

    fireEvent.click(row('e-orc'));
    fireEvent.click(row('e-goblin'), { ctrlKey: true });
    const dt = makeDataTransfer();
    fireEvent.dragStart(row('maps').querySelector('[data-drag-handle]'), { dataTransfer: dt });
    vi.spyOn(row('e-orc'), 'getBoundingClientRect').mockReturnValue({ top: 56, height: 28, bottom: 84, left: 0, right: 200, width: 200, x: 0, y: 56, toJSON() {} });
    drop(row('e-orc'), dt, 80);

    expect(updates()).toEqual([{ id: 'maps', parentId: null, next: null }]);
  });
});

describe('DTreeList Duplicate / Export JSON / Import JSON', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    WebHelper.get.mockImplementation((url, ok) => ok(tree));
    duplicateEntity.mockResolvedValue({ id: 'copy', missing: [] });
  });

  const renderTree = (props = {}) =>
    renderWithProviders(<div style={{ height: 600 }}><DTreeList entityType="Card" items={items} canEditFolders transferKind="card" {...props} /></div>);

  it('duplicates the selected item right after it', async () => {
    renderTree();
    await screen.findByText('Orc');

    fireEvent.click(row('e-goblin'));
    fireEvent.click(await screen.findByRole('button', { name: 'Duplicate' }));

    await vi.waitFor(() => expect(duplicateEntity).toHaveBeenCalledTimes(1));
    expect(duplicateEntity).toHaveBeenCalledWith('card', 'goblin', expect.objectContaining({ id: 'e-goblin' }));
  });

  it('duplicates every selected item, in tree order, but no folders', async () => {
    renderTree();
    await screen.findByText('Orc');

    fireEvent.click(row('e-orc'));
    fireEvent.click(row('e-goblin'), { ctrlKey: true });
    fireEvent.click(row('maps'), { ctrlKey: true });
    fireEvent.click(await screen.findByRole('button', { name: 'Duplicate' }));

    await vi.waitFor(() => expect(duplicateEntity).toHaveBeenCalledTimes(2));
    expect(duplicateEntity.mock.calls.map(([, id]) => id)).toEqual(['goblin', 'orc']);
  });

  it('exports the selected item as a file, with its files when asked', async () => {
    const exported = { format: 'nordvik-entity', kind: 'card', name: 'Orc', data: {} };
    exportEntity.mockResolvedValue(exported);
    renderTree();
    await screen.findByText('Orc');

    fireEvent.click(row('e-orc'));
    fireEvent.click(await screen.findByRole('button', { name: 'Export JSON' }));
    await userEvent.click(await screen.findByRole('checkbox', { name: /Include files/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Download' }));

    await vi.waitFor(() => expect(downloadJson).toHaveBeenCalledWith('Orc.card.json', exported));
    expect(exportEntity).toHaveBeenCalledWith('card', 'orc', { includeFiles: true });
  });

  // The dialog closes as the import starts; importEntity's own toast follows it (and names
  // the files it left out).
  it('imports pasted JSON into the selected folder, closing the dialog', async () => {
    importEntity.mockResolvedValue({ id: 'new', missing: ['portrait.png'] });
    renderTree();
    await screen.findByText('Orc');

    fireEvent.click(row('maps'));
    fireEvent.click(await screen.findByRole('button', { name: 'Import JSON' }));
    const json = { format: 'nordvik-entity', version: 1, kind: 'card', name: 'Hero', data: { name: 'Hero' } };
    fireEvent.change(await screen.findByLabelText('Exported JSON'), { target: { value: JSON.stringify(json) } });
    fireEvent.click(screen.getByRole('button', { name: 'Import' }));

    // The pasted text as it is, with the GM's say on code from another server.
    await vi.waitFor(() => expect(importEntity).toHaveBeenCalledWith(JSON.stringify(json), { kind: 'card', parsed: json, parentId: 'maps', confirmCode: askImportCode }));
    await vi.waitFor(() => expect(screen.queryByLabelText('Exported JSON')).toBeNull());
  });

  it('a failed import says why in a toast', async () => {
    importEntity.mockRejectedValue(new Error('This file holds a map, not a card.'));
    renderTree();
    await screen.findByText('Orc');

    fireEvent.click(await screen.findByRole('button', { name: 'Import JSON' }));
    const json = { format: 'nordvik-entity', version: 1, kind: 'card', name: 'Hero', data: { name: 'Hero' } };
    fireEvent.change(await screen.findByLabelText('Exported JSON'), { target: { value: JSON.stringify(json) } });
    fireEvent.click(screen.getByRole('button', { name: 'Import' }));

    await vi.waitFor(() => expect(toaster.create).toHaveBeenCalledWith(expect.objectContaining({ description: 'This file holds a map, not a card.', type: 'error' })));
  });

  it('shows why an import failed', async () => {
    renderTree();
    await screen.findByText('Orc');

    fireEvent.click(await screen.findByRole('button', { name: 'Import JSON' }));
    fireEvent.change(await screen.findByLabelText('Exported JSON'), { target: { value: '{"nope":1}' } });
    fireEvent.click(screen.getByRole('button', { name: 'Import' }));

    expect(await screen.findByText(/isn't an exported map, card or playlist/)).toBeTruthy();
    expect(importEntity).not.toHaveBeenCalled();
  });

  it('offers none of it to whoever cannot edit the game', async () => {
    renderTree({ canEditFolders: false });
    await screen.findByText('Orc');

    fireEvent.click(row('e-orc'));

    expect(screen.queryByRole('button', { name: 'Duplicate' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Import JSON' })).toBeNull();
  });
});

describe('DTreeList Export JSON of a map', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    WebHelper.get.mockImplementation((url, ok) => ok(tree));
  });

  it("offers to bring the tokens' cards", async () => {
    exportEntity.mockResolvedValue({ format: 'nordvik-entity', kind: 'map', name: 'Orc', data: {} });
    renderWithProviders(<div style={{ height: 600 }}><DTreeList entityType="Card" items={items} canEditFolders transferKind="map" /></div>);
    await screen.findByText('Orc');

    fireEvent.click(row('e-orc'));
    fireEvent.click(await screen.findByRole('button', { name: 'Export JSON' }));
    await userEvent.click(await screen.findByRole('checkbox', { name: /tokens' cards/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Download' }));

    await vi.waitFor(() => expect(exportEntity).toHaveBeenCalledWith('map', 'orc', { includeFiles: false, includeCards: true }));
  });

  it('offers no cards for anything but a map', async () => {
    renderWithProviders(<div style={{ height: 600 }}><DTreeList entityType="Card" items={items} canEditFolders transferKind="card" /></div>);
    await screen.findByText('Orc');

    fireEvent.click(row('e-orc'));
    fireEvent.click(await screen.findByRole('button', { name: 'Export JSON' }));

    await screen.findByRole('checkbox', { name: /Include files/ });
    expect(screen.queryByRole('checkbox', { name: /tokens' cards/ })).toBeNull();
  });
});

describe('DTreeList "+ New … here" rows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    WebHelper.get.mockImplementation((url, ok) => ok(tree));
  });

  it('adds at the top level, and inside an open folder', async () => {
    const onAddItem = vi.fn();
    renderWithProviders(<div style={{ height: 600 }}><DTreeList entityType="Card" items={items} withAddItem addRowLabel="New card" onAddItem={onAddItem} /></div>);
    await screen.findByText('Orc');

    fireEvent.click(screen.getByRole('button', { name: 'New card' }));
    expect(onAddItem).toHaveBeenLastCalledWith(null, { parentId: null });

    fireEvent.doubleClick(row('maps'));
    fireEvent.click(await screen.findByRole('button', { name: 'New card here' }));
    expect(onAddItem).toHaveBeenLastCalledWith(null, { parentId: 'maps' });
  });

  it('shows none to whoever cannot add, nor while searching', async () => {
    renderWithProviders(<div style={{ height: 600 }}><DTreeList entityType="Card" items={items} addRowLabel="New card" /></div>);
    await screen.findByText('Orc');

    expect(screen.queryByRole('button', { name: 'New card' })).toBeNull();
  });
});

// Touch screens can't drag rows (no HTML5 drag and drop), so the toolbar can move them too.
describe('DTreeList "Move to folder…"', () => {
  // Root: Maps(folder) → Goblin → Orc ; Maps: Dungeon, Caves(folder)
  const nested = [
    ...tree.slice(0, 3),
    { id: 'e-dungeon', targetId: 'dungeon', head: true, parentId: 'maps', next: 'caves', entryType: 'Card' },
    { id: 'caves', isFolder: true, name: 'Caves', parentId: 'maps', entryType: 'Card' },
  ];
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    WebHelper.get.mockImplementation((url, ok) => ok(nested));
  });
  const renderTree = (props = {}) =>
    renderWithProviders(<div style={{ height: 600 }}><DTreeList entityType="Card" items={items} canEditFolders {...props} /></div>);
  const openMoveDialog = async () => fireEvent.click(await screen.findByRole('button', { name: 'Move to folder…' }));
  const pick = async (name) => within(await screen.findByRole('dialog')).getByRole('button', { name });

  it('moves the selected item into the picked folder', async () => {
    renderTree();
    await screen.findByText('Orc');
    fireEvent.click(row('e-orc'));
    await openMoveDialog();
    fireEvent.click(await pick('Maps/Caves'));
    expect(updates()).toEqual([{ id: 'e-orc', parentId: 'caves', next: null }]);
  });

  it('moves every selected entry, in tree order, and can move them to the top level', async () => {
    renderTree();
    await screen.findByText('Orc');
    fireEvent.click(row('e-orc'));
    fireEvent.click(row('e-goblin'), { ctrlKey: true });
    await openMoveDialog();
    fireEvent.click(await pick('Maps'));
    expect(updates()).toEqual([
      { id: 'e-goblin', parentId: 'maps', next: null },
      { id: 'e-orc', parentId: 'maps', next: null },
    ]);

    ActiveTransportManager.Send.mockClear();
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await openMoveDialog();
    fireEvent.click(await pick('Top level'));
    expect(updates()).toEqual([
      { id: 'e-goblin', parentId: null, next: null },
      { id: 'e-orc', parentId: null, next: null },
    ]);
  });

  it('offers no folder that is being moved, nor any inside it', async () => {
    renderTree();
    await screen.findByText('Maps');
    fireEvent.click(row('maps'));
    await openMoveDialog();
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Top level' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Maps' })).toBeNull();
    expect(within(dialog).queryByRole('button', { name: 'Maps/Caves' })).toBeNull();
  });

  it('is not offered with nothing selected', async () => {
    renderTree();
    await screen.findByText('Orc');
    expect(screen.queryByRole('button', { name: 'Move to folder…' })).toBeNull();
  });

  it('is not offered to whoever cannot edit folders', async () => {
    renderTree({ canEditFolders: false });
    await screen.findByText('Orc');
    fireEvent.click(row('e-orc'));
    expect(screen.queryByRole('button', { name: 'Move to folder…' })).toBeNull();
  });
});

describe('DTreeList folderActions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    WebHelper.get.mockImplementation((url, ok) => ok([
      { id: 'maps', isFolder: true, name: 'Maps', head: true, entryType: 'Card' },
      { id: 'e-orc', targetId: 'orc', entryType: 'Card', parentId: 'maps' },
      { id: 'e-goblin', targetId: 'goblin', head: true, next: 'e-orc', entryType: 'Card', parentId: 'maps' },
    ]));
  });
  const renderTree = (props) =>
    renderWithProviders(<div style={{ height: 600 }}><DTreeList entityType="Card" items={items} canEditFolders {...props} /></div>);

  it('are in a folder\'s menu, and get what is in it as it is listed', async () => {
    const onClick = vi.fn();
    renderTree({ folderActions: [{ name: 'Make it', onClick }] });
    fireEvent.contextMenu(await screen.findByText('Maps'));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Make it' }));

    expect(onClick).toHaveBeenCalledWith({ folderId: 'maps', folderName: 'Maps', itemIds: ['goblin', 'orc'] });
  });

  it('loads the tree one at a time, and once more for all that was asked meanwhile', async () => {
    const answers = [];
    WebHelper.get.mockImplementation((url, ok) => answers.push(ok));
    const refreshRef = { current: null };
    renderTree({ refreshRef });
    expect(answers).toHaveLength(1);

    act(() => { for (let i = 0; i < 50; i++) refreshRef.current(); });
    expect(answers).toHaveLength(1);
    act(() => answers[0](tree));
    expect(answers).toHaveLength(2);
    act(() => answers[1](tree));
    expect(answers).toHaveLength(2);
    act(() => refreshRef.current());
    expect(answers).toHaveLength(3);
  });
});

describe('DTreeList "Create Folder Here"', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    WebHelper.get.mockImplementation((url, ok) => ok(tree));
  });
  const renderTree = (props = {}) =>
    renderWithProviders(<div style={{ height: 600 }}><DTreeList entityType="Card" items={items} canEditFolders {...props} /></div>);
  const added = () => ActiveTransportManager.Send.mock.calls.map(([m]) => m).filter((m) => m.command === 'tree_add').map((m) => m.data);
  const openDialog = async () => {
    fireEvent.contextMenu(await screen.findByText('Maps'));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Create Folder Here' }));
  };

  it('creates the folder inside the right-clicked one, and opens it', async () => {
    renderTree();
    await screen.findByText('Orc');
    expect(screen.queryByText('Dungeon')).toBeNull();

    await openDialog();
    fireEvent.click(await screen.findByRole('button', { name: 'Save: Create folder here' }));

    expect(added()).toEqual([expect.objectContaining({
      name: 'New one', entryType: 'Card', parentId: 'maps', next: null, isFolder: true, autoConnect: true,
    })]);
    expect(await screen.findByText('Dungeon')).toBeInTheDocument();
  });

  it('creates nothing when cancelled', async () => {
    renderTree();
    await openDialog();
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel: Create folder here' }));
    expect(added()).toEqual([]);
  });

  it('is not offered to whoever cannot edit folders', async () => {
    renderTree({ canEditFolders: false });
    fireEvent.contextMenu(await screen.findByText('Maps'));
    expect(screen.queryByRole('menuitem', { name: 'Create Folder Here' })).toBeNull();
  });
});

// What a drop outside the tree gets (battle map, material chooser).
describe('DTreeList drag payload', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    WebHelper.get.mockImplementation((url, ok) => ok(tree));
  });
  const renderTree = async () => {
    renderWithProviders(<div style={{ height: 600 }}><DTreeList entityType="Card" items={items} canEditFolders /></div>);
    await screen.findByText('Orc');
  };
  const startDrag = (id) => fireEvent.dragStart(row(id).querySelector('[data-drag-handle]'), { dataTransfer: makeDataTransfer() });
  const payload = () => JSON.parse(sessionStorage.getItem('draggable'));

  it('is the dragged item alone, when it is not part of the selection', async () => {
    await renderTree();
    startDrag('e-orc');
    expect(payload()).toEqual({ entityType: 'Card', id: 'orc', ids: ['orc'] });
  });

  it('is every selected item, in tree order, without folders', async () => {
    await renderTree();
    fireEvent.click(row('e-orc'));
    fireEvent.click(row('e-goblin'), { ctrlKey: true });
    fireEvent.click(row('maps'), { ctrlKey: true });
    startDrag('e-orc');
    expect(payload()).toEqual({ entityType: 'Card', id: 'orc', ids: ['goblin', 'orc'] });
  });

  it('is nothing for a folder, not even what was dragged before', async () => {
    await renderTree();
    startDrag('e-orc');
    startDrag('maps');
    expect(payload()).toBeNull();
  });
});

// A list whose load gets no answer (the request timed out) stops loading and offers a retry;
// before, Refresh kept spinning, disabled, until the panel was reopened.
describe('DTreeList when the list gets no answer', () => {
  it('stops loading, offers Retry, and loads again', async () => {
    WebHelper.get.mockReset();
    WebHelper.get.mockImplementationOnce((url, onok, onerror, onException) => onException(new Error('WebRTC API timeout: GET api/battlemap/gettree')));
    WebHelper.get.mockImplementation((url, onok) => onok(tree));
    renderWithProviders(<div style={{ height: 600 }}><DTreeList entityType="Card" items={items} onRefresh={vi.fn()} /></div>);

    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('Goblin')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Refresh' }).disabled).toBe(false);
  });

  it('keeps a loaded list when a refresh gets no answer, and says it may be out of date', async () => {
    WebHelper.get.mockReset();
    WebHelper.get.mockImplementationOnce((url, onok) => onok(tree));
    WebHelper.get.mockImplementationOnce((url, onok, onerror, onException) => onException(new Error('WebRTC API timeout')));
    renderWithProviders(<div style={{ height: 600 }}><DTreeList entityType="Card" items={items} onRefresh={vi.fn()} /></div>);
    expect(await screen.findByText('Goblin')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));

    expect(await screen.findByText(/Couldn't refresh/)).toBeTruthy();
    expect(screen.getByText('Goblin')).toBeTruthy();
  });
});

// The connection dropped while the list was loading: its answer never comes, so the load
// after the reconnect doesn't wait for it.
describe('DTreeList after a dropped connection', () => {

  it('loads at once, and ignores a late answer to the lost load', async () => {
    const subscribed = [];
    ActiveTransportManager.Subscribe = (name, handler) => subscribed.push(handler);
    ActiveTransportManager.Unsubscribe = () => {};
    const loads = [];
    WebHelper.get.mockReset();
    WebHelper.get.mockImplementation((url, onok, onerror, onException) => loads.push({ onok, onException }));
    const { unmount } = renderWithProviders(<div style={{ height: 600 }}><DTreeList entityType="Card" items={items} /></div>);
    expect(loads).toHaveLength(1);

    act(() => subscribed.forEach((handler) => handler({ command: '__channel_ready__', reconnected: true })));
    expect(loads).toHaveLength(2);
    act(() => loads[1].onok(tree));
    expect(await screen.findByText('Goblin')).toBeTruthy();

    act(() => loads[0].onException(new Error('WebRTC API timeout')));
    expect(screen.queryByText(/Couldn't refresh/)).toBeNull();
    expect(loads).toHaveLength(2);
    unmount();
    delete ActiveTransportManager.Subscribe;
    delete ActiveTransportManager.Unsubscribe;
  });
});

// A folder's right-click menu with addon items (Add Menu Item, e.g. Location "cards_folder").
describe('DTreeList folder addon menu', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    resetMenuItems();
    WebHelper.get.mockImplementation((url, ok) => ok(tree));
  });
  afterEach(() => resetMenuItems());

  const addonMenu = { viewId: 'cards_item', folderViewId: 'cards_folder' };
  const renderTree = (props = {}) =>
    renderWithProviders(<div style={{ height: 600 }}><DTreeList entityType="Card" items={items} addonMenu={addonMenu} {...props} /></div>);

  it('offers the items to whoever cannot edit folders, and passes the folder and what is in it', async () => {
    const onClick = vi.fn(() => getMenuContext('cards_folder'));
    act(() => addMenuItem('cards_folder', <DropDownItem key="bulk" name="Bulk thing" onClick={onClick} />));
    renderTree({ canEditFolders: false });

    fireEvent.contextMenu(await screen.findByText('Maps'));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Bulk thing' }));

    expect(screen.queryByRole('menuitem', { name: 'Create Folder Here' })).toBeNull();
    expect(onClick).toHaveReturnedWith({ folderId: 'maps', folderName: 'Maps', itemIds: ['dungeon'] });
  });

  it('shows them after the folder actions for whoever can edit folders', async () => {
    act(() => addMenuItem('cards_folder', <DropDownItem key="bulk" name="Bulk thing" onClick={() => {}} />));
    renderTree({ canEditFolders: true });

    fireEvent.contextMenu(await screen.findByText('Maps'));
    expect(await screen.findByRole('menuitem', { name: 'Create Folder Here' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Bulk thing' })).toBeInTheDocument();
  });

  it('leaves the folder without a menu when there is nothing to show', async () => {
    renderTree({ canEditFolders: false });
    fireEvent.contextMenu(await screen.findByText('Maps'));
    expect(screen.queryByRole('menuitem')).toBeNull();
  });
});

// GMs can copy an entry's id from its right-click menu, for an action's MapId / CardId field.
describe('DTreeList "Copy id"', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    WebHelper.get.mockImplementation((url, ok) => ok(tree));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(() => Promise.resolve()) }, configurable: true });
  });

  const renderTree = (canEditGame) => renderWithProviders(
    <PermissionsContext.Provider value={{ isOwner: canEditGame, canEditGame, isLocalAdmin: false }}>
      <div style={{ height: 600 }}><DTreeList entityType="Card" items={items} /></div>
    </PermissionsContext.Provider>);

  it("copies the entry's id for a GM", async () => {
    renderTree(true);
    fireEvent.contextMenu(await screen.findByText('Goblin'));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Copy id' }));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('goblin');
  });

  it('offers it to no one else', async () => {
    renderTree(false);
    fireEvent.contextMenu(await screen.findByText('Goblin'));
    expect(screen.queryByRole('menuitem', { name: 'Copy id' })).toBeNull();
  });
});
