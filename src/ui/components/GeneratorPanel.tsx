/**
 * Generator misji z tekstu.
 *
 * Pokazuje jawnie, co zostalo rozpoznane w opisie i co walidator poprawil
 * albo odrzucil. Uzytkownik widzi gotowa konfiguracje przed uruchomieniem,
 * wiec generator nie jest czarna skrzynka.
 */

import React, { useState } from 'react';
import type { GenerationResult } from '@ai/generator';
import { generateWithAi } from '@ai/generator';
import { useApp } from '../store';
import { fmtDuration } from '../format';
import { getWorld } from '@core/registry';

const EXAMPLES = [
  'Szescioosobowa zaloga na Marsie, habitat 700 m3, 420 m2 paneli, burza pylowa od 4 sola. Przetrwac 12 soli z tlenem w normie.',
  'Kolonia z duza szklarnia: 180 m2 upraw, 25 kW lamp. Doprowadzic do dodatniego bilansu tlenu i 60 kg biomasy.',
  'Mikropekniecie poszycia i slaba izolacja. Utrzymac cisnienie powyzej 52 kPa przez 8 soli.',
  'Obwod RC: 9 V, rezystor 2200 om, kondensator 220 uF. Zmierzyc czas ladowania do 99 procent.',
  'Szeregowy RLC 12 V, cewka 500 mH, kondensator 47 uF — zbadac rezonans i przeregulowanie.',
  'Dwie zarowki rownolegle na baterii z duza rezystancja wewnetrzna, prad ponizej 3 A.',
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
          Opisz zadanie zwyklym jezykiem. System zamieni opis na konfiguracje scenariusza, ale wylacznie
          w granicach <strong>zatwierdzonych komponentow</strong>: istniejacych parametrow, ich dopuszczalnych
          zakresow, istniejacych metryk i akcji. Wszystko, czego nie da sie odwzorowac, zostanie odrzucone
          i wypisane ponizej.
        </p>
      </div>

      <textarea
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        placeholder="Na przyklad: osmioosobowa zaloga, habitat 800 m3, burza pylowa od 5 sola, przetrwac 15 soli"
        style={{ minHeight: 76, marginBottom: 8 }}
      />
      <div className="row" style={{ marginBottom: 10 }}>
        <select value={hint} onChange={(e) => setHint(e.target.value as 'auto' | 'mars' | 'circuits')} style={{ width: 160 }}>
          <option value="auto">Rozpoznaj swiat sam</option>
          <option value="mars">Kolonia marsjanska</option>
          <option value="circuits">Laboratorium obwodow</option>
        </select>
        <button className="btn primary" onClick={() => void generate()} disabled={busy || !prompt.trim()}>
          {busy ? 'Generowanie...' : 'Zbuduj misje'}
        </button>
        <span className="tiny dim">
          {settings.ai.providerId === 'local' || !settings.ai.allowNetwork ? 'parser lokalny' : settings.ai.providerId}
        </span>
      </div>

      <div className="label" style={{ marginBottom: 4 }}>
        Przyklady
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
            {world.name} · zrodlo: {result.source}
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
          {Object.keys(result.scenario.params).length === 0 && <div className="tiny dim">• wartosci domyslne swiata</div>}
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
                Zaklocenia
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
              Uruchom misje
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
