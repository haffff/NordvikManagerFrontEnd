import React from 'react';
import { screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { renderWithProviders } from '../../setupTests';
import { MaterialChooser } from './MaterialChooser';

vi.mock('./base/Subscribable', () => ({ default: () => null }));

vi.mock('../../helpers/transport', () => ({
  ActiveWebHelper: { getAsync: vi.fn(), get: vi.fn() },
  ActiveTransportManager: { Subscribe: vi.fn(), Unsubscribe: vi.fn(), Send: vi.fn(), WebSocketReady: true },
}));

vi.mock('../../ClientMediator', () => ({
  default: { on: vi.fn(() => vi.fn()), off: vi.fn() },
}));

vi.mock('../ui/toaster', () => ({ toaster: { create: vi.fn() } }));
vi.mock('../../helpers/uploadMaterials', () => ({ default: vi.fn(async () => ({ uploaded: [] })) }));

import { ActiveWebHelper } from '../../helpers/transport';
import { toaster } from '../ui/toaster';
import uploadMaterials from '../../helpers/uploadMaterials';

const MATERIALS = [
  { id: 'a', name: 'base.css', mimeType: 'text/css' },
  { id: 'b', name: 'dark.css', mimeType: 'text/css' },
  { id: 'c', name: 'map.png', mimeType: 'image/png' },
];

const shownNames = () =>
  screen.getAllByText(/\.css$/).map((el) => el.textContent);

describe('MaterialChooser', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ActiveWebHelper.getAsync.mockResolvedValue(MATERIALS);
  });

  // Order matters for stylesheets (later ones win), so the selection is shown
  // in the order given, not in the order of the materials list.
  it('shows selected materials in the given order', async () => {
    renderWithProviders(<MaterialChooser multipleSelection materialsSelected={['b', 'a']} />);

    await waitFor(() => expect(shownNames()).toEqual(['dark.css', 'base.css']));
  });

  it('orderable: moving an item reports the new order', async () => {
    const onSelect = vi.fn();
    renderWithProviders(<MaterialChooser multipleSelection orderable materialsSelected={['b', 'a']} onSelect={onSelect} />);
    await waitFor(() => expect(shownNames()).toEqual(['dark.css', 'base.css']));

    await userEvent.click(screen.getAllByRole('button', { name: 'Move up' })[1]);

    expect(onSelect).toHaveBeenLastCalledWith(['a', 'b']);
  });

  it('has no move buttons unless orderable', async () => {
    renderWithProviders(<MaterialChooser multipleSelection materialsSelected={['b', 'a']} />);
    await waitFor(() => expect(shownNames()).toHaveLength(2));

    expect(screen.queryByRole('button', { name: 'Move up' })).toBeNull();
  });

  // Both the list of chosen items and the checkboxes in the picker marked the same
  // selection. The list now shows only while the picker is closed.
  it('chosen items show while the picker is closed, not while it is open', async () => {
    renderWithProviders(<MaterialChooser multipleSelection materialsSelected={['a']} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove base.css' })).toBeTruthy());

    await userEvent.click(screen.getByRole('button', { name: /change/i }));
    expect(screen.queryByRole('button', { name: 'Remove base.css' })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('button', { name: 'Remove base.css' })).toBeTruthy();
  });

  // Addon templates point at their resources by key (e.g. a card's "token" property is
  // "roll20compat_token_generic.json"), which the token code accepts; the chooser only
  // matched ids, so the card's token showed as not selected.
  it('shows a material selected by its key', async () => {
    ActiveWebHelper.getAsync.mockResolvedValue([
      ...MATERIALS,
      { id: 't', name: 'token_generic.json', key: 'roll20compat_token_generic.json', mimeType: 'application/json' },
    ]);

    renderWithProviders(<MaterialChooser materialsSelected="roll20compat_token_generic.json" />);

    expect(await screen.findByRole('button', { name: 'Remove token_generic.json' })).toBeTruthy();
  });
});

