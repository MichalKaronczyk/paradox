/**
 * Kolumna lewa: cele misji, parametry sterowalne i akcje.
 *
 * Parametry są grupowane zgodnie z deklaracja `ParamSpec.group`, więc nowy
 * świat dostaje czytelny panel bez pisania ani jednej linii interfejsu.
 */

import React, { useMemo, useState } from 'react';
import type { ActionSpec, ParamSpec, ParamValue } from '@core/types';
import { useApp } from '../store';
import { fmt, fmtDuration } from '../format';

function Section({
  title,
  children,
  defaultOpen = true,
  note,
}: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
  note?: string;
}): React.JSX.Element {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="section">
      <header onClick={() => setOpen(!open)}>
        <span className="chev">{open ? '−' : '+'}</span>
        <span>{title}</span>
        {note && (
          <>
            <span className="spacer" />
            <span className="mono" style={{ textTransform: 'none', letterSpacing: 0 }}>
              {note}
            </span>
          </>
        )}
      </header>
      {open && <div className="content">{children}</div>}
    </div>
  );
}

function ParamControl({ spec }: { spec: ParamSpec }): React.JSX.Element {
  const value = useApp((s) => s.engine.params[spec.key]);
  const setParam = useApp((s) => s.setParam);
  const [showHelp, setShowHelp] = useState(false);

  const display = (): string => {
    if (typeof value === 'boolean') return value ? 'tak' : 'nie';
    if (typeof value === 'number') {
      const step = spec.step ?? 1;
      const prec = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3;
      return `${fmt(value, prec)}${spec.unit ? ` ${spec.unit}` : ''}`;
    }
    const opt = spec.options?.find((o) => String(o.value) === String(value));
    return opt?.label ?? String(value);
  };

  return (
    <div className="param">
      <div className="row">
        <span className="name" onClick={() => setShowHelp(!showHelp)} style={{ cursor: 'help' }} title="Kliknij, aby pokazać wyjaśnienie">
          {spec.label}
        </span>
        <span className="value">{display()}</span>
      </div>

      {spec.kind === 'boolean' && (
        <label className="toggle">
          <input type="checkbox" checked={value === true} onChange={(e) => setParam(spec.key, e.target.checked)} />
          <span className="tiny muted">{value === true ? 'włączone' : 'wyłączone'}</span>
        </label>
      )}

      {spec.kind === 'enum' && (
        <select value={String(value)} onChange={(e) => setParam(spec.key, e.target.value)}>
          {spec.options?.map((o) => (
            <option key={String(o.value)} value={String(o.value)}>
              {o.label}
            </option>
          ))}
        </select>
      )}

      {(spec.kind === 'number' || spec.kind === 'integer') && (
        <div className="row">
          <input
            type="range"
            min={spec.min ?? 0}
            max={spec.max ?? 100}
            step={spec.step ?? (spec.kind === 'integer' ? 1 : 0.01)}
            value={typeof value === 'number' ? value : 0}
            onChange={(e) => setParam(spec.key, Number(e.target.value))}
          />
          <input
            type="number"
            min={spec.min}
            max={spec.max}
            step={spec.step}
            value={typeof value === 'number' ? value : 0}
            onChange={(e) => setParam(spec.key, Number(e.target.value))}
            style={{ width: 78, flex: 'none' }}
          />
        </div>
      )}

      {showHelp && <div className="help">{spec.help}</div>}
    </div>
  );
}

