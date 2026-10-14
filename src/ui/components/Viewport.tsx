/**
 * Okno wizualizacji 3D.
 *
 * Renderer jest tworzony raz na swiat i odswiezany w petli animacji,
 * niezaleznie od przerysowan Reacta. Dane bierze wprost z silnika,
 * zeby obraz nie opoznial sie wzgledem symulacji.
 */

import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../store';
import { createMarsView } from '../render3d/marsView';
import { createCircuitView } from '../render3d/circuitView';
import type { WorldRenderer } from '../render3d/types';

function makeRenderer(worldId: string, host: HTMLElement): WorldRenderer {
  switch (worldId) {
    case 'circuits':
      return createCircuitView(host);
    case 'mars':
    default:
      return createMarsView(host);
  }
}

export function Viewport(): React.JSX.Element {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const worldId = useApp((s) => s.engine.world.id);
  const [failure, setFailure] = useState<string | null>(null);
  const [overlay, setOverlay] = useState<{ big: string; lines: string[] }>({ big: '', lines: [] });
  const [legend, setLegend] = useState<string[]>([]);
  const [hint, setHint] = useState('');
  const [alarms, setAlarms] = useState<string[]>([]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: WorldRenderer;
    try {
      renderer = makeRenderer(worldId, host);
    } catch (e) {
      setFailure(
        `Nie udalo sie uruchomic widoku 3D: ${(e as Error).message}. ` +
          `Pozostale funkcje aplikacji dzialaja normalnie — dane sa dostepne na wykresach i w panelu metryk.`
      );
      return;
    }
    setFailure(null);
    setHint(renderer.hint);

    const observer = new ResizeObserver(() => {
      renderer.resize(host.clientWidth, host.clientHeight);
    });
    observer.observe(host);
    renderer.resize(host.clientWidth, host.clientHeight);

    let raf = 0;
    const start = performance.now();
    let lastHud = 0;
    let lastFrameTime = start;

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const store = useApp.getState();
      const dtReal = Math.min(0.25, (now - lastFrameTime) / 1000);
      lastFrameTime = now;
      store.advanceRealtime(dtReal);

      const engine = store.engine;
      if (engine.world.id !== worldId) return;
      const frame = engine.timeline.currentFrame;
      const ctx = {
        state: frame.state,
        observables: frame.observables,
        params: engine.params,
        elapsed: (now - start) / 1000,
      };
      try {
        renderer.update(ctx);
      } catch (e) {
        cancelAnimationFrame(raf);
        setFailure(`Blad renderowania: ${(e as Error).message}`);
        return;
      }
      if (now - lastHud > 120) {
        lastHud = now;
        setOverlay(renderer.overlay(ctx));
        setLegend(renderer.legend(ctx));
        const active = engine.world.events
          .map((r) => r.test(frame.observables, frame.state))
          .filter((x): x is string => !!x);
        setAlarms(active.slice(0, 3));
      }
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      renderer.dispose();
    };
  }, [worldId]);

  return (
    <div className="viewport" ref={hostRef}>
      {failure ? (
        <div className="pad" style={{ maxWidth: 520 }}>
          <div className="label">Widok 3D niedostepny</div>
          <p className="muted" style={{ marginTop: 8 }}>
            {failure}
          </p>
        </div>
      ) : (
        <>
          <div className="vp-overlay">
            <div className="big mono">{overlay.big}</div>
            {overlay.lines.map((l, i) => (
              <div key={i}>{l}</div>
            ))}
          </div>
          {alarms.length > 0 && (
            <div className="vp-alarm">
              {alarms.map((a, i) => (
                <div key={i}>{a}</div>
              ))}
            </div>
          )}
          <div className="vp-legend">
            {legend.map((l, i) => (
              <div key={i}>{l}</div>
            ))}
          </div>
          <div className="vp-hint">{hint}</div>
        </>
      )}
    </div>
  );
}
