import { vi, describe, it, expect, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';

vi.mock('../../../helpers/transport', () => ({
  ActiveWebHelper: { getAsync: vi.fn() },
  ActiveTransportManager: { Send: vi.fn(), Subscribe: vi.fn(), Unsubscribe: vi.fn() },
}));
vi.mock('../../../ClientMediator', () => ({ default: { register: vi.fn(), unregister: vi.fn(), fireEvent: vi.fn(), sendCommand: vi.fn(), on: vi.fn(), off: vi.fn() } }));
vi.mock('../../../helpers/LayoutHelper', () => ({ default: { LoadLayoutState: vi.fn() }, LayoutHelper: { LoadLayoutState: vi.fn() } }));

import { ActiveWebHelper } from '../../../helpers/transport';
import ClientMediator from '../../../ClientMediator';
import { useGameApi } from './useGameApi';

describe('SetLayout', () => {
  beforeEach(() => vi.clearAllMocks());

  const setup = (answers) => {
    ActiveWebHelper.getAsync.mockImplementation(async (path) => answers[path]);
    const setLayout = vi.fn();
    const ref = (current) => ({ current });
    const gameState = new Proxy({ setLayout, gameRef: ref({ defaultLayout: { id: 'def', value: 'old' } }) }, {
      get: (t, k) => t[k] ?? (String(k).endsWith('Ref') ? ref(undefined) : vi.fn()),
    });
    renderHook(() => useGameApi({ state: { ref: ref({}) }, gameState, CreateLayoutElement: vi.fn() }));
    const api = ClientMediator.register.mock.calls.map(([a]) => a).find((a) => a.SetLayout);
    return { api, setLayout };
  };

  it("a player without Read on the default layout gets the game's current one", async () => {
    const { api, setLayout } = setup({ 'battlemap/getfullgame': { defaultLayout: { id: 'def', value: 'new' } } });
    await api.SetLayout('def');
    expect(setLayout).toHaveBeenCalledWith({ id: 'def', value: 'new' });
  });

  it('any other layout they cannot read stays out of reach', async () => {
    const { api, setLayout } = setup({ 'battlemap/getfullgame': { defaultLayout: { id: 'def', value: 'new' } } });
    await api.SetLayout('secret');
    expect(setLayout).not.toHaveBeenCalled();
  });
});
