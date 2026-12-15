import React from 'react';
import { screen, fireEvent, act, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { renderWithProviders } from '../../setupTests';

// The manager listens to two commands; keep each one's handler by its prefix.
const deliver = {};
vi.mock('../uiComponents/base/Subscribable', () => ({
  default: ({ commandPrefix, onMessage }) => { deliver[commandPrefix] = onMessage; return null; },
}));
vi.mock('../../ClientMediator', () => ({ default: { register: vi.fn(), unregister: vi.fn() } }));
const send = vi.fn();
vi.mock('../../helpers/transport', () => ({ ActiveTransportManager: { Send: (...a) => send(...a) } }));
const toast = vi.fn();
vi.mock('../ui/toaster', () => ({ toaster: { create: (...a) => toast(...a) } }));

import { RequestInputManager } from './RequestInputManager';

const ask = (inputToken, message, extra = {}) =>
  act(async () => deliver.request_input({ command: 'request_input', inputToken, data: { message, showDialog: true, ...extra } }));
const takeBack = (inputToken, reason) =>
  act(async () => deliver.request_closed({ command: 'request_closed', inputToken, data: { reason } }));

beforeEach(() => { send.mockClear(); toast.mockClear(); });

// A question with Options (RequestUserInput) is answered with a button, not typed.
describe('RequestInputManager options', () => {
  it('shows the options as buttons and answers with the one clicked', async () => {
    renderWithProviders(<RequestInputManager />);
    await ask('t1', 'Apply it?', { options: ['yes', 'half', 'no'] });

    expect(screen.queryByPlaceholderText('Type your answer')).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'half' }));

    expect(send).toHaveBeenCalledWith({ command: 'input_value', inputToken: 't1', data: 'half' });
  });
});

// The action stopped waiting (time ran out, or it was stopped): the question leaves the
// screen unanswered and the player is told why.
describe('RequestInputManager request_closed', () => {
  it('closes the question shown, without answering, and says why', async () => {
    renderWithProviders(<RequestInputManager />);
    await ask('t1', 'Your name?');
    expect(await screen.findByText('Your name?')).toBeTruthy();

    await takeBack('t1', 'stopped');

    await waitFor(() => expect(screen.queryByText('Your name?')).toBeNull());
    expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ inputToken: 't1' }));
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Question withdrawn', description: expect.stringMatching(/stopped/) }));
  });

  it('drops a queued question, and the shown one stays', async () => {
    renderWithProviders(<RequestInputManager />);
    await ask('t1', 'First?');
    await ask('t2', 'Second?');

    await takeBack('t2', 'timeout');
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByText('First?')).toBeNull());
    expect(screen.queryByText('Second?')).toBeNull();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: expect.stringMatching(/time to answer ran out/) }));
  });

  it("ignores a question that isn't its own (a map pick's)", async () => {
    renderWithProviders(<RequestInputManager />);
    await takeBack('someone-elses', 'timeout');
    expect(toast).not.toHaveBeenCalled();
  });
});
