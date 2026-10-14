/**
 * Warstwa dostawcow AI.
 *
 * PARADOX dziala zawsze — nawet bez internetu i bez zadnego klucza API.
 * Domyslnym dostawca jest wbudowany silnik lokalny (`local`), ktory buduje
 * wyjasnienia z rzeczywistych wynikow symulacji i z bazy wiedzy dziedzinowej.
 *
 * Dostawcy zewnetrzni sa opcjonalni. Wszyscy wymienieni nizej maja darmowy
 * poziom uzytkowania albo dzialaja w calosci lokalnie.
 */

export interface AiMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AiRequest {
  messages: AiMessage[];
  temperature?: number;
  maxTokens?: number;
  /** Zadanie odpowiedzi w formacie JSON. */
  json?: boolean;
  /** Przerwanie po tylu milisekundach. */
  timeoutMs?: number;
}

export interface AiProviderConfig {
  providerId: string;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
}

export interface AiResult {
  text: string;
  model: string;
  provider: string;
}

export interface AiProvider {
  id: string;
  name: string;
  /** Czy wymaga klucza API. */
  needsKey: boolean;
  /** Krotki opis darmowego poziomu. */
  freeNote: string;
  defaultModel: string;
  defaultBaseUrl: string;
  /** Gdzie zdobyc darmowy klucz. */
  signupUrl?: string;
  /** Propozycje darmowych modeli. */
  suggestedModels: string[];
  chat(req: AiRequest, cfg: AiProviderConfig): Promise<AiResult>;
}

export class AiError extends Error {
  constructor(
    message: string,
    public readonly provider: string,
    public readonly status?: number
  ) {
    super(message);
    this.name = 'AiError';
  }
}

const DEFAULT_TIMEOUT = 45_000;

export async function httpJson(
  url: string,
  body: unknown,
  headers: Record<string, string>,
  provider: string,
  timeoutMs = DEFAULT_TIMEOUT
): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const raw = await res.text();
    if (!res.ok) {
      throw new AiError(
        `${provider}: odpowiedz ${res.status} ${res.statusText}. ${raw.slice(0, 300)}`,
        provider,
        res.status
      );
    }
    try {
      return JSON.parse(raw);
    } catch {
      throw new AiError(`${provider}: odpowiedz nie jest poprawnym JSON-em.`, provider);
    }
  } catch (e) {
    if (e instanceof AiError) throw e;
    const msg = (e as Error).name === 'AbortError'
      ? `${provider}: przekroczono limit czasu (${timeoutMs} ms).`
      : `${provider}: ${(e as Error).message}`;
    throw new AiError(msg, provider);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Transport zapytan do dostawcy.
 *
 * W aplikacji desktopowej okno nie wykonuje zapytan sieciowych samo —
 * podstawia tu funkcje, ktora przekazuje zadanie procesowi glownemu.
 * Klucz API nigdy nie opuszcza procesu glownego, a polityka CSP okna
 * moze blokowac wszystkie zewnetrzne hosty.
 */
export type ChatTransport = (req: AiRequest, cfg: AiProviderConfig) => Promise<AiResult>;

let transport: ChatTransport | null = null;

export function setChatTransport(t: ChatTransport | null): void {
  transport = t;
}

/** Jedyne wejscie, przez ktore wolno wywolywac dostawcow. */
export async function chat(req: AiRequest, cfg: AiProviderConfig): Promise<AiResult> {
  if (transport) return transport(req, cfg);
  const provider = getProvider(cfg.providerId);
  if (!provider) throw new AiError(`Nieznany dostawca: ${cfg.providerId}`, cfg.providerId);
  return provider.chat(req, cfg);
}

const registry = new Map<string, AiProvider>();

export function registerProvider(p: AiProvider): void {
  registry.set(p.id, p);
}

export function getProvider(id: string): AiProvider | undefined {
  return registry.get(id);
}

export function listProviders(): AiProvider[] {
  return [...registry.values()];
}
