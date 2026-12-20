import { vi, describe, it, expect, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../../setupTests';

vi.mock('../../helpers/CentralWebHelper', () => ({ default: { BaseUrl: 'https://central.example/api' } }));
vi.mock('../../helpers/WebHelper', () => ({ default: { getAsync: vi.fn(), post: vi.fn() } }));

import WebHelper from '../../helpers/WebHelper';
import { CreateNewDialog } from './CreateNewDialog';

const ADDONS = [
  { key: 'basics', name: 'Basics', description: 'Tokens and notes', builtIn: true },
  { key: 'dnd5e', name: 'D&D 5E' },
];

async function openDialog() {
  renderWithProviders(<CreateNewDialog OnSuccess={vi.fn()} />);
  await userEvent.click(screen.getByRole('button', { name: /Create new game/ }));
  await screen.findByText('Basics');
}

const checkbox = (name) => screen.getByRole('checkbox', { name: new RegExp(name) });

async function submit() {
  fireEvent.input(screen.getByPlaceholderText('My epic adventure'), { target: { value: 'Campaign' } });
  await userEvent.click(screen.getByRole('button', { name: /Create game/ }));
  await waitFor(() => expect(WebHelper.post).toHaveBeenCalled());
  return WebHelper.post.mock.calls[0][1];
}

describe('CreateNewDialog, refusals', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    WebHelper.getAsync.mockResolvedValue(ADDONS);
  });

  it.each([
    ['confirm_email', 'Confirm your email to create games.', ['https://central.example/profile']],
    ['too_many_games', 'An account can have 20 games.', []],
  ])('%s: says why, and links to the account page only when that helps', async (code, error, links) => {
    WebHelper.post.mockImplementation((_path, _body, _onok, onerror) => onerror({ json: async () => ({ error, code }) }));
    await openDialog();

    await submit();

    expect(await screen.findByText(error)).toBeInTheDocument();
    expect(screen.queryAllByRole('link', { name: /account page/i }).map((a) => a.href)).toEqual(links);
  });

  it('refuses a cover over 2 MB when it is picked', async () => {
    await openDialog();
    const input = screen.getByLabelText('Cover image file');

    fireEvent.change(input, { target: { files: [new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' })] } });

    expect(await screen.findByText(/up to 2 MB/)).toBeInTheDocument();
    expect((await submit()).image).toBeUndefined();
  });
});

describe('CreateNewDialog, add-ons', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    WebHelper.getAsync.mockResolvedValue(ADDONS);
  });

  it('built-in add-ons are ticked by default and sent with the new game', async () => {
    await openDialog();

    expect(checkbox('Basics')).toBeChecked();
    expect(checkbox('D&D 5E')).not.toBeChecked();
    expect((await submit()).addonsSelected).toEqual(['basics']);
  });

  it('a built-in add-on can be unticked', async () => {
    await openDialog();

    fireEvent.click(checkbox('Basics'));

    expect(checkbox('Basics')).not.toBeChecked();
    expect((await submit()).addonsSelected).toEqual([]);
  });

  it('a registry add-on can be ticked alongside', async () => {
    await openDialog();

    fireEvent.click(checkbox('D&D 5E'));

    expect((await submit()).addonsSelected).toEqual(['basics', 'dnd5e']);
  });
});
