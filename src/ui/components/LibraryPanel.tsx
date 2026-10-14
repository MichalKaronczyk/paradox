/**
 * Biblioteka eksperymentow: zapis, otwieranie, eksport i import plikow.
 *
 * Pliki sa samowystarczalne — zawieraja wszystkie galezie czasu, parametry,
 * dziennik i rozmowe, wiec eksperyment da sie przeniesc na inny komputer.
 */

import React, { useState } from 'react';
import { useApp } from '../store';
import { getStore } from '@persistence/store';
import { restoreExperiment, serialiseExperiment } from '@persistence/experiment';
import { scenariosFor } from '@core/registry';
import { fmtDate } from '../format';

export function LibraryPanel(): React.JSX.Element {
  const library = useApp((s) => s.library);
  const experimentId = useApp((s) => s.experimentId);
  const experimentName = useApp((s) => s.experimentName);
  const notes = useApp((s) => s.notes);
  const dirty = useApp((s) => s.dirty);
  const [renaming, setRenaming] = useState(experimentName);

  const store = getStore();

  const exportCurrent = async () => {
    const s = useApp.getState();
    const file = serialiseExperiment(s.engine, {
      id: s.experimentId,
      name: s.experimentName,
      notes: s.notes,
      conversation: s.conversation,
      createdAt: s.experimentCreatedAt,
      customScenarios: scenariosFor(s.engine.world.id).filter((x) => x.generated),
    });
    const path = await store.exportFile(file);
    if (path) s.toast('success', `Wyeksportowano do: ${path}`);
  };

  const importFile = async () => {
    const s = useApp.getState();
    try {
      const file = await store.importFile();
      if (!file) return;
      await store.save(file);
      await s.refreshLibrary();
      restoreExperiment(file); // walidacja przed otwarciem
      await s.openExperiment(file.id);
    } catch (e) {
      s.toast('critical', `Import nieudany: ${(e as Error).message}`);
    }
  };

  return (
    <div className="scroll pad">
      <div className="label" style={{ marginBottom: 5 }}>
        Biezacy eksperyment
      </div>
      <div className="card">
        <input
          type="text"
          value={renaming}
          onChange={(e) => setRenaming(e.target.value)}
          onBlur={() => {
            if (renaming.trim()) void useApp.getState().saveExperiment(renaming.trim());
          }}
          placeholder="Nazwa eksperymentu"
          style={{ marginBottom: 6 }}
        />
        <div className="sub">
          {experimentId}
          {dirty ? ' · niezapisane zmiany' : ' · zapisany'}
        </div>
        <textarea
          value={notes}
          onChange={(e) => useApp.getState().setNotes(e.target.value)}
          placeholder="Notatki z eksperymentu: hipoteza, obserwacje, wnioski..."
          style={{ minHeight: 64, marginTop: 7 }}
        />
        <div className="acts">
          <button className="btn sm primary" onClick={() => void useApp.getState().saveExperiment(renaming.trim() || undefined)}>
            Zapisz
          </button>
          <button className="btn sm" onClick={() => void exportCurrent()}>
            Eksport do pliku
          </button>
          <button className="btn sm" onClick={() => void importFile()}>
            Import z pliku
          </button>
          <button className="btn sm ghost" onClick={() => useApp.getState().newExperiment()}>
            Nowy
          </button>
        </div>
      </div>

      <div className="row" style={{ margin: '14px 0 5px' }}>
        <span className="label">Zapisane eksperymenty</span>
        <span className="spacer" />
        <button className="btn sm ghost" onClick={() => void useApp.getState().refreshLibrary()}>
          Odswiez
        </button>
      </div>

      {library.length === 0 && <div className="empty">Biblioteka jest pusta. Zapisz pierwszy eksperyment.</div>}

      {library.map((m) => (
        <div key={m.id} className="card">
          <div className="title">{m.name}</div>
          <div className="sub">
            {m.worldName} · {m.scenarioName}
          </div>
          <div className="sub">
            {m.branchCount} {m.branchCount === 1 ? 'galaz' : 'galezie'} · {m.frameCount} ramek · {fmtDate(m.updatedAt)}
          </div>
          {m.notes && (
            <div className="muted tiny" style={{ marginTop: 5 }}>
              {m.notes.length > 180 ? `${m.notes.slice(0, 178)}...` : m.notes}
            </div>
          )}
          <div className="acts">
            <button className="btn sm" onClick={() => void useApp.getState().openExperiment(m.id)}>
              Otworz
            </button>
            <button
              className="btn sm ghost"
              onClick={async () => {
                const f = await store.load(m.id);
                const path = await store.exportFile(f);
                if (path) useApp.getState().toast('success', `Zapisano: ${path}`);
              }}
            >
              Eksport
            </button>
            <button
              className="btn sm ghost"
              onClick={() => {
                if (m.id === experimentId) {
                  useApp.getState().toast('warning', 'Nie mozna usunac otwartego eksperymentu.');
                  return;
                }
                void useApp.getState().deleteExperiment(m.id);
              }}
            >
              Usun
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
