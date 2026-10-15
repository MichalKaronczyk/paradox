/**
 * Szkielet aplikacji: układ kolumn, zakładki panelu prawego,
 * skroty klawiszowe i obsluga polecen z menu Electrona.
 *
 * Pętla animacji i symulacji działa w komponencie `Viewport` — tam, gdzie
 * i tak potrzebna jest ramka animacji.
 */

import React, { useEffect, useRef, useState } from 'react';
import { useApp, type PanelId } from './store';
import { TopBar } from './components/TopBar';
import { LeftPanel } from './components/LeftPanel';
import { Viewport } from './components/Viewport';
import { TimelineBar } from './components/TimelineBar';
import { StatusBar } from './components/StatusBar';
import { MetricsPanel } from './components/MetricsPanel';
import { ChartsPanel } from './components/ChartsPanel';
import { AiPanel } from './components/AiPanel';
import { MirrorPanel } from './components/MirrorPanel';
import { GeneratorPanel } from './components/GeneratorPanel';
import { LibraryPanel } from './components/LibraryPanel';
import { SettingsPanel } from './components/SettingsPanel';
import { LogPanel } from './components/LogPanel';
import { HelpPanel } from './components/HelpPanel';

/** Cztery panele uzywane na co dzien zostaja na wierzchu, reszta w menu. */
const MAIN_TABS: { id: PanelId; label: string }[] = [
  { id: 'ai', label: 'Rozmowa' },
  { id: 'charts', label: 'Wykresy' },
  { id: 'metrics', label: 'Odczyty' },
  { id: 'mirror', label: 'Lustro' },
];

const MORE_TABS: { id: PanelId; label: string }[] = [
  { id: 'generator', label: 'Generator misji' },
  { id: 'log', label: 'Dziennik' },
  { id: 'library', label: 'Biblioteka' },
  { id: 'settings', label: 'Ustawienia' },
  { id: 'help', label: 'Pomoc' },
];

function Panel({ id }: { id: PanelId }): React.JSX.Element {
  switch (id) {
    case 'metrics':
      return <MetricsPanel />;
    case 'charts':
      return <ChartsPanel />;
    case 'mirror':
      return <MirrorPanel />;
    case 'generator':
      return <GeneratorPanel />;
    case 'library':
      return <LibraryPanel />;
    case 'settings':
      return <SettingsPanel />;
    case 'log':
      return <LogPanel />;
    case 'help':
      return <HelpPanel />;
    case 'ai':
    default:
      return <AiPanel />;
  }
}

function Tabs(): React.JSX.Element {
  const panel = useApp((s) => s.panel);
  const setPanel = useApp((s) => s.setPanel);
  const eventCount = useApp((s) => s.engine.timeline.events().length);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const extra = MORE_TABS.find((t) => t.id === panel);

  return (
    <div className="tabs">
      {MAIN_TABS.map((t) => (
        <button key={t.id} className={`tab ${panel === t.id ? 'active' : ''}`} onClick={() => setPanel(t.id)}>
          {t.label}
        </button>
      ))}
      {/* Aktywny panel z menu przejmuje nazwe przycisku — nic sie nie dubluje. */}
      <div className="tab-more" ref={boxRef}>
        <button className={`tab ${extra ? 'active' : ''}`} onClick={() => setOpen(!open)} title="Pozostałe panele">
          {extra ? extra.label : 'Więcej'}
          {!extra && eventCount > 0 && <span className="badge">{eventCount}</span>}
        </button>
        {open && (
          <div className="menu">
            {MORE_TABS.map((t) => (
              <button
                key={t.id}
                className={panel === t.id ? 'active' : ''}
                onClick={() => {
                  setPanel(t.id);
                  setOpen(false);
                }}
              >
                {t.label}
                {t.id === 'log' && eventCount > 0 && <span className="badge">{eventCount}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Toasts(): React.JSX.Element {
  const toasts = useApp((s) => s.toasts);
  const dismiss = useApp((s) => s.dismissToast);
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`} onClick={() => dismiss(t.id)}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

export function App(): React.JSX.Element {
  const panel = useApp((s) => s.panel);
  const tick = useApp((s) => s.tick);
  void tick;

  // Skroty klawiszowe
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
      const s = useApp.getState();
      if (e.code === 'Space' && !typing) {
        e.preventDefault();
        s.toggleRunning();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'ArrowRight') {
        e.preventDefault();
        s.stepOnce();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'ArrowLeft') {
        e.preventDefault();
        s.rewind(1);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        s.fork();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void s.saveExperiment();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'r' && !e.shiftKey) {
        e.preventDefault();
        s.resetScenario();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Polecenia z menu aplikacji
  useEffect(() => {
    if (!window.paradox?.onMenu) return;
    return window.paradox.onMenu((command) => {
      const s = useApp.getState();
      switch (command) {
        case 'new':
          s.newExperiment();
          break;
        case 'save':
          void s.saveExperiment();
          break;
        case 'library':
          s.setPanel('library');
          void s.refreshLibrary();
          break;
        case 'export':
        case 'import':
          s.setPanel('library');
          break;
        case 'toggle':
          s.toggleRunning();
          break;
        case 'step':
          s.stepOnce();
          break;
        case 'rewind':
          s.rewind(1);
          break;
        case 'fork':
          s.fork();
          break;
        case 'reset':
          s.resetScenario();
          break;
        case 'help':
          s.setPanel('help');
          break;
        case 'settings':
          s.setPanel('settings');
          break;
      }
    });
  }, []);

  return (
    <div className="app">
      <TopBar />
      <div className="body">
        <LeftPanel />
        <div className="col center">
          <Viewport />
          <TimelineBar />
        </div>
        <div className="col right">
          <Tabs />
          <Panel id={panel} />
        </div>
      </div>
      <StatusBar />
      <Toasts />
    </div>
  );
}
