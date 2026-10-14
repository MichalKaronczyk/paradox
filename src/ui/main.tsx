/**
 * Punkt wejscia okna aplikacji.
 *
 * Przed wyrenderowaniem interfejsu podstawiamy transport AI: w wersji
 * desktopowej zapytania ida przez proces glowny, w przegladarce (tryb
 * deweloperski) bezposrednio, co ogranicza dostawcow do lokalnych.
 */

import { createRoot } from 'react-dom/client';
import { setChatTransport } from '@ai/provider';
import { isDesktop } from '@persistence/store';
import { App } from './app';
import { useApp } from './store';
import { listWorlds } from '@core/registry';
import './styles/app.css';

if (isDesktop() && window.paradox) {
  const bridge = window.paradox;
  setChatTransport((request, config) => bridge.aiChat({ request, config }));
}

const container = document.getElementById('root');
if (!container) throw new Error('Brak elementu #root.');

void useApp.getState().loadSettings();
void useApp.getState().refreshLibrary();

// Uchwyty diagnostyczne — uzywane przez test uruchomieniowy do sprawdzenia,
// czy symulacja faktycznie liczy kolejne ramki po starcie aplikacji.
const diag = window as unknown as { __paradoxStore?: unknown; __paradoxWorlds?: number };
diag.__paradoxStore = useApp;
diag.__paradoxWorlds = listWorlds().length;

createRoot(container).render(<App />);
