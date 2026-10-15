/**
 * Okno wizualizacji 3D.
 *
 * Renderer jest tworzony raz na świat i odswiezany w pętli animacji,
 * niezależnie od przerysowan Reacta. Dane bierze wprost z silnika,
 * żeby obraz nie opoznial się względem symulacji.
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
  const [showLegend, setShowLegend] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: WorldRenderer;
    try {
      renderer = makeRenderer(worldId, host);
    } catch (e) {
      setFailure(
        `Nie udało się uruchomić widoku 3D: ${(e as Error).message}. ` +
          `Pozostałe funkcje aplikacji działają normalnie — dane są dostępne na wykresach i w panelu metryk.`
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
        setFailure(`Błąd renderowania: ${(e as Error).message}`);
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
          <div className="label">Widok 3D niedostępny</div>
          <p className="muted" style={{ marginTop: 8 }}>
            {failure}
          </p>
        </div>
      ) : (
        <>
          <div className="vp-overlay">
            <div className="big">{overlay.big}</div>
            <div className="vp-chips">
              {overlay.lines.map((l, i) => (
                <span key={i}>{l}</span>
              ))}
            </div>
          </div>
          {alarms.length > 0 && (
            <div className="vp-alarm">
              {alarms.map((a, i) => (
                <div key={i}>{a}</div>
              ))}
            </div>
          )}
          {/* Objasnienie widoku jest potrzebne raz — domyslnie schowane pod przyciskiem. */}
          <div className="vp-info">
            <button
              className={showLegend ? 'on' : ''}
              onClick={() => setShowLegend(!showLegend)}
              title={showLegend ? 'Ukryj objaśnienie widoku' : 'Co widać na tym widoku?'}
            >
              ?
            </button>
            {showLegend && (
              <div className="vp-legend">
                {legend.map((l, i) => (
                  <div key={i}>{l}</div>
                ))}
                <div className="hint">{hint}</div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
