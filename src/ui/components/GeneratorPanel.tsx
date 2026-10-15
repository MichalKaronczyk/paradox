/**
 * Generator misji z tekstu.
 *
 * Pokazuje jawnie, co zostalo rozpoznane w opisie i co walidator poprawil
 * albo odrzucil. Użytkownik widzi gotowa konfiguracje przed uruchomieniem,
 * więc generator nie jest czarna skrzynka.
 */

import React, { useState } from 'react';
import type { GenerationResult } from '@ai/generator';
import { generateWithAi } from '@ai/generator';
import { useApp } from '../store';
import { fmtDuration } from '../format';
import { getWorld } from '@core/registry';

const EXAMPLES = [
  'Sześcioosobowa załoga na Marsie, habitat 700 m3, 420 m2 paneli, burza pyłowa od 4 sola. Przetrwać 12 soli z tlenem w normie.',
  'Kolonia z duża szklarnia: 180 m2 upraw, 25 kW lamp. Doprowadzić do dodatniego bilansu tlenu i 60 kg biomasy.',
  'Mikropęknięcie poszycia i slaba izolacja. Utrzymać ciśnienie powyżej 52 kPa przez 8 soli.',
  'Obwód RC: 9 V, rezystor 2200 om, kondensator 220 uF. Zmierzyć czas ładowania do 99 procent.',
  'Szeregowy RLC 12 V, cewka 500 mH, kondensator 47 uF — zbadać rezonans i przeregulowanie.',
  'Dwie żarówki równoległe na baterii z duża rezystancja wewnętrzna, prąd poniżej 3 A.',
];

export function GeneratorPanel(): React.JSX.Element {
  const settings = useApp((s) => s.settings);
  const { installScenario, toast } = useApp.getState();
  const [prompt, setPrompt] = useState('');
  const [hint, setHint] = useState<'auto' | 'mars' | 'circuits'>('auto');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<GenerationResult | null>(null);

  const generate = async () => {
    const text = prompt.trim();
    if (!text) return;
    setBusy(true);
    setResult(null);
    try {
      const r = await generateWithAi(text, settings.ai, hint === 'auto' ? undefined : hint);
      setResult(r);
    } catch (e) {
      toast('critical', `Generator zawiodl: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const world = result ? getWorld(result.scenario.worldId) : null;

  return (
    <div className="scroll pad">
      <div className="prose" style={{ marginBottom: 12 }}>
        <h3>Generator misji</h3>
        <p>
          Opisz zadanie zwyklym jezykiem. System zamieni opis na konfiguracje scenariusza, ale wyłącznie
          w granicach <strong>zatwierdzonych komponentów</strong>: istniejacych parametrów, ich dopuszczalnych
          zakresów, istniejacych metryk i akcji. Wszystko, czego nie da się odwzorowac, zostanie odrzucone
          i wypisane poniżej.
        </p>
      </div>

      <textarea
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        placeholder="Na przykład: ośmioosobowa załoga, habitat 800 m3, burza pyłowa od 5 sola, przetrwać 15 soli"
        style={{ minHeight: 76, marginBottom: 8 }}
      />
      <div className="row" style={{ marginBottom: 10 }}>
        <select value={hint} onChange={(e) => setHint(e.target.value as 'auto' | 'mars' | 'circuits')} style={{ width: 160 }}>
          <option value="auto">Rozpoznaj świat sam</option>
          <option value="mars">Kolonia marsjańska</option>
          <option value="circuits">Laboratorium obwodów</option>
        </select>
        <button className="btn primary" onClick={() => void generate()} disabled={busy || !prompt.trim()}>
          {busy ? 'Generowanie...' : 'Zbuduj misję'}
        </button>
        <span className="tiny dim">
          {settings.ai.providerId === 'local' || !settings.ai.allowNetwork ? 'parser lokalny' : settings.ai.providerId}
        </span>
      </div>

      <div className="label" style={{ marginBottom: 4 }}>
        Przykłady
      </div>
      <div className="suggestions" style={{ marginBottom: 14 }}>
        {EXAMPLES.map((e) => (
          <button key={e} onClick={() => setPrompt(e)}>
            {e.length > 76 ? `${e.slice(0, 74)}...` : e}
          </button>
        ))}
      </div>

      {result && world && (
        <div className="card">
          <div className="title">{result.scenario.name}</div>
          <div className="sub">
            {world.name} · źródło: {result.source}
          </div>
          <div className="muted" style={{ margin: '7px 0', fontSize: 11.5 }}>
            {result.scenario.summary}
          </div>

          <div className="label" style={{ marginTop: 8 }}>
            Rozpoznane elementy
          </div>
          {result.recognised.map((r, i) => (
            <div key={i} className="tiny muted">
              • {r}
            </div>
          ))}

          <div className="label" style={{ marginTop: 8 }}>
            Parametry scenariusza
          </div>
          {Object.keys(result.scenario.params).length === 0 && <div className="tiny dim">• wartości domyślne świata</div>}
          {Object.entries(result.scenario.params).map(([k, v]) => {
            const spec = world.params.find((p) => p.key === k);
            return (
              <div key={k} className="kv">
                <span>{spec?.label ?? k}</span>
                <span>
                  {String(v)} {spec?.unit ?? ''}
                </span>
              </div>
            );
          })}

          <div className="label" style={{ marginTop: 8 }}>
            Cele misji
          </div>
          {result.scenario.objectives.map((o) => (
            <div key={o.id} className="tiny muted">
              • {o.label}
            </div>
          ))}

          {!!result.scenario.injections?.length && (
            <>
              <div className="label" style={{ marginTop: 8 }}>
                Zakłócenia
              </div>
              {result.scenario.injections.map((inj, i) => (
                <div key={i} className="tiny muted">
                  • {fmtDuration(world.id, inj.t)} — {inj.label}
                </div>
              ))}
            </>
          )}

          {result.issues.length > 0 && (
            <>
              <div className="label acc" style={{ marginTop: 8 }}>
                Walidator
              </div>
              {result.issues.map((x, i) => (
                <div key={i} className="tiny acc">
                  • {x}
                </div>
              ))}
            </>
          )}

          <div className="acts">
            <button
              className="btn sm primary"
              onClick={() => {
                installScenario(result.scenario, true);
                toast('success', `Misja „${result.scenario.name}” uruchomiona.`);
              }}
            >
              Uruchom misję
            </button>
            <button
              className="btn sm"
              onClick={() => {
                installScenario(result.scenario, false);
                toast('info', 'Misja dodana do listy scenariuszy.');
              }}
            >
              Dodaj do listy
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
