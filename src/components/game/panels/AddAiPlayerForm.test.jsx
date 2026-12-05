import * as React from 'react';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { renderWithProviders } from '../../../setupTests';
import { AddAiPlayerForm, AI_PLAYER_COLOR } from './AddAiPlayerForm';
import { ActiveTransportManager } from '../../../helpers/transport';

vi.mock('../../../helpers/transport', () => ({ ActiveTransportManager: { Send: vi.fn() } }));

const humans = [{ id: 'p-alice', name: 'Alice' }, { id: 'p-bob', name: 'Bob' }];

describe('AddAiPlayerForm', () => {
  beforeEach(() => vi.clearAllMocks());

  it('adds an AI player that a chosen player may also drive', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AddAiPlayerForm humans={humans} />);

    await user.click(screen.getByRole('button', { name: /Add AI player/ }));
    await user.type(screen.getByLabelText('AI player name'), '  Narrator ');
    await user.selectOptions(screen.getByLabelText('Who else may connect an AI as it'), 'p-bob');
    await user.click(screen.getByRole('button', { name: 'Add' }));

    expect(ActiveTransportManager.Send).toHaveBeenCalledWith({
      command: 'agent_player_add',
      data: { name: 'Narrator', color: AI_PLAYER_COLOR, ownerPlayerId: 'p-bob' },
    });
    expect(screen.getByRole('button', { name: /Add AI player/ })).toBeInTheDocument();
  });

  it('leaves it to the GMs by default, and needs a name', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AddAiPlayerForm humans={humans} />);

    await user.click(screen.getByRole('button', { name: /Add AI player/ }));
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
    await user.type(screen.getByLabelText('AI player name'), 'Echo');
    await user.click(screen.getByRole('button', { name: 'Add' }));

    expect(ActiveTransportManager.Send).toHaveBeenCalledWith({
      command: 'agent_player_add',
      data: { name: 'Echo', color: AI_PLAYER_COLOR, ownerPlayerId: null },
    });
  });
});
