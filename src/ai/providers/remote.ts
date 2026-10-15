/**
 * Dostawcy zewnetrzni — wszyscy z darmowym poziomem użytkowania.
 *
 * Czterech z nich korzysta z protokolu zgodnego z OpenAI (`/chat/completions`),
 * Google Gemini ma własny format, a Ollama działa w całości na komputerze
 * użytkownika i nie wymaga żadnego klucza.
 *
 * Żadna z tych integracji nie jest wymagana do działania PARADOX — brak
 * klucza oznacza po prostu prace w trybie lokalnym.
 */

import { AiError, httpJson, registerProvider, type AiProvider, type AiRequest, type AiProviderConfig, type AiResult } from '../provider';

function openAiCompatible(opts: {
  id: string;
  name: string;
  baseUrl: string;
  defaultModel: string;
  suggestedModels: string[];
  needsKey: boolean;
  freeNote: string;
  signupUrl?: string;
  extraHeaders?: Record<string, string>;
}): AiProvider {
  return {
    id: opts.id,
    name: opts.name,
    needsKey: opts.needsKey,
    freeNote: opts.freeNote,
    defaultModel: opts.defaultModel,
    defaultBaseUrl: opts.baseUrl,
    signupUrl: opts.signupUrl,
    suggestedModels: opts.suggestedModels,
    async chat(req: AiRequest, cfg: AiProviderConfig): Promise<AiResult> {
      if (opts.needsKey && !cfg.apiKey) {
        throw new AiError(`${opts.name}: brak klucza API.`, opts.id);
      }
      const base = (cfg.baseUrl || opts.baseUrl).replace(/\/+$/, '');
      const model = cfg.model || opts.defaultModel;
      const headers: Record<string, string> = { ...(opts.extraHeaders ?? {}) };
      if (cfg.apiKey) headers.authorization = `Bearer ${cfg.apiKey}`;
      const body: Record<string, unknown> = {
        model,
        messages: req.messages,
        temperature: req.temperature ?? 0.2,
        max_tokens: req.maxTokens ?? 1600,
        stream: false,
      };
      if (req.json) body.response_format = { type: 'json_object' };
      const data = await httpJson(`${base}/chat/completions`, body, headers, opts.id, req.timeoutMs);
      const text = data?.choices?.[0]?.message?.content;
      if (typeof text !== 'string') {
        throw new AiError(`${opts.name}: odpowiedź nie zawiera tresci.`, opts.id);
      }
      return { text, model, provider: opts.id };
    },
  };
}

export const groqProvider = openAiCompatible({
  id: 'groq',
  name: 'Groq',
  baseUrl: 'https://api.groq.com/openai/v1',
  defaultModel: 'llama-3.3-70b-versatile',
  suggestedModels: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'mixtral-8x7b-32768'],
  needsKey: true,
  freeNote: 'Darmowy poziom z limitem zapytan na minute. Klucz zakladany w kilka sekund.',
  signupUrl: 'https://console.groq.com/keys',
});

export const openRouterProvider = openAiCompatible({
  id: 'openrouter',
  name: 'OpenRouter',
  baseUrl: 'https://openrouter.ai/api/v1',
  defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
  suggestedModels: [
    'meta-llama/llama-3.3-70b-instruct:free',
    'google/gemma-2-9b-it:free',
    'mistralai/mistral-7b-instruct:free',
  ],
  needsKey: true,
  freeNote: 'Modele z końcówka ":free" są bezpłatne. Wymagany darmowy klucz.',
  signupUrl: 'https://openrouter.ai/keys',
  extraHeaders: { 'x-title': 'PARADOX Reality Engine' },
});

export const ollamaProvider = openAiCompatible({
  id: 'ollama',
  name: 'Ollama (lokalnie)',
  baseUrl: 'http://127.0.0.1:11434/v1',
  defaultModel: 'llama3.2',
  suggestedModels: ['llama3.2', 'qwen2.5:7b', 'mistral'],
  needsKey: false,
  freeNote: 'Model działa na komputerze użytkownika. Bez klucza, bez internetu, bez limitów.',
  signupUrl: 'https://ollama.com/download',
});

export const customOpenAiProvider = openAiCompatible({
  id: 'custom',
  name: 'Własny serwer zgodny z OpenAI',
  baseUrl: 'http://127.0.0.1:1234/v1',
  defaultModel: 'local-model',
  suggestedModels: ['local-model'],
  needsKey: false,
  freeNote: 'LM Studio, llama.cpp, vLLM i podobne. Podaj adres bazowy serwera.',
});

export const geminiProvider: AiProvider = {
  id: 'gemini',
  name: 'Google Gemini',
  needsKey: true,
  freeNote: 'Darmowy poziom Google AI Studio z dziennym limitem zapytan.',
  defaultModel: 'gemini-2.0-flash',
  defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
  signupUrl: 'https://aistudio.google.com/apikey',
  suggestedModels: ['gemini-2.0-flash', 'gemini-2.0-flash-lite', 'gemini-1.5-flash'],
  async chat(req, cfg) {
    if (!cfg.apiKey) throw new AiError('Gemini: brak klucza API.', 'gemini');
    const base = (cfg.baseUrl || this.defaultBaseUrl).replace(/\/+$/, '');
    const model = cfg.model || this.defaultModel;
    const system = req.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
    const contents = req.messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
    const body: Record<string, unknown> = {
      contents,
      generationConfig: {
        temperature: req.temperature ?? 0.2,
        maxOutputTokens: req.maxTokens ?? 1600,
        ...(req.json ? { responseMimeType: 'application/json' } : {}),
      },
    };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    const data = await httpJson(
      `${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`,
      body,
      {},
      'gemini',
      req.timeoutMs
    );
    const text = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('');
    if (typeof text !== 'string' || !text) {
      throw new AiError('Gemini: pusta odpowiedź modelu.', 'gemini');
    }
    return { text, model, provider: 'gemini' };
  },
};

export function registerRemoteProviders(): void {
  registerProvider(groqProvider);
  registerProvider(openRouterProvider);
  registerProvider(geminiProvider);
  registerProvider(ollamaProvider);
  registerProvider(customOpenAiProvider);
}
