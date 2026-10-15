/**
 * Orkiestrator warstwy AI.
 *
 * Laczy: kontekst z silnika -> dostawca (lokalny albo zewnetrzny) ->
 * walidacja odpowiedzi -> przeliczenie proponowanych eksperymentów.
 *
 * Gwarancja: jeśli dostawca zewnetrzny jest niedostępny, zwraca błąd albo
 * odpowiada niepoprawnym formatem, system automatycznie przechodzi na
 * silnik lokalny i wyraznie to oznacza. Aplikacja nigdy nie zostaje
 * bez odpowiedzi.
 */

import type { SimulationEngine } from '@core/engine';
import type { ChatTurn, SimEvent } from '@core/types';
import { buildContext, contextToPrompt } from './context';
import { localAnswer, localExplainEvent, localMirrorComment } from './local';
import { chat as providerChat, getProvider, listProviders, type AiMessage, type AiProviderConfig } from './provider';
import { registerRemoteProviders } from './providers/remote';
import { parseAiJson, validateResponse, type RawAiResponse, type ValidatedResponse } from './validator';

registerRemoteProviders();

export const LOCAL_PROVIDER_ID = 'local';

export interface TutorSettings {
  providerId: string;
  apiKey: string;
  model: string;
  baseUrl: string;
  temperature: number;
  /** Czy wolno wychodzic do sieci. */
  allowNetwork: boolean;
}

export const DEFAULT_SETTINGS: TutorSettings = {
  providerId: LOCAL_PROVIDER_ID,
  apiKey: '',
  model: '',
  baseUrl: '',
  temperature: 0.2,
  allowNetwork: false,
};

export interface ProviderInfo {
  id: string;
  name: string;
  needsKey: boolean;
  freeNote: string;
  defaultModel: string;
  defaultBaseUrl: string;
  signupUrl?: string;
  suggestedModels: string[];
  local: boolean;
}

export function availableProviders(): ProviderInfo[] {
  return [
    {
      id: LOCAL_PROVIDER_ID,
      name: 'Silnik lokalny PARADOX',
      needsKey: false,
      freeNote: 'Wbudowany analizator stanu symulacji. Działa bez internetu, bez klucza i bez limitów.',
      defaultModel: 'paradox-local',
      defaultBaseUrl: '',
      suggestedModels: ['paradox-local'],
      local: true,
    },
    ...listProviders().map((p) => ({
      id: p.id,
      name: p.name,
      needsKey: p.needsKey,
      freeNote: p.freeNote,
      defaultModel: p.defaultModel,
      defaultBaseUrl: p.defaultBaseUrl,
      signupUrl: p.signupUrl,
      suggestedModels: p.suggestedModels,
      local: p.id === 'ollama' || p.id === 'custom',
    })),
  ];
}

const SYSTEM_PROMPT = `Jesteś modułem wyjaśniającym w aplikacji edukacyjnej PARADOX.

ZASADY BEZWZGLEDNE:
1. Nie wolno Ci podawac żadnych liczb z pamięci ani szacowac ich samodzielnie.
   Wszystkie wartości liczbowe pochodza z silnika symulacji i są podane w kontekście.
   Jeśli chcesz podac wartość metryki w tekscie, wstaw znacznik {{klucz_metryki}} —
   zostanie on zamieniony na rzeczywista wartość z silnika.
2. Każda wartość, na która się powolujesz, wymień także w polu "citations".
   Odpowiedzi są automatycznie porównywane z silnikiem; rozbieznosc zostanie
   pokazana użytkownikowi jako błąd modelu.
3. Eksperymenty możesz proponować wyłącznie przy uzyciu parametrów i akcji
   wymienionych w kontekście, z zachowaniem podanych zakresów. Wszystko inne
   zostanie odrzucone przez walidator.
4. Wyjaśniaj mechanizm: wskaz prawo fizyczne z sekcji "PRAWA ZAIMPLEMENTOWANE W SILNIKU"
   i pokaż łańcuch przyczynowy. Nie powtarzaj samych liczb.
5. Odpowiadaj po polsku, rzeczowo i zwiezle. Bez emotikon i bez pustych uprzejmosci.

FORMAT ODPOWIEDZI — wyłącznie poprawny JSON o strukturze:
{
  "answer": "tekst wyjaśnienia w formacie Markdown, może zawierac znaczniki {{metryka}}",
  "citations": [{"metric": "klucz_metryki", "value": 12.34}],
  "experiments": [
    {
      "title": "krotka nazwa",
      "rationale": "dlaczego warto to sprawdzić",
      "focusMetric": "klucz_metryki",
      "paramChanges": [{"key": "klucz_parametru", "value": 123}],
      "actions": [{"id": "id_akcji", "args": {"nazwa": 1}}]
    }
  ],
  "misconceptionId": "id_osi_błędu_poznawczego_albo_pominiete"
}`;

export interface AskResult {
  turn: ChatTurn;
  validated: ValidatedResponse;
  /** Czy nastapilo awaryjne przejscie na silnik lokalny. */
  fellBack: boolean;
  fallbackReason?: string;
}

async function callProvider(
  settings: TutorSettings,
  messages: AiMessage[]
): Promise<{ text: string; model: string }> {
  const provider = getProvider(settings.providerId);
  if (!provider) throw new Error(`Nieznany dostawca: ${settings.providerId}`);
  const cfg: AiProviderConfig = {
    providerId: settings.providerId,
    apiKey: settings.apiKey || undefined,
    model: settings.model || undefined,
    baseUrl: settings.baseUrl || undefined,
  };
  const res = await providerChat(
    { messages, temperature: settings.temperature, json: true, maxTokens: 1800 },
    cfg
  );
  return { text: res.text, model: res.model };
}