function ActionButton({ spec }: { spec: ActionSpec }): React.JSX.Element {
  const runAction = useApp((s) => s.runAction);
  const [open, setOpen] = useState(false);
  const [args, setArgs] = useState<Record<string, ParamValue>>(() => {
    const init: Record<string, ParamValue> = {};
    for (const a of spec.args ?? []) {
      init[a.key] = a.kind === 'boolean' ? false : a.kind === 'enum' ? String(a.options?.[0]?.value ?? '') : (a.min ?? 0);
    }
    return init;
  });

  if (!spec.args?.length) {
    return (
      <button className="btn sm" style={{ marginRight: 5, marginBottom: 5 }} onClick={() => runAction(spec.id)} title={spec.description}>
        {spec.label}
      </button>
    );
  }

  return (
    <div style={{ marginBottom: 6 }}>
      <button className="btn sm" onClick={() => setOpen(!open)} title={spec.description}>
        {spec.label} {open ? '−' : '+'}
      </button>
      {open && (
        <div style={{ marginTop: 5, paddingLeft: 7, borderLeft: '1px solid var(--line)' }}>
          <div className="help" style={{ marginBottom: 6 }}>
            {spec.description}
          </div>
          {spec.args.map((a) => (
            <div key={a.key} className="param">
              <div className="row">
                <span className="name tiny">{a.label}</span>
                <span className="value">
                  {String(args[a.key])}
                  {a.unit ? ` ${a.unit}` : ''}
                </span>
              </div>
              {a.kind === 'enum' ? (
                <select value={String(args[a.key])} onChange={(e) => setArgs({ ...args, [a.key]: e.target.value })}>
                  {a.options?.map((o) => (
                    <option key={String(o.value)} value={String(o.value)}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : a.kind === 'boolean' ? (
                <input type="checkbox" checked={args[a.key] === true} onChange={(e) => setArgs({ ...args, [a.key]: e.target.checked })} />
              ) : (
                <input
                  type="range"
                  min={a.min ?? 0}
                  max={a.max ?? 100}
                  step={a.step ?? 1}
                  value={Number(args[a.key] ?? 0)}
                  onChange={(e) => setArgs({ ...args, [a.key]: Number(e.target.value) })}
                />
              )}
            </div>
          ))}
          <button
            className="btn sm primary"
            onClick={() => {
              const numeric: Record<string, ParamValue> = {};
              for (const a of spec.args ?? []) {
                const v = args[a.key];
                numeric[a.key] = a.kind === 'number' || a.kind === 'integer' ? Number(v) : v;
              }
              runAction(spec.id, numeric);
              setOpen(false);
            }}
          >
            Wykonaj
          </button>
        </div>
      )}
    </div>
  );
}

function Objectives(): React.JSX.Element {
  const engine = useApp((s) => s.engine);
  const tick = useApp((s) => s.tick);
  void tick;
  const objectives = engine.objectives();
  if (!objectives.length) return <div className="empty">Scenariusz nie definiuje celow.</div>;
  const done = objectives.filter((o) => o.achieved).length;
  return (
    <>
      <div className="tiny dim" style={{ marginBottom: 6 }}>
        Osiągnięte: {done} z {objectives.length}
      </div>
      {objectives.map((o) => {
        const spec = engine.world.metrics.find((m) => m.key === o.spec.metric);
        const cls = o.achieved ? 'done' : o.met ? 'now' : '';
        return (
          <div key={o.spec.id} className={`objective ${cls}`} title={spec?.description}>
            <span className="mark">{o.achieved ? '[x]' : o.met ? '[~]' : '[ ]'}</span>
            <span>
              {o.spec.label}
              {o.spec.holdFor && !o.achieved ? (
                <span className="dim tiny">
                  {' '}
                  — utrzymane {fmtDuration(engine.world.id, o.heldFor)} z {fmtDuration(engine.world.id, o.spec.holdFor)}
                </span>
              ) : null}
            </span>
            <span className="v">
              {fmt(o.value, spec?.precision ?? 2)} {spec?.unit}
            </span>
          </div>
        );
      })}
    </>
  );
}

export function LeftPanel(): React.JSX.Element {
  const engine = useApp((s) => s.engine);
  const tick = useApp((s) => s.tick);
  void tick;

  const groups = useMemo(() => {
    const map = new Map<string, ParamSpec[]>();
    for (const p of engine.world.params) {
      const list = map.get(p.group) ?? [];
      list.push(p);
      map.set(p.group, list);
    }
    return [...map.entries()];
  }, [engine.world.id]);

  const actionGroups = useMemo(() => {
    const map = new Map<string, ActionSpec[]>();
    for (const a of engine.world.actions) {
      const list = map.get(a.group) ?? [];
      list.push(a);
      map.set(a.group, list);
    }
    return [...map.entries()];
  }, [engine.world.id]);

  return (
    <div className="col left">
      <div className="scroll">
        <Section title="Cele misji" note={`${engine.objectives().filter((o) => o.achieved).length}/${engine.objectives().length}`}>
          <Objectives />
        </Section>

        <Section title="Scenariusz" defaultOpen={false}>
          <div className="tiny muted" style={{ lineHeight: 1.5 }}>
            {engine.scenario.summary}
          </div>
          {engine.scenario.sourcePrompt && (
            <div className="tiny dim" style={{ marginTop: 7 }}>
              Zapytanie źródłowe: „{engine.scenario.sourcePrompt}”
            </div>
          )}
          {!!engine.scenario.injections?.length && (
            <div style={{ marginTop: 8 }}>
              <div className="label" style={{ marginBottom: 3 }}>
                Zaplanowane zakłócenia
              </div>
              {engine.scenario.injections.map((inj, i) => (
                <div key={i} className="tiny muted">
                  {fmtDuration(engine.world.id, inj.t)} — {inj.label}
                </div>
              ))}
            </div>
          )}
        </Section>

        {groups.map(([group, specs]) => (
          <Section key={group} title={group} defaultOpen={group !== 'Limity' && group !== 'Lokalizacja'}>
            {specs.map((s) => (
              <ParamControl key={s.key} spec={s} />
            ))}
          </Section>
        ))}

        {actionGroups.map(([group, specs]) => (
          <Section key={group} title={`Akcje — ${group}`} defaultOpen={group === 'Operacje' || group === 'Obsluga'}>
            <div className="row wrap">
              {specs.filter((s) => !s.args?.length).map((s) => (
                <ActionButton key={s.id} spec={s} />
              ))}
            </div>
            {specs.filter((s) => s.args?.length).map((s) => (
              <ActionButton key={s.id} spec={s} />
            ))}
          </Section>
        ))}
      </div>
    </div>
  );
}
