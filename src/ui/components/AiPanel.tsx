/**
 * Panel konwersacji z AI.
 *
 * Każda odpowiedź pokazuje źródło (silnik lokalny albo konkretny model),
 * wynik walidacji liczb względem silnika oraz zweryfikowane eksperymenty
 * z przewidywaniem policzonym przez silnik. Eksperyment da się zastosowac
 * jednym przyciskiem — najlepiej w nowej gałęzi czasu.
 */

import React, { useEffect, useRef, useState } from 'react';
import type { ChatTurn, ValidatedExperiment } from '@core/types';
import { useApp } from '../store';
import { fmtDate, renderInline } from '../format';

function Rich({ text }: { text: string }): React.JSX.Element {
  const lines = text.split('\n');
  return (
    <div className="text">
      {lines.map((line, i) => (
        <div key={i}>
          {renderInline(line).map((part, j) =>
            typeof part === 'string' ? (
              <React.Fragment key={j}>{part}</React.Fragment>
            ) : part.b !== undefined ? (
              <strong key={j}>{part.b}</strong>
            ) : (
              <code key={j}>{part.c}</code>
            )
          )}
          {line === '' ? ' ' : null}
        </div>
      ))}
    </div>
  );
}

function ExperimentCard({ exp }: { exp: ValidatedExperiment }): React.JSX.Element {
  const engine = useApp((s) => s.engine);
  const { setParam, runAction, fork, toast } = useApp.getState();
  const [applied, setApplied] = useState(false);

  const apply = (inNewBranch: boolean) => {
    if (inNewBranch) fork(`Eksperyment: ${exp.title.slice(0, 32)}`);
    for (const c of exp.paramChanges) setParam(c.key, c.value);
    for (const a of exp.actions) runAction(a.id, a.args as Record<string, never>);
    setApplied(true);
    toast('success', `Zastosowano eksperyment „${exp.title}”.`);
  };

  const labelFor = (key: string) => engine.world.params.find((p) => p.key === key)?.label ?? key;
  const actionLabel = (id: string) => engine.world.actions.find((a) => a.id === id)?.label ?? id;

  return (
    <div className="experiment">
      <div className="t">{exp.title}</div>
      {exp.rationale && <div className="r">{exp.rationale}</div>}
      <div className="meta">
        {exp.paramChanges.map((c) => (
          <div key={c.key}>
            {labelFor(c.key)} := {String(c.value)}
          </div>
        ))}
        {exp.actions.map((a, i) => (
          <div key={i}>
            akcja: {actionLabel(a.id)}
            {a.args && Object.keys(a.args).length ? ` (${Object.entries(a.args).map(([k, v]) => `${k}=${String(v)}`).join(', ')})` : ''}
          </div>
        ))}
      </div>
      {exp.reason && <div className="r acc">{exp.reason}</div>}
      {exp.valid ? (
        <div className="row">
          <button className="btn sm primary" disabled={applied} onClick={() => apply(true)} title="Utworzy nowa gałąź, żeby oryginalny przebieg zostal zachowany">
            {applied ? 'Zastosowano' : 'Zastosuj w nowej gałęzi'}
          </button>
          <button className="btn sm" disabled={applied} onClick={() => apply(false)} title="Zmiana w bieżącej gałęzi">
            Tutaj
          </button>
        </div>
      ) : (
        <div className="tiny acc">Odrzucone przez walidator — nie da się wykonac w tym świecie.</div>
      )}
    </div>
  );
}

function Turn({ turn }: { turn: ChatTurn }): React.JSX.Element {
  const v = turn.validation;
  return (
    <div className={`turn ${turn.role}`}>
      <div className="who">
        <span>{turn.role === 'user' ? 'Pytanie' : turn.source ? `AI · ${turn.source}` : 'AI'}</span>
        <span className="dim">{fmtDate(turn.at)}</span>
      </div>
      <Rich text={turn.content} />

      {v && (
        <div className={`validation ${v.ok ? '' : 'bad'}`}>
          {v.ok ? (
            <>Walidacja: zgodnosc z silnikiem potwierdzona ({v.checked} {v.checked === 1 ? 'wartość' : 'wartości'}).</>
          ) : (
            <>
              Walidacja wykryla problemy ({v.checked} sprawdzonych):
              {v.corrections.map((c, i) => (
                <div key={i}>
                  • {c.metric}: model {Number.isFinite(c.claimed) ? c.claimed : '—'} / silnik {c.actual.toPrecision(5)} {c.unit}
                </div>
              ))}
              {v.rejected.map((r, i) => (
                <div key={`r${i}`}>• {r}</div>
              ))}
            </>
          )}
        </div>
      )}

      {turn.experiments?.map((e, i) => (
        <ExperimentCard key={i} exp={e} />
      ))}
    </div>
  );
}