function toTurn(
  engine: SimulationEngine,
  raw: RawAiResponse,
  source: string,
  now: string
): { turn: ChatTurn; validated: ValidatedResponse } {
  const validated = validateResponse(engine, raw);
  return {
    validated,
    turn: {
      role: 'assistant',
      content: validated.text,
      at: now,
      source,
      validation: validated.validation,
      experiments: validated.experiments,
    },
  };
}

/** Glowne wejscie: pytanie uzytkownika o biezacy stan symulacji. */
export async function ask(
  engine: SimulationEngine,
  question: string,
  settings: TutorSettings,
  history: ChatTurn[] = []
): Promise<AskResult> {
  const now = new Date().toISOString();
  const useLocal =
    settings.providerId === LOCAL_PROVIDER_ID ||
    (!settings.allowNetwork && settings.providerId !== 'ollama' && settings.providerId !== 'custom');

  if (useLocal) {
    const raw = localAnswer(engine, question);
    const { turn, validated } = toTurn(engine, raw, 'local', now);
    return { turn, validated, fellBack: settings.providerId !== LOCAL_PROVIDER_ID,
      fallbackReason: settings.providerId !== LOCAL_PROVIDER_ID ? 'Dostęp do sieci jest wyłączony w ustawieniach.' : undefined };
  }

  const ctx = buildContext(engine);
  const messages: AiMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'system', content: contextToPrompt(ctx) },
    ...history.slice(-6).map((h) => ({ role: h.role === 'system' ? ('user' as const) : h.role, content: h.content })),
    { role: 'user', content: question },
  ];

  try {
    const { text, model } = await callProvider(settings, messages);
    const parsed = parseAiJson(text);
    if (!parsed) {
      // Model odpowiedzial tekstem zamiast JSON-em — przyjmujemy tresc,
      // ale bez cytowań i bez eksperymentów (nie ma czego walidowac).
      const { turn, validated } = toTurn(
        engine,
        { answer: text, citations: [], experiments: [] },
        `${settings.providerId}:${model}`,
        now
      );
      turn.validation = {
        ...(turn.validation ?? { ok: false, checked: 0, corrections: [], rejected: [] }),
        rejected: [
          ...(turn.validation?.rejected ?? []),
          'Model nie zwrocil poprawnego JSON-a — odpowiedź przyjeta jako zwykły tekst, bez zweryfikowanych liczb i eksperymentów.',
        ],
        ok: false,
      };
      return { turn, validated, fellBack: false };
    }
    const { turn, validated } = toTurn(engine, parsed, `${settings.providerId}:${model}`, now);
    return { turn, validated, fellBack: false };
  } catch (err) {
    const reason = (err as Error).message;
    const raw = localAnswer(engine, question);
    raw.answer = `_Dostawca "${settings.providerId}" jest niedostępny — odpowiedź wygenerowana przez silnik lokalny._\n\n${raw.answer}`;
    const { turn, validated } = toTurn(engine, raw, 'local (awaryjnie)', now);
    return { turn, validated, fellBack: true, fallbackReason: reason };
  }
}

/** Wyjasnienie zdarzenia z osi czasu. */
export async function explainEvent(
  engine: SimulationEngine,
  event: SimEvent,
  settings: TutorSettings
): Promise<AskResult> {
  const question =
    `Wyjaśnij zdarzenie "${event.message}" (kod ${event.code}). ` +
    `Co doprowadzilo do tego stanu i jak można go było uniknac?`;
  if (settings.providerId === LOCAL_PROVIDER_ID || !settings.allowNetwork) {
    const raw = localExplainEvent(engine, event);
    const now = new Date().toISOString();
    const { turn, validated } = toTurn(engine, raw, 'local', now);
    return { turn, validated, fellBack: false };
  }
  return ask(engine, question, settings);
}

/** Komentarz do wyniku porownania w Misconception Mirror. */
export async function commentMirror(
  engine: SimulationEngine,
  axisId: string,
  verdict: string[],
  settings: TutorSettings
): Promise<AskResult> {
  const now = new Date().toISOString();
  if (settings.providerId === LOCAL_PROVIDER_ID || !settings.allowNetwork) {
    const raw = localMirrorComment(engine, axisId, verdict);
    const { turn, validated } = toTurn(engine, raw, 'local', now);
    return { turn, validated, fellBack: false };
  }
  const axis = engine.world.misconceptions.find((m) => m.id === axisId);
  const question =
    `Porównanie modelu poprawnego z modelem hipotezy "${axis?.claim ?? axisId}" dało nastepujacy wynik liczbowy:\n` +
    verdict.map((v) => `- ${v}`).join('\n') +
    `\n\nWyjasnij uczniowi, dlaczego te modele się rozjechaly i jak zapamietac poprawna zasade. ` +
    `Nie podawaj własnych liczb — korzystaj ze znaczników {{metryka}}.`;
  return ask(engine, question, settings);
}

/** Test polaczenia z dostawca — uzywany przez panel ustawien. */
export async function testProvider(settings: TutorSettings): Promise<{ ok: boolean; message: string }> {
  if (settings.providerId === LOCAL_PROVIDER_ID) {
    return { ok: true, message: 'Silnik lokalny jest zawsze dostępny.' };
  }
  try {
    const { model } = await callProvider(settings, [
      { role: 'system', content: 'Odpowiadaj wyłącznie poprawnym JSON-em.' },
      { role: 'user', content: 'Zwroc dokładnie: {"answer":"ok"}' },
    ]);
    return { ok: true, message: `Połączenie działa. Model: ${model}.` };
  } catch (err) {
    return { ok: false, message: (err as Error).message };
  }
}
