import { vi, describe, it, expect, beforeEach } from 'vitest';
import { screen, act, fireEvent, waitFor } from '@testing-library/react';
import { renderWithProviders } from '../../../setupTests';
import { CardSettingsPanel } from './CardSettingsPanel';
import { tokenEditAction } from '../tokenEditing';

// Saving the card's General tab used to send "settings_game", so renaming a card renamed
// the game; the panel also listened for "settings_card", which the backend never sends.

const subscribableHandlers = {};
vi.mock('../../uiComponents/base/Subscribable', () => ({
  default: ({ commandPrefix, onMessage, children }) => {
    subscribableHandlers[commandPrefix] = onMessage;
    return <>{children}</>;
  },
}));

const { transport, settingsProps } = vi.hoisted(() => ({
  transport: { Send: vi.fn(), get: vi.fn(), getAsync: vi.fn(), postAsync: vi.fn() },
  settingsProps: { latest: [] },
}));
vi.mock('../../../helpers/transport', () => ({
  ActiveTransportManager: { Send: transport.Send },
  ActiveWebHelper: { get: transport.get, getAsync: transport.getAsync, postAsync: transport.postAsync },
}));

vi.mock('@hlorenzi/react-dockable', () => ({
  useContentContext: () => ({ setTitle: vi.fn(), setPreferredSize: vi.fn() }),
}));
vi.mock('../../../ClientMediator', () => ({ default: { sendCommand: vi.fn(), sendCommandAsync: vi.fn() } }));
const perms = vi.hoisted(() => ({ canEditGame: true }));
vi.mock('../../../contexts/PermissionsContext', () => ({ usePermissions: () => perms }));
vi.mock('../../ui/toaster', () => ({ toaster: { create: vi.fn() } }));
vi.mock('./SecuritySettingsPanel', () => ({ default: () => null }));
vi.mock('./PropertiesSettingsPanel', () => ({ default: () => null }));
vi.mock('../../uiComponents/base/BasePanel', () => ({ BasePanel: ({ children }) => <div>{children}</div> }));
vi.mock('./SettingsPanelWithPropertySettings', () => ({
  SettingsPanelWithPropertySettings: (props) => {
    settingsProps.latest = [...settingsProps.latest.filter((p) => p.editableKeyLabelDict?.[0]?.key !== props.editableKeyLabelDict?.[0]?.key), props];
    return <div data-testid={`settings-${props.editableKeyLabelDict?.[0]?.key}`}>{props.dto?.name}</div>;
  },
}));
vi.mock('@chakra-ui/react', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    Tabs: {
      Root: ({ children }) => <div>{children}</div>,
      List: ({ children }) => <div>{children}</div>,
      Trigger: ({ children }) => <div>{children}</div>,
      Content: ({ children }) => <div>{children}</div>,
    },
  };
});

const card = { id: 'card-1', name: 'Goblin', description: 'A goblin', mainResource: null, additionalResources: [] };
const tokenTab = () => settingsProps.latest.find((p) => p.editableKeyLabelDict?.[0]?.key === 'tokenImage');
const generalTab = () => settingsProps.latest.find((p) => p.editableKeyLabelDict?.[0]?.key === 'name');

