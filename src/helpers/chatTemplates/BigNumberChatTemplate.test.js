import { screen, fireEvent } from '@testing-library/react';
import { vi, describe, it, expect } from 'vitest';
import { renderWithProviders } from '../../setupTests';

const sendCommandMock = vi.fn();
vi.mock('../../ClientMediator', () => ({ default: { sendCommand: (...args) => sendCommandMock(...args) } }));

import { ChatMessageContent } from './ChatMessageContent';

// As the server sends and stores it: SendChat with Template "BigNumber".
const message = (fields) => ({
  isTemplate: true,
  data: JSON.stringify({ type: 'BigNumber', number: '', title: '', message: '', color: null, borderColor: null, actions: null, ...fields }),
});

describe('BigNumber chat messages', () => {
  it('show the number, title and message, not the raw JSON', () => {
    renderWithProviders(<ChatMessageContent item={message({ number: '17', title: 'Round', message: 'Begins' })} />);
    expect(screen.getByText('17')).toBeInTheDocument();
    expect(screen.getByText('Round')).toBeInTheDocument();
    expect(screen.getByText('Begins')).toBeInTheDocument();
    expect(screen.queryByText(/BigNumber/)).not.toBeInTheDocument();
  });

  it('show a zero', () => {
    renderWithProviders(<ChatMessageContent item={message({ number: 0 })} />);
    expect(screen.getByText('0')).toBeInTheDocument();
  });

  it('can carry a button', () => {
    renderWithProviders(<ChatMessageContent item={message({ number: '3', actions: [{ label: 'Again', actionName: 'x/again', args: {} }] })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Again' }));
    expect(sendCommandMock).toHaveBeenCalledWith('Action', 'Run', { name: 'x/again', args: {} });
  });
});
