import React from 'react';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { renderWithProviders } from '../../../setupTests';

vi.mock('../../uiComponents/base/BasePanel', () => ({ BasePanel: ({ children }) => <div>{children}</div> }));
vi.mock('@hlorenzi/react-dockable', () => ({ useContentContext: () => ({ setTitle: vi.fn() }) }));
const { push } = vi.hoisted(() => ({ push: { current: null } }));
vi.mock('../../uiComponents/base/Subscribable', () => ({ default: ({ onMessage }) => { push.current = onMessage; return null; } }));
vi.mock('../../../helpers/resync', () => ({ useResync: vi.fn() }));
vi.mock('../../ui/toaster', () => ({ toaster: { create: vi.fn() } }));
vi.mock('../../../helpers/centralPage', () => ({ centralPageUrl: (path) => `https://central.test${path}` }));
vi.mock('../../../helpers/sharedContent', async (importOriginal) => ({
  ...(await importOriginal()),
  listContent: vi.fn(), addContent: vi.fn(), packContents: vi.fn(), contentPreview: vi.fn(async () => 'data:image/webp;base64,AQID'), sharedContentAvailable: vi.fn(() => true),
}));

import { SharedContentPanel } from './SharedContentPanel';
import { toaster } from '../../ui/toaster';
import { SharedContentError, addContent, listContent, packContents, sharedContentAvailable } from '../../../helpers/sharedContent';

const item = (id, more = {}) => ({
  id, title: `Item ${id}`, type: 'map', tags: ['water'], licence: 'cc-by-4.0', author: 'Ann', sourceUrl: 'https://example.com/mill',
  size: 2097152, width: 800, height: 600, owner: { name: 'Uploader' }, ...more,
});
const page = (items, more = {}) => ({ data: items, page: 1, total: items.length, pageSize: 24, ...more });
const titles = () => screen.queryAllByTestId('content-item').map((x) => x.getAttribute('aria-label'));