describe('CardSettingsPanel', () => {
  beforeEach(() => {
    transport.Send.mockClear();
    settingsProps.latest = [];
    transport.get.mockImplementation((url, onOk) => onOk({ ...card }));
  });

  it('saves a renamed card as a card update, never as game settings', () => {
    renderWithProviders(<CardSettingsPanel cardId="card-1" />);

    act(() => generalTab().onSave({ name: 'Hobgoblin' }));

    expect(transport.Send).toHaveBeenCalledTimes(1);
    const [sent] = transport.Send.mock.calls[0];
    expect(sent.command).toBe('card_update');
    expect(sent.data).toMatchObject({ id: 'card-1', name: 'Hobgoblin', description: 'A goblin' });
  });

  it("the card's token can be opened in the token editor", () => {
    renderWithProviders(<CardSettingsPanel cardId="card-1" />);
    const field = tokenTab().editableKeyLabelDict.find((f) => f.key === 'token');
    expect(field.editAction).toBeDefined();
    expect(field.editAction).toBe(tokenEditAction);
  });

  it("only an editor of the game gets the token editor (it overwrites the game's file)", () => {
    perms.canEditGame = false;
    renderWithProviders(<CardSettingsPanel cardId="card-1" />);
    expect(tokenTab().editableKeyLabelDict.find((f) => f.key === 'token')).not.toHaveProperty('editAction');
    perms.canEditGame = true;
  });

  it('shows the new name when this card is updated, and ignores other cards', () => {
    renderWithProviders(<CardSettingsPanel cardId="card-1" />);
    expect(subscribableHandlers.card_update).toBeTypeOf('function');

    act(() => subscribableHandlers.card_update({ data: { id: 'card-2', name: 'Orc' } }));
    expect(screen.getByTestId('settings-name').textContent).toBe('Goblin');

    act(() => subscribableHandlers.card_update({ data: { id: 'card-1', name: 'Hobgoblin' } }));
    expect(screen.getByTestId('settings-name').textContent).toBe('Hobgoblin');
  });

  // ── Template tab ────────────────────────────────────────────────────────
  // A card can be pointed at another template: e.g. imported from another game
  // whose template wasn't found, or made from an addon's internal one; and its
  // template copied onto it again after the template was edited.
  describe('template tab', () => {
    const templates = [
      { id: 't-sheet', name: 'Imperium Maledictum', key: 'roll20compat_imperium', mainResource: 'res-sheet', additionalResources: ['res-js'] },
      { id: 't-plain', name: 'Plain', key: null, mainResource: 'res-plain', additionalResources: [] },
      { id: 't-internal', name: 'Roll20 Sheet (internal)', key: 'roll20compat_roll20sheet', isHidden: true, mainResource: 'res-int', additionalResources: [] },
    ];
    let cardProps;

    beforeEach(() => {
      transport.postAsync.mockReset();
      cardProps = [{ id: 'p-link', name: 'template_id', value: 't-internal', parentId: 'card-1' }];
      transport.getAsync.mockImplementation(async (url) => {
        if (url.startsWith('materials/GetTemplatesFull')) return templates;
        const parent = /parentIds=([^&]+)/.exec(url)[1];
        const names = /names=([^&]+)/.exec(url)[1].split(',');
        return parent === 'card-1' ? cardProps.filter((p) => names.includes(p.name)) : [];
      });
    });

    const select = () => screen.findByLabelText('Template');
    const options = async () => [...(await select()).querySelectorAll('option')].map((o) => o.textContent);

    it("shows the card's template, and leaves hidden ones out unless it's the card's", async () => {
      renderWithProviders(<CardSettingsPanel cardId="card-1" />);

      expect((await select()).value).toBe('t-internal');
      expect(await options()).toEqual(['Imperium Maledictum (roll20compat_imperium)', 'Plain', 'Roll20 Sheet (internal) (roll20compat_roll20sheet)']);
    });

    it("says so when the card's template isn't in this game", async () => {
      cardProps = [{ id: 'p-link', name: 'template_id', value: 'gone', parentId: 'card-1' }];
      renderWithProviders(<CardSettingsPanel cardId="card-1" />);

      expect((await select()).value).toBe('gone');
      expect((await options())[0]).toBe('(not found)');
      expect(screen.getByText(/isn't in this game/)).toBeInTheDocument();
    });

    it('links the card to the picked template by id and key, then gives it its page', async () => {
      renderWithProviders(<CardSettingsPanel cardId="card-1" />);
      fireEvent.change(await select(), { target: { value: 't-sheet' } });
      fireEvent.click(screen.getByRole('button', { name: 'Use this template' }));

      await waitFor(() => expect(transport.Send).toHaveBeenCalledWith(expect.objectContaining({ command: 'card_update' })));
      expect(transport.postAsync).toHaveBeenCalledWith('properties/UpdateBulk', [expect.objectContaining({ id: 'p-link', name: 'template_id', value: 't-sheet' })]);
      expect(transport.Send).toHaveBeenCalledWith({
        command: 'property_add',
        data: { name: 'template_key', value: 'roll20compat_imperium', parentId: 'card-1', EntityName: 'CardModel' },
      });
      const update = transport.Send.mock.calls.map(([c]) => c).find((c) => c.command === 'card_update');
      expect(update.data).toMatchObject({ id: 'card-1', name: 'Goblin', mainResource: 'res-sheet', additionalResources: ['res-js'] });
      // the link is in place before the page reloads
      const order = transport.Send.mock.invocationCallOrder;
      const keyAdd = transport.Send.mock.calls.findIndex(([c]) => c.command === 'property_add');
      const cardUpdate = transport.Send.mock.calls.findIndex(([c]) => c.command === 'card_update');
      expect(order[keyAdd]).toBeLessThan(order[cardUpdate]);
      expect(transport.postAsync.mock.invocationCallOrder[0]).toBeLessThan(order[cardUpdate]);
    });

    it("a template without a key empties the card's old key and adds none", async () => {
      cardProps.push({ id: 'p-key', name: 'template_key', value: 'roll20compat_roll20sheet', parentId: 'card-1' });
      renderWithProviders(<CardSettingsPanel cardId="card-1" />);
      fireEvent.change(await select(), { target: { value: 't-plain' } });
      fireEvent.click(screen.getByRole('button', { name: 'Use this template' }));

      await waitFor(() => expect(transport.Send).toHaveBeenCalledWith(expect.objectContaining({ command: 'card_update' })));
      expect(transport.postAsync).toHaveBeenCalledWith('properties/UpdateBulk', expect.arrayContaining([
        expect.objectContaining({ name: 'template_id', value: 't-plain' }),
        expect.objectContaining({ name: 'template_key', value: '' }),
      ]));
      expect(transport.Send).not.toHaveBeenCalledWith(expect.objectContaining({ command: 'property_add' }));
    });

    it('the button waits for another template to be picked', async () => {
      renderWithProviders(<CardSettingsPanel cardId="card-1" />);
      await select();
      expect(screen.getByRole('button', { name: 'Use this template' })).toBeDisabled();
    });

    it("updates the card from its own template: its page again, the link unchanged", async () => {
      cardProps = [{ id: 'p-link', name: 'template_id', value: 't-sheet', parentId: 'card-1' }];
      renderWithProviders(<CardSettingsPanel cardId="card-1" />);
      await select();
      expect(screen.getByText(/Copies "Imperium Maledictum" onto this card again/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Update from template' }));

      await waitFor(() => expect(transport.Send).toHaveBeenCalledWith(expect.objectContaining({ command: 'card_update' })));
      const update = transport.Send.mock.calls.map(([c]) => c).find((c) => c.command === 'card_update');
      expect(update.data).toMatchObject({ id: 'card-1', mainResource: 'res-sheet', additionalResources: ['res-js'] });
      expect(transport.postAsync).not.toHaveBeenCalled();
    });

    it("can't update from a template that isn't in this game, and says why", async () => {
      cardProps = [{ id: 'p-link', name: 'template_id', value: 'gone', parentId: 'card-1' }];
      renderWithProviders(<CardSettingsPanel cardId="card-1" />);
      await select();
      expect(screen.getByRole('button', { name: 'Update from template' })).toBeDisabled();
      expect(screen.getByText(/no template in this game to update from/)).toBeInTheDocument();
    });
  });
});