const SUGGESTIONS: Record<string, string[]> = {
  mars: [
    'Dlaczego ciśnienie tlenu spada i jak szybko?',
    'Co się stanie z energią w czasie nocy marsjańskiej?',
    'Jak zamknąć obieg wody, żeby zapas się nie kurczył?',
    'Dlaczego skruber nie usuwa całego dwutlenku węgla?',
    'Jakie parametry zmienić, żeby przetrwać burzę pyłową?',
  ],
  circuits: [
    'Dlaczego napięcie dzieli się właśnie w tej proporcji?',
    'Po jakim czasie kondensator będzie naładowany w 99 %?',
    'Czy prąd za rezystorem jest mniejszy niż przed nim?',
    'Co się stanie, jeśli dołączę drugą żarówkę równolegle?',
    'Jak dobrać rezystancję, żeby uzyskać tłumienie krytyczne?',
  ],
};

export function AiPanel(): React.JSX.Element {
  const conversation = useApp((s) => s.conversation);
  const busy = useApp((s) => s.aiBusy);
  const worldId = useApp((s) => s.engine.world.id);
  const settings = useApp((s) => s.settings);
  const { askAi, clearConversation, setPanel } = useApp.getState();
  const [draft, setDraft] = useState('');
  const logRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [conversation.length, busy]);

  const send = () => {
    const q = draft.trim();
    if (!q || busy) return;
    setDraft('');
    void askAi(q);
  };

  return (
    <div className="chat">
      <div className="chat-log" ref={logRef}>
        {conversation.length === 0 && (
          <div className="prose">
            <h3>Rozmowa o symulacji</h3>
            <p>
              Pytaj o to, co widzisz. Warstwa AI dostaje <strong>rzeczywisty stan silnika</strong>: wartości metryk,
              trendy policzone z historii ramek, listę zdarzeń i prawa fizyczne zapisane w modelu.
            </p>
            <p>
              Każda liczba w odpowiedzi jest porównywana z silnikiem, a każdy proponowany eksperyment jest
              sprawdzany względem dozwolonych parametrów i <strong>faktycznie przeliczany</strong>, żeby
              przewidywany skutek także pochodzil z obliczeń.
            </p>
            <p className="dim">
              Aktywny tryb: {settings.ai.providerId === 'local' ? 'silnik lokalny (bez internetu)' : settings.ai.providerId}.{' '}
              <span style={{ cursor: 'pointer', textDecoration: 'underline' }} onClick={() => setPanel('settings')}>
                Zmień w ustawieniach
              </span>
              .
            </p>
          </div>
        )}
        {conversation.map((t, i) => (
          <Turn key={i} turn={t} />
        ))}
        {busy && (
          <div className="turn">
            <div className="who">
              <span className="spin">Analiza stanu symulacji</span>
            </div>
          </div>
        )}
      </div>

      <div className="composer">
        {conversation.length === 0 && (
          <div className="suggestions">
            {(SUGGESTIONS[worldId] ?? []).map((s) => (
              <button key={s} onClick={() => void askAi(s)}>
                {s}
              </button>
            ))}
          </div>
        )}
        <textarea
          value={draft}
          placeholder="Zadaj pytanie o bieżący stan symulacji... (Ctrl+Enter wysyła)"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              send();
            }
          }}
        />
        <div className="row">
          <button className="btn primary" onClick={send} disabled={busy || !draft.trim()}>
            Wyślij
          </button>
          <button className="btn ghost sm" onClick={clearConversation} disabled={!conversation.length}>
            Wyczyść rozmowę
          </button>
          <span className="spacer" />
          <span className="tiny dim">{conversation.length} wpisów</span>
        </div>
      </div>
    </div>
  );
}
