import { vi, describe, it, expect, beforeEach } from 'vitest';
import { waitFor, screen, fireEvent } from '@testing-library/react';
import { renderWithProviders } from '../../../setupTests';

vi.mock('../../../helpers/WebHelper', () => ({
  default: { putAsync: vi.fn(), postAsync: vi.fn() },
}));
vi.mock('../../ui/toaster', () => ({ toaster: { create: vi.fn() } }));

import WebHelper from '../../../helpers/WebHelper';
import { toaster } from '../../ui/toaster';
import { AssistantSection } from './AssistantSection';

const off = { baseUrl: null, model: null, hasApiKey: false, maxToolRounds: 10, timeoutSeconds: 60 };
const openAi = { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4.1-mini', hasApiKey: true, maxToolRounds: 10, timeoutSeconds: 60 };
const ok = (body) => ({ ok: true, json: async () => body });
const refused = (error) => ({ ok: false, status: 400, json: async () => ({ error }) });

describe('AssistantSection', () => {
  beforeEach(() => vi.clearAllMocks());

  it('fills in a provider\'s address and saves the key once', async () => {
    const onSaved = vi.fn();
    WebHelper.putAsync.mockResolvedValue(ok({ assistant: openAi }));
    renderWithProviders(<AssistantSection assistant={off} canEdit onSaved={onSaved} />);

    fireEvent.change(screen.getByLabelText('AI provider'), { target: { value: 'openrouter' } });
    expect(screen.getByLabelText('AI provider address').value).toBe('https://openrouter.ai/api/v1');
    fireEvent.change(screen.getByLabelText('AI API key'), { target: { value: ' sk-secret ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save AI assistant' }));

    await waitFor(() => expect(WebHelper.putAsync).toHaveBeenCalledWith('serversettings/assistant', {
      baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4.1-mini', apiKey: 'sk-secret',
      clearApiKey: false, maxToolRounds: 10, timeoutSeconds: 60,
    }));
    expect(onSaved).toHaveBeenCalledWith({ assistant: openAi });
    expect(screen.getByLabelText('AI API key').value).toBe('');
  });

  it('keeps the saved key unless a new one is typed, and warns that a new address drops it', () => {
    renderWithProviders(<AssistantSection assistant={openAi} canEdit onSaved={vi.fn()} />);

    expect(screen.getByText(/saved; type a new one/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('AI provider'), { target: { value: 'ollama' } });
    expect(screen.getByText(/A new address removes the saved key/)).toBeTruthy();
  });

  it('tests the provider and shows its answer or its reason', async () => {
    WebHelper.postAsync.mockResolvedValueOnce(ok({ reply: 'OK' })).mockResolvedValueOnce(refused('The AI provider refused (401): Incorrect API key provided'));
    renderWithProviders(<AssistantSection assistant={openAi} canEdit onSaved={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Test AI assistant' }));
    expect(await screen.findByText('It answered: "OK"')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Test AI assistant' }));
    expect(await screen.findByText(/Incorrect API key provided/)).toBeTruthy();
    expect(WebHelper.postAsync).toHaveBeenCalledWith('serversettings/assistant/test', {});
  });

  it('tests only what is saved: Test waits while the form has changes', () => {
    renderWithProviders(<AssistantSection assistant={openAi} canEdit onSaved={vi.fn()} />);
    const test = screen.getByRole('button', { name: 'Test AI assistant' });
    expect(test.disabled).toBe(false);

    fireEvent.change(screen.getByLabelText('AI API key'), { target: { value: 'sk-new' } });
    expect(test.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('AI API key'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('AI model'), { target: { value: 'gpt-5' } });
    expect(test.disabled).toBe(true);
  });

  it('turns the assistant off, removing the key', async () => {
    WebHelper.putAsync.mockResolvedValue(ok({ assistant: off }));
    renderWithProviders(<AssistantSection assistant={openAi} canEdit onSaved={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Turn off AI assistant' }));

    await waitFor(() => expect(WebHelper.putAsync).toHaveBeenCalledWith('serversettings/assistant', {
      baseUrl: null, model: null, clearApiKey: true, maxToolRounds: 10, timeoutSeconds: 60,
    }));
    expect(toaster.create).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }));
  });

  it('can\'t be changed when the owner locked the settings', () => {
    renderWithProviders(<AssistantSection assistant={openAi} canEdit={false} onSaved={vi.fn()} />);

    expect(screen.getByRole('button', { name: 'Save AI assistant' }).disabled).toBe(true);
    expect(screen.getByLabelText('AI API key').disabled).toBe(true);
  });
});
