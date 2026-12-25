import React from 'react';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { renderWithProviders } from '../../../setupTests';

vi.mock('../../../helpers/sharedContent', async (importOriginal) => ({ ...(await importOriginal()), makePack: vi.fn() }));
vi.mock('../../../helpers/entityTransfer', () => ({ saveTextFile: vi.fn() }));
vi.mock('../../../helpers/centralPage', () => ({ centralPageUrl: (path) => `https://central.test${path}` }));

import MakePackDialog from './MakePackDialog';
import { makePack } from '../../../helpers/sharedContent';
import { saveTextFile } from '../../../helpers/entityTransfer';

describe('MakePackDialog', () => {
  const onClose = vi.fn();
  const source = { name: 'Goblins: all', cardIds: ['a', 'b'] };
  beforeEach(() => vi.clearAllMocks());

  it('makes a pack of the cards, says what is left out, and saves it', async () => {
    makePack.mockResolvedValue({ json: '{"x":1}', template: 'Character', cards: 2, leftOut: ['portrait'] });
    renderWithProviders(<MakePackDialog source={source} onClose={onClose} />);

    expect(await screen.findByText(/2 cards made from the template "Character"/)).toBeInTheDocument();
    expect(screen.getByText(/portrait/)).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', 'https://central.test/content#upload');
    await userEvent.click(screen.getByRole('button', { name: 'Save the file' }));

    expect(makePack).toHaveBeenCalledWith(['a', 'b']);
    expect(saveTextFile).toHaveBeenCalledWith('Goblins_ all.pack.json', '{"x":1}');
    expect(onClose).toHaveBeenCalled();
  });

  it('says why cards cannot be a pack', async () => {
    makePack.mockRejectedValue(new Error('A pack is for one template.'));
    renderWithProviders(<MakePackDialog source={source} onClose={onClose} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('A pack is for one template.');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save the file' })).toBeNull());
  });
});
