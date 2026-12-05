import * as React from "react";
import { Badge, Box, Button, Heading, HStack, Input, NativeSelect, Stack, Text } from "@chakra-ui/react";

import WebHelper from "../../../helpers/WebHelper";
import { toaster } from "../../ui/toaster";
import { errorMessage, showError } from "./serverErrors";

/** OpenAI-compatible providers: picking one fills in its address (and a model to start from). */
export const AI_PROVIDERS = [
  { id: "openai", name: "OpenAI", baseUrl: "https://api.openai.com/v1", model: "gpt-4.1-mini", needsKey: true },
  { id: "anthropic", name: "Anthropic (Claude)", baseUrl: "https://api.anthropic.com/v1", model: "claude-haiku-5-5", needsKey: true },
  { id: "gemini", name: "Google Gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-2.5-flash", needsKey: true },
  { id: "openrouter", name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", model: "openai/gpt-4.1-mini", needsKey: true },
  { id: "ollama", name: "Ollama (on this computer)", baseUrl: "http://localhost:11434/v1", model: "llama3.1", needsKey: false },
  { id: "lmstudio", name: "LM Studio (on this computer)", baseUrl: "http://localhost:1234/v1", model: "", needsKey: false },
];

const trimSlash = (url) => (url ?? "").trim().replace(/\/+$/, "");
const providerOf = (baseUrl) => AI_PROVIDERS.find((p) => trimSlash(p.baseUrl) === trimSlash(baseUrl))?.id ?? "custom";

/**
 * Application Settings → Server → AI assistant: the OpenAI-compatible provider the in-game
 * assistant (/ai in chat) uses. The key is write-only: the server only says whether it has one,
 * and drops it when the address changes. GMs then turn the assistant on in their games.
 */
export const AssistantSection = ({ assistant, canEdit, onSaved }) => {
  const [baseUrl, setBaseUrl] = React.useState(assistant.baseUrl ?? "");
  const [model, setModel] = React.useState(assistant.model ?? "");
  const [apiKey, setApiKey] = React.useState("");
  const [rounds, setRounds] = React.useState(String(assistant.maxToolRounds || 10));
  const [timeout, setTimeoutSeconds] = React.useState(String(assistant.timeoutSeconds || 60));
  const [busy, setBusy] = React.useState(false);
  const [testResult, setTestResult] = React.useState(null);

  React.useEffect(() => {
    setBaseUrl(assistant.baseUrl ?? "");
    setModel(assistant.model ?? "");
    setRounds(String(assistant.maxToolRounds || 10));
    setTimeoutSeconds(String(assistant.timeoutSeconds || 60));
  }, [assistant.baseUrl, assistant.model, assistant.maxToolRounds, assistant.timeoutSeconds]);

  const configured = Boolean(assistant.baseUrl && assistant.model);
  const provider = providerOf(baseUrl);
  const addressChanged = configured && trimSlash(baseUrl) !== trimSlash(assistant.baseUrl);
  // Test asks the saved provider: with unsaved changes it would check the old one.
  const unsaved = trimSlash(baseUrl) !== trimSlash(assistant.baseUrl) || model.trim() !== (assistant.model ?? "")
    || apiKey.trim() !== "" || rounds !== String(assistant.maxToolRounds || 10) || timeout !== String(assistant.timeoutSeconds || 60);

  const pick = (id) => {
    const preset = AI_PROVIDERS.find((p) => p.id === id);
    if (!preset) return;
    setBaseUrl(preset.baseUrl);
    if (preset.model) setModel(preset.model);
  };

  const save = async (body) => {
    setBusy(true);
    setTestResult(null);
    try {
      const response = await WebHelper.putAsync("serversettings/assistant", body);
      if (!response?.ok) {
        await showError("Could not save the AI assistant", response);
        return false;
      }
      onSaved(await response.json());
      setApiKey("");
      return true;
    } finally {
      setBusy(false);
    }
  };

  const saveForm = () =>
    save({
      baseUrl: baseUrl.trim() || null,
      model: model.trim() || null,
      apiKey: apiKey.trim() || null,
      clearApiKey: false,
      maxToolRounds: Number(rounds),
      timeoutSeconds: Number(timeout),
    });

  const keep = { baseUrl: assistant.baseUrl, model: assistant.model, maxToolRounds: assistant.maxToolRounds, timeoutSeconds: assistant.timeoutSeconds };

  const test = async () => {
    setBusy(true);
    setTestResult(null);
    try {
      const response = await WebHelper.postAsync("serversettings/assistant/test", {});
      if (response?.ok) {
        const body = await response.json();
        setTestResult({ ok: true, text: `It answered: "${body.reply}"` });
      } else {
        setTestResult({ ok: false, text: await errorMessage(response) });
      }
    } finally {
      setBusy(false);
    }
  };

  const validNumbers = /^\d+$/.test(rounds) && /^\d+$/.test(timeout);

  return (
    <Box as="section" aria-label="AI assistant">
      <Stack gap={3}>
        <Heading size="md">
          AI assistant{" "}
          <Badge colorPalette={configured ? "green" : "gray"} variant="subtle">{configured ? "Set up" : "Off"}</Badge>
        </Heading>
        <Text fontSize="sm" color="fg.muted">
          The AI that answers /ai in chat, in games whose GM turns it on. Any provider that speaks OpenAI's chat
          format works. The key stays on this server: it's never shown again or sent to players, and changing the
          address removes it. Questions, and what the AI reads from the game to answer them, go to the provider,
          and the key's owner pays for them.
        </Text>
        <HStack className="nm_wrapRow" alignItems="flex-end">
          <Box>
            <Text fontSize="sm">Provider</Text>
            <NativeSelect.Root size="sm" width="64" disabled={!canEdit}>
              <NativeSelect.Field aria-label="AI provider" value={provider} onChange={(e) => pick(e.target.value)}>
                {AI_PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                <option value="custom">Other (enter the address)</option>
              </NativeSelect.Field>
              <NativeSelect.Indicator />
            </NativeSelect.Root>
          </Box>
          <Box flex="1" minW="64">
            <Text fontSize="sm">Address</Text>
            <Input size="sm" aria-label="AI provider address" placeholder="https://…/v1" value={baseUrl} disabled={!canEdit}
              onChange={(e) => setBaseUrl(e.target.value)} />
          </Box>
          <Box>
            <Text fontSize="sm">Model</Text>
            <Input size="sm" width="64" aria-label="AI model" placeholder="e.g. gpt-4.1-mini" value={model} disabled={!canEdit}
              onChange={(e) => setModel(e.target.value)} />
          </Box>
        </HStack>
        <HStack className="nm_wrapRow" alignItems="flex-end">
          <Box flex="1" minW="64">
            <Text fontSize="sm">
              API key {assistant.hasApiKey && !addressChanged ? "(saved; type a new one to replace it)" : ""}
            </Text>
            <Input size="sm" type="password" autoComplete="off" aria-label="AI API key"
              placeholder={assistant.hasApiKey && !addressChanged ? "••••••••" : AI_PROVIDERS.find((p) => p.id === provider)?.needsKey === false ? "Not needed" : "sk-…"}
              value={apiKey} disabled={!canEdit} onChange={(e) => setApiKey(e.target.value)} />
          </Box>
          <Box>
            <Text fontSize="sm">Tool calls per question</Text>
            <Input size="sm" type="number" min={1} max={20} width="32" aria-label="Tool calls per question" value={rounds} disabled={!canEdit}
              onChange={(e) => setRounds(e.target.value)} />
          </Box>
          <Box>
            <Text fontSize="sm">Wait (seconds)</Text>
            <Input size="sm" type="number" min={5} max={600} width="32" aria-label="AI timeout (seconds)" value={timeout} disabled={!canEdit}
              onChange={(e) => setTimeoutSeconds(e.target.value)} />
          </Box>
        </HStack>
        {addressChanged && assistant.hasApiKey && (
          <Text fontSize="xs" color="orange.300">A new address removes the saved key: enter the key for the new provider.</Text>
        )}
        <HStack className="nm_wrapRow">
          <Button size="sm" aria-label="Save AI assistant" disabled={!canEdit || busy || !validNumbers} onClick={saveForm}>Save</Button>
          <Button size="sm" variant="outline" aria-label="Test AI assistant" disabled={busy || !configured || unsaved}
            title={unsaved ? "Save first: Test checks the saved provider" : undefined} onClick={test}>Test</Button>
          {assistant.hasApiKey && (
            <Button size="sm" variant="outline" aria-label="Remove AI key" disabled={!canEdit || busy}
              onClick={() => save({ ...keep, clearApiKey: true })}>
              Remove key
            </Button>
          )}
          {configured && (
            <Button size="sm" variant="outline" colorPalette="red" aria-label="Turn off AI assistant" disabled={!canEdit || busy}
              onClick={async () => {
                if (await save({ baseUrl: null, model: null, clearApiKey: true, maxToolRounds: assistant.maxToolRounds, timeoutSeconds: assistant.timeoutSeconds }))
                  toaster.create({ type: "success", description: "The AI assistant is off on this server." });
              }}>
              Turn off
            </Button>
          )}
        </HStack>
        {testResult && (
          <Text fontSize="sm" color={testResult.ok ? "green.300" : "red.300"} className="nm_aiTestResult">{testResult.text}</Text>
        )}
      </Stack>
    </Box>
  );
};

export default AssistantSection;