describe('SharedContentPanel', () => {
  let user;
  beforeEach(() => {
    vi.clearAllMocks();
    sharedContentAvailable.mockReturnValue(true);
    listContent.mockResolvedValue(page([item('a'), item('b', { materialId: 'm-b' })]));
    user = userEvent.setup();
  });

  it('lists what is shared and marks what the game has', async () => {
    renderWithProviders(<SharedContentPanel />);

    await waitFor(() => expect(titles()).toEqual(['Item a', 'Item b']));
    const [a, b] = screen.getAllByTestId('content-item');
    expect(within(a).queryByText('In this game')).toBeNull();
    expect(within(b).getByText('In this game')).toBeInTheDocument();
  });

  it('shows an item with its credits, and adds it', async () => {
    addContent.mockResolvedValue({ id: 'm-a', name: 'Item a', alreadyAdded: false });
    renderWithProviders(<SharedContentPanel />);
    await user.click(await screen.findByRole('button', { name: 'Item a' }));

    expect(screen.getByText('Ann')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'CC BY 4.0' })).toHaveAttribute('href', 'https://creativecommons.org/licenses/by/4.0/');
    expect(screen.getByText('800 × 600 px, 2.0 MB')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Add to my game/ }));

    expect(addContent).toHaveBeenCalledWith('a');
    expect(await screen.findByText(/In this game's Materials/)).toBeInTheDocument();
    expect(toaster.create).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }));
  });

  it('says why an item was not added, and lets it be tried again', async () => {
    addContent.mockRejectedValue(new SharedContentError('Uploads are full.', { status: 413 }));
    renderWithProviders(<SharedContentPanel />);
    await user.click(await screen.findByRole('button', { name: 'Item a' }));
    await user.click(screen.getByRole('button', { name: /Add to my game/ }));

    await waitFor(() => expect(toaster.create).toHaveBeenCalledWith(expect.objectContaining({ type: 'error', description: 'Uploads are full.' })));
    expect(screen.getByRole('button', { name: /Add to my game/ })).toBeEnabled();
  });

  describe('a property pack', () => {
    const contents = { template: 'dnd5e_character', templateName: 'Character', entries: [{ name: 'Goblin', properties: [{ name: 'hp', value: '7' }] }] };
    const openPack = async () => {
      listContent.mockResolvedValue(page([item('p', { type: 'property_pack', template: 'dnd5e_character', entries: 1, width: null, height: null })]));
      renderWithProviders(<SharedContentPanel />);
      await user.click(await screen.findByRole('button', { name: 'Item p' }));
    };

    it('shows its cards, and adds them as often as asked', async () => {
      packContents.mockResolvedValue(contents);
      addContent.mockResolvedValue({ name: 'Item p', alreadyAdded: false, cards: 1, folder: 'Item p' });
      await openPack();
      expect(await screen.findByText('Goblin')).toBeInTheDocument();
      expect(screen.getByText('Character')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: /Add to my game/ }));

      await waitFor(() => expect(toaster.create).toHaveBeenCalledWith(expect.objectContaining({ title: '1 card added', type: 'success' })));
      expect(screen.getByRole('button', { name: /Add to my game/ })).toBeEnabled();
    });

    it('says which template is missing, and does not add it', async () => {
      packContents.mockResolvedValue({ ...contents, templateName: null });
      await openPack();

      expect(await screen.findByRole('alert')).toHaveTextContent('"dnd5e_character"');
      expect(screen.getByRole('button', { name: /Add to my game/ })).toBeDisabled();
    });
  });

  it('tells where a linked file is kept, and that it could not be reached', async () => {
    listContent.mockResolvedValue(page([item('a', { link: { url: 'https://files.example.com/a.png', state: 'unreachable' } })]));
    renderWithProviders(<SharedContentPanel />);
    await user.click(await screen.findByRole('button', { name: 'Item a' }));

    expect(screen.getByText('files.example.com')).toBeInTheDocument();
    expect(screen.getByText(/couldn't be reached lately/)).toBeInTheDocument();
  });

  it('never links to an address that is not a web page', async () => {
    listContent.mockResolvedValue(page([item('a', { sourceUrl: 'javascript:alert(1)' })]));
    renderWithProviders(<SharedContentPanel />);
    await user.click(await screen.findByRole('button', { name: 'Item a' }));

    expect(screen.queryByText('Source')).toBeNull();
  });

  it('searches as you type, by type, and by an item\'s tag', async () => {
    renderWithProviders(<SharedContentPanel />);
    await user.type(await screen.findByLabelText('Search shared content'), 'mill');
    await waitFor(() => expect(listContent).toHaveBeenLastCalledWith({ search: 'mill', type: '', tag: '', page: 1 }));
    expect(listContent.mock.calls.length).toBeLessThan(4); // not once a letter

    await user.selectOptions(screen.getByLabelText('Type'), 'token');
    await user.click(await screen.findByRole('button', { name: 'Item a' }));
    await user.click(screen.getByRole('button', { name: 'water' }));

    await waitFor(() => expect(listContent).toHaveBeenLastCalledWith({ search: 'mill', type: 'token', tag: 'water', page: 1 }));
    await user.click(screen.getByRole('button', { name: 'Stop filtering by water' }));
    await waitFor(() => expect(listContent).toHaveBeenLastCalledWith({ search: 'mill', type: 'token', tag: '', page: 1 }));
  });

  it('shows only the latest search, when an older one answers after it', async () => {
    let first;
    listContent.mockReturnValueOnce(new Promise((resolve) => { first = resolve; })).mockResolvedValue(page([item('new')]));
    renderWithProviders(<SharedContentPanel />);
    await user.selectOptions(screen.getByLabelText('Type'), 'map');
    await waitFor(() => expect(titles()).toEqual(['Item new']));

    await act(async () => first(page([item('old')])));

    expect(titles()).toEqual(['Item new']);
  });

  it('shows more, without an item twice', async () => {
    listContent.mockResolvedValueOnce(page([item('a'), item('b')], { total: 3, pageSize: 2 }))
      .mockResolvedValueOnce(page([item('b'), item('c')], { page: 2, total: 4, pageSize: 2 }));
    renderWithProviders(<SharedContentPanel />);

    await user.click(await screen.findByRole('button', { name: 'Show more' }));

    await waitFor(() => expect(titles()).toEqual(['Item a', 'Item b', 'Item c']));
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('follows materials added and deleted elsewhere', async () => {
    renderWithProviders(<SharedContentPanel />);
    await waitFor(() => expect(titles()).toHaveLength(2));

    act(() => push.current({ command: 'resource_add', result: 'Ok', data: { id: 'm-a', centralContentId: 'a' } }));
    expect(screen.getAllByText('In this game')).toHaveLength(2);
    act(() => { push.current({ command: 'resource_delete', result: 'Ok', data: 'm-a' }); push.current({ command: 'resource_delete', result: 'Ok', data: 'm-b' }); });
    expect(screen.queryByText('In this game')).toBeNull();
  });

  it.each([['not_trusted', true], ['unsupported', false]])('says why there is nothing (%s)', async (code, retry) => {
    listContent.mockRejectedValue(new SharedContentError('The reason.', { status: 403, code }));
    renderWithProviders(<SharedContentPanel />);

    expect(await screen.findByText('The reason.')).toBeInTheDocument();
    expect(screen.queryByText('Nothing has been shared yet.')).toBeNull();
    expect(Boolean(screen.queryByRole('button', { name: 'Try again' }))).toBe(retry);
  });

  it('asks nothing in the player client', () => {
    sharedContentAvailable.mockReturnValue(false);
    renderWithProviders(<SharedContentPanel />);

    expect(screen.getByText(/only in the GM's app/)).toBeInTheDocument();
    expect(listContent).not.toHaveBeenCalled();
  });
});
