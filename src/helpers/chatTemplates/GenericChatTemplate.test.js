import { screen, fireEvent } from '@testing-library/react';
import { vi, describe, it, expect } from 'vitest';
import { renderWithProviders } from '../../setupTests';

const sendCommandMock = vi.fn();
vi.mock('../../ClientMediator', () => ({ default: { sendCommand: (...args) => sendCommandMock(...args) } }));

import { GenericChatTemplate } from './GenericChatTemplate';

describe('GenericChatTemplate', () => {
  it('renders nothing when both title and message are missing', () => {
    const { container } = renderWithProviders(<GenericChatTemplate object={{}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders the title and message when present (e.g. dnd5e.DisplaySpellDescription output)', () => {
    renderWithProviders(
      <GenericChatTemplate
        object={{
          title: 'Fireball (3rd Evocation)',
          message: 'Casting Time: 1 action   Range: 150 ft.   Duration: Instantaneous\nComponents: V, S, M\n\nA bright flash...',
        }}
      />
    );

    expect(screen.getByText('Fireball (3rd Evocation)')).toBeInTheDocument();
    expect(screen.getByText(/A bright flash/)).toBeInTheDocument();
  });

  it('renders just the title when there is no message', () => {
    renderWithProviders(<GenericChatTemplate object={{ title: 'Only a title' }} />);
    expect(screen.getByText('Only a title')).toBeInTheDocument();
  });

  it('shows its button, which runs the action with its arguments once', () => {
    const actions = [{ label: 'Roll damage', actionName: 'dnd5e/roll_damage', args: { damage: '8d6' } }];
    renderWithProviders(<GenericChatTemplate object={{ title: 'Fire Breath', message: 'DC 17', actions }} />);
    const button = screen.getByRole('button', { name: 'Roll damage' });
    fireEvent.click(button);
    expect(sendCommandMock).toHaveBeenCalledWith('Action', 'Run', { name: 'dnd5e/roll_damage', args: { damage: '8d6' } });
    expect(button).toBeDisabled();
  });

  it('shows non-text title and message fields as text instead of crashing', () => {
    renderWithProviders(<GenericChatTemplate object={{ title: { x: 1 }, message: ['a'] }} />);
    expect(screen.getByText('{"x":1}')).toBeInTheDocument();
    expect(screen.getByText('["a"]')).toBeInTheDocument();
  });
});
