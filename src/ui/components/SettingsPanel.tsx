/**
 * Ustawienia warstwy AI.
 *
 * Domyślnie aplikacja nie wychodzi do sieci. Użytkownik może wlaczyc
 * dostawcę zewnętrznego — wszyscy wymienieni mają darmowy poziom
 * użytkowania albo działają w całości lokalnie.
 */

import React, { useState } from 'react';
import { availableProviders, testProvider } from '@ai/tutor';
import { useApp } from '../store';

export function SettingsPanel(): React.JSX.Element {
  const settings = useApp((s) => s.settings);
  const { updateSettings, toast } = useApp.getState();
  const providers = availableProviders();
  const current = providers.find((p) => p.id === settings.ai.providerId) ?? providers[0];
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  const setAi = (patch: Partial<typeof settings.ai>) => void updateSettings({ ai: { ...settings.ai, ...patch } });

  const runTest = async () => {
    setTesting(true);
    setTestResult(null);
    const r = await testProvider(settings.ai);
    setTestResult(r.message);
    setTesting(false);
    toast(r.ok ? 'success' : 'warning', r.message);
  };

  return (
    <div className="scroll pad">
      <div className="prose" style={{ marginBottom: 14 }}>
        <h3>Warstwa AI</h3>
        <p>
          Silnik symulacji nie korzysta z AI do żadnych obliczeń. Model językowy sluzy wyłącznie do wyjasniania
          wyników i proponowania eksperymentów, a <strong>każda jego odpowiedź jest walidowana</strong> względem
          liczb z silnika.
        </p>
        <p>
          Tryb domyślny — <strong>silnik lokalny</strong> — działa bez internetu i bez klucza. Pozostali dostawcy
          są opcjonalni.
        </p>
      </div>

      <div className="label" style={{ marginBottom: 5 }}>
        Dostawca
      </div>
      <select value={settings.ai.providerId} onChange={(e) => setAi({ providerId: e.target.value, model: '', baseUrl: '' })}>
        {providers.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
            {p.local ? ' — lokalnie' : ''}
          </option>
        ))}
      </select>
      <div className="help" style={{ marginBottom: 12 }}>
        {current.freeNote}
      </div>

      {current.id !== 'local' && (
        <>
          <label className="toggle" style={{ marginBottom: 12 }}>
            <input
              type="checkbox"
              checked={settings.ai.allowNetwork}
              onChange={(e) => setAi({ allowNetwork: e.target.checked })}
            />
            <span>Zezwol na wywolania dostawcy</span>
          </label>
          {!settings.ai.allowNetwork && (
            <div className="help acc" style={{ marginBottom: 12 }}>
              Wywolania są wyłączone — aplikacja korzysta z silnika lokalnego i wyraznie to oznacza w każdej odpowiedzi.
            </div>
          )}

          {current.needsKey && (
            <>
              <div className="label" style={{ marginBottom: 4 }}>
                Klucz API
              </div>
              <input
                type="password"
                value={settings.ai.apiKey}
                onChange={(e) => setAi({ apiKey: e.target.value })}
                placeholder="wklej klucz"
                autoComplete="off"
              />
              <div className="help" style={{ marginBottom: 12 }}>
                Klucz jest przechowywany lokalnie w pliku ustawień aplikacji i nigdy nie trafia do okna przeglądarki —
                zapytania wychodza z procesu glownego.
                {current.signupUrl && (
                  <>
                    {' '}
                    Darmowy klucz: <span className="mono">{current.signupUrl}</span>
                  </>
                )}
              </div>
            </>
          )}

          <div className="label" style={{ marginBottom: 4 }}>
            Model
          </div>
          <input
            type="text"
            value={settings.ai.model}
            onChange={(e) => setAi({ model: e.target.value })}
            placeholder={current.defaultModel}
          />
          <div className="suggestions" style={{ marginTop: 5, marginBottom: 12 }}>
            {current.suggestedModels.map((m) => (
              <button key={m} onClick={() => setAi({ model: m })}>
                {m}
              </button>
            ))}
          </div>

          <div className="label" style={{ marginBottom: 4 }}>
            Adres bazowy
          </div>
          <input
            type="text"
            value={settings.ai.baseUrl}
            onChange={(e) => setAi({ baseUrl: e.target.value })}
            placeholder={current.defaultBaseUrl}
          />
          <div className="help" style={{ marginBottom: 12 }}>
            Pozostaw puste, aby uzyc adresu domyślnego.
          </div>

          <div className="param">
            <div className="row">
              <span className="name">Temperatura</span>
              <span className="value">{settings.ai.temperature.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.ai.temperature}
              onChange={(e) => setAi({ temperature: Number(e.target.value) })}
            />
            <div className="help">Niskie wartości dajea bardziej przewidywalne wyjaśnienia.</div>
          </div>

          <button className="btn" onClick={() => void runTest()} disabled={testing}>
            {testing ? 'Sprawdzanie...' : 'Sprawdź połączenie'}
          </button>
          {testResult && (
            <div className="help" style={{ marginTop: 7 }}>
              {testResult}
            </div>
          )}
        </>
      )}

      <div className="prose" style={{ marginTop: 20 }}>
        <h3>Zachowanie przy braku dostawcy</h3>
        <p>
          Jeśli dostawca zwroci błąd, przekroczy limit czasu albo odpowie w niepoprawnym formacie, PARADOX
          automatycznie przechodzi na silnik lokalny i zapisuje to w rozmowie. Nie ma stanu, w którym aplikacja
          przestaje dzialac z powodu niedostepnosci zewnętrznego API.
        </p>
      </div>
    </div>
  );
}
