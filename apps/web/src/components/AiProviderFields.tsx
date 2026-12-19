'use client';

import { useState } from 'react';
import type { AiProvider } from '@ai-coach/integrations';

const PROVIDERS: Array<{ value: AiProvider; label: string; hint: string; defaultModel: string; defaultBase: string; needsKey: boolean }> = [
  {
    value: 'opencode-go',
    label: 'OpenCode Go (via go-proxy)',
    hint: 'Uses your OpenCode Go allowance. The bundled go-proxy adds the required x-opencode-session header and client UA. Go is intended for coding agents and monitored for abuse — use Console or Ollama if you prefer zero ambiguity.',
    defaultModel: 'deepseek-v4.1-flash',
    defaultBase: '',
    needsKey: true,
  },
  {
    value: 'opencode-console',
    label: 'OpenCode Console (pay-as-you-go)',
    hint: 'Direct to OpenCode inference with a Console balance key. No coding-agent session header required.',
    defaultModel: 'deepseek-v4.1-flash',
    defaultBase: 'https://opencode.ai/inference/openai/v1',
    needsKey: true,
  },
  {
    value: 'openai-compatible',
    label: 'Generic OpenAI-compatible API',
    hint: 'OpenAI, OpenRouter, Groq, LM Studio, vLLM — any /chat/completions endpoint.',
    defaultModel: 'gpt-4o-mini',
    defaultBase: 'https://api.openai.com/v1',
    needsKey: true,
  },
  {
    value: 'ollama',
    label: 'Ollama (local & free)',
    hint: 'Runs on your machine or host. No API key. Use a JSON-capable model; base URL e.g. http://localhost:11434/v1.',
    defaultModel: 'llama3.1:8b',
    defaultBase: 'http://localhost:11434/v1',
    needsKey: false,
  },
];

export function AiProviderFields({
  initialProvider = 'opencode-go',
  initialBaseUrl = '',
  initialModel = 'deepseek-v4.1-flash',
  hasExistingKey = false,
  compact = false,
}: {
  initialProvider?: AiProvider;
  initialBaseUrl?: string;
  initialModel?: string;
  hasExistingKey?: boolean;
  compact?: boolean;
}) {
  const [provider, setProvider] = useState<AiProvider>(initialProvider);
  const [baseUrl, setBaseUrl] = useState(initialBaseUrl);
  const [model, setModel] = useState(initialModel || 'deepseek-v4.1-flash');
  const meta = PROVIDERS.find((p) => p.value === provider) ?? PROVIDERS[0];

  function changeProvider(next: AiProvider) {
    setProvider(next);
    const nextMeta = PROVIDERS.find((p) => p.value === next) ?? PROVIDERS[0];
    setBaseUrl(nextMeta.value === 'opencode-go' ? '' : nextMeta.defaultBase);
    setModel(nextMeta.defaultModel);
  }

  return (
    <div className="stack">
      <div className="field">
        <label className="label" htmlFor="provider">AI provider</label>
        <select className="select" id="provider" name="provider" value={provider} onChange={(e) => changeProvider(e.target.value as AiProvider)}>
          {PROVIDERS.map((p) => (
            <option key={p.value} value={p.value}>{p.label}</option>
          ))}
        </select>
        <p className="tiny muted mt-8">{meta.hint}</p>
      </div>
      <div className={compact ? 'stack' : 'form-grid'}>
        <div className="field">
          <label className="label" htmlFor="base_url">Base URL {provider === 'opencode-go' ? '(blank = GO_PROXY_URL / localhost:8080)' : ''}</label>
          <input
            className="input"
            id="base_url"
            name="base_url"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder={provider === 'opencode-go' ? 'http://localhost:8080/v1 (or http://go-proxy:8080/v1 in Docker)' : meta.defaultBase}
          />
        </div>
        <div className="field">
          <label className="label" htmlFor="model">Model</label>
          <input className="input" id="model" name="model" value={model} onChange={(e) => setModel(e.target.value)} placeholder={meta.defaultModel} required />
        </div>
        <div className={`field${compact ? '' : ' full'}`}>
          <label className="label" htmlFor="api_key">API key {meta.needsKey ? '' : '(not needed for Ollama)'}</label>
          <input className="input" id="api_key" name="api_key" type="password" autoComplete="off" placeholder={hasExistingKey ? '•••••••• saved — leave blank to keep' : meta.needsKey ? 'Paste your API key (stored encrypted)' : 'Optional'} />
        </div>
      </div>
    </div>
  );
}