// Rows dragged from the Materials panel (e.g. into a playlist's tracks).
describe('MaterialChooser drop from a tree', () => {
  const TRACKS = [
    { id: 's1', name: 'one.mp3', mimeType: 'audio/mpeg' },
    { id: 's2', name: 'two.mp3', mimeType: 'audio/mpeg' },
    { id: 'img', name: 'map.png', mimeType: 'image/png' },
  ];
  const isAudio = (x) => x.mimeType?.startsWith('audio');
  // The tree's drag reports two string items, as browsers do.
  const treeDrag = { types: ['application/x-nordvik-tree'], items: [{ kind: 'string' }, { kind: 'string' }] };
  const drag = (payload) => sessionStorage.setItem('draggable', JSON.stringify({ entityType: 'ResourceModel', ...payload }));
  const chooser = () => screen.getByTestId('material-chooser');

  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    ActiveWebHelper.getAsync.mockResolvedValue(TRACKS);
  });

  const renderChooser = async (props = {}) => {
    const onSelect = vi.fn();
    renderWithProviders(<MaterialChooser multipleSelection materialsSelected={['s1']} additionalFilter={isAudio} onSelect={onSelect} {...props} />);
    await screen.findByText('one.mp3');
    return onSelect;
  };

  it('adds the dragged material once, after the selected ones', async () => {
    const onSelect = await renderChooser();
    drag({ id: 's2', ids: ['s2'] });
    fireEvent.drop(chooser(), { dataTransfer: treeDrag });

    expect(onSelect.mock.calls).toEqual([[['s1', 's2']]]);
    expect(sessionStorage.getItem('draggable')).toBeNull();
  });

  it('adds several at once, leaving out the ones already there and other file types', async () => {
    const onSelect = await renderChooser();
    drag({ id: 's2', ids: ['s1', 'img', 's2'] });
    fireEvent.drop(chooser(), { dataTransfer: treeDrag });

    expect(onSelect.mock.calls).toEqual([[['s1', 's2']]]);
    expect(toaster.create).toHaveBeenCalledWith(expect.objectContaining({ title: 'Invalid file type' }));
  });

  it('takes a drop on the upload box of the open picker', async () => {
    const onSelect = await renderChooser();
    await userEvent.click(screen.getByRole('button', { name: /change/i }));
    drag({ id: 's2', ids: ['s2'] });
    fireEvent.drop(screen.getByText(/click to upload/), { dataTransfer: treeDrag });

    expect(onSelect.mock.calls).toEqual([[['s1', 's2']]]);
  });

  it('single selection takes the first allowed one', async () => {
    const onSelect = await renderChooser({ multipleSelection: false, materialsSelected: 's1' });
    drag({ id: 's2', ids: ['img', 's2'] });
    fireEvent.drop(chooser(), { dataTransfer: treeDrag });

    expect(onSelect.mock.calls).toEqual([['s2']]);
  });

  it('takes no cards', async () => {
    const onSelect = await renderChooser();
    drag({ entityType: 'CardModel', id: 's2', ids: ['s2'] });
    fireEvent.drop(chooser(), { dataTransfer: treeDrag });
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('takes nothing while disabled', async () => {
    const onSelect = await renderChooser({ isDisabled: true });
    drag({ id: 's2', ids: ['s2'] });
    fireEvent.drop(chooser(), { dataTransfer: treeDrag });
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('still uploads a dropped file, once', async () => {
    await renderChooser();
    await userEvent.click(screen.getByRole('button', { name: /change/i }));
    const file = new File(['x'], 'new.mp3', { type: 'audio/mpeg' });
    fireEvent.drop(screen.getByText(/click to upload/), { dataTransfer: { types: ['Files'], items: [{ kind: 'file', getAsFile: () => file }] } });

    await waitFor(() => expect(uploadMaterials).toHaveBeenCalledTimes(1));
    expect(uploadMaterials).toHaveBeenCalledWith([file]);
  });
});
