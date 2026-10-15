/**
 * Tryb nagrywania filmu demonstracyjnego.
 *
 * Prowadzi aplikacje przez scenariusz pokazu, przechwytujac klatki prosto
 * z okna. Napisy są wstrzykiwane do dokumentu, więc są czescia obrazu
 * i zawsze zgodne z tym, co w danej chwili widac.
 *
 * Wszystko, co widac na filmie, jest wynikiem rzeczywistego działania
 * silnika — nie ma tu żadnych nagran zastepczych ani animacji poza aplikacja.
 */

import type { BrowserWindow } from 'electron';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';

export interface DemoKrok {
  /** Napis wyswietlany na dole kadru. */
  napis?: string;
  /** Dodatkowe zdanie mniejsza czcionka. */
  detal?: string;
  /** Kod wykonywany w oknie przed rozpoczeciem kroku. */
  akcja?: string;
  /** Czas trwania kroku w sekundach. */
  czas: number;
  /** Plansza tytulowa zamiast zwyklego napisu. */
  plansza?: { tytul: string; podtytul?: string; linie?: string[] };
}

const SOL = 88775;

/**
 * Scenariusz pokazu.
 *
 * Kolejność odpowiada wytycznym konkursowym: rozpoczecie misji marsjańskiej,
 * decyzja użytkownika, policzone konsekwencje, dwa równoległe światy,
 * interakcja z AI i drugi eksperyment.
 */
export const SCENARIUSZ: DemoKrok[] = [
  {
    plansza: {
      tytul: 'PARADOX',
      podtytul: 'AI Reality Engine',
      linie: ['Nauka przedmiotów ścisłych przez symulacje,', 'które można cofnąć i rozgałęzić'],
    },
    czas: 4.5,
  },

  // --- 1. Rozpoczecie misji marsjańskiej ---
  {
    napis: 'Misja: baza Arcadia na Marsie. Czteroosobowa załoga, dziesięć soli.',
    detal: 'Każda wielkość pochodzi z układu dwudziestu równań różniczkowych całkowanych metodą Rungego-Kutty.',
    akcja: `
      s().selectScenario('mars', 'mars-baseline');
      s().setPanel('metrics');
      await pauza(300);
      s().setSpeed(2);
      s().setRunning(true);
    `,
    czas: 11,
  },
  {
    napis: 'Słońce porusza się zgodnie z kątem zenitalnym liczonym przez model.',
    detal: 'Panele obracają się za nim, a w nocy produkcja energii spada do zera.',
    akcja: `s().setSpeed(4);`,
    czas: 9,
  },

  // --- 2. Decyzja użytkownika ---
  {
    napis: 'Decyzja: zmniejszamy powierzchnię paneli z 340 do 150 metrów kwadratowych.',
    detal: 'Zmiana działa natychmiast — w następnym kroku całkowania.',
    akcja: `
      s().setRunning(false);
      s().setPanel('charts');
      await pauza(400);
      s().setParam('solarArea', 150);
      s().setRunning(true);
    `,
    czas: 9,
  },

  // --- 3. Policzone konsekwencje ---
  {
    napis: 'Konsekwencje policzone przez silnik, nie opisane przez model językowy.',
    detal: 'Akumulator przestaje nadążać, pojawia się deficyt mocy i wychłodzenie habitatu.',
    czas: 15,
  },
  {
    napis: 'Dziennik zdarzeń: każde zdarzenie ma wartości, które je wywołały.',
    akcja: `
      s().setSpeed(2);
      s().setPanel('log');
    `,
    czas: 9,
  },

  // --- 4. Interakcja z AI ---
  {
    napis: 'Pytanie do warstwy AI o przyczynę.',
    detal: 'AI dostaje rzeczywisty stan silnika: wartości metryk, trendy i prawa fizyczne zapisane w modelu.',
    akcja: `
      s().setRunning(false);
      s().setPanel('ai');
      await pauza(600);
      s().askAi('Dlaczego akumulator sie rozładowuje i co z tym zrobic?');
    `,
    czas: 13,
  },
  {
    napis: 'Każda liczba w odpowiedzi jest porównywana z silnikiem.',
    detal: 'Proponowany eksperyment zostaje faktycznie przeliczony — przewidywanie też pochodzi z obliczeń.',
    akcja: `przewin('.chat-log', 0.55);`,
    czas: 11,
  },

  // --- 5. Dwa równoległe światy ---
  {
    napis: 'Cofamy czas przed krytyczny moment.',
    akcja: `
      s().setPanel('charts');
      await pauza(400);
      const n = s().engine.timeline.frames.length;
      s().seekFrame(Math.floor(n * 0.45));
    `,
    czas: 7,
  },
  {
    napis: 'Zmiana parametru po cofnięciu tworzy drugą gałąź czasu.',
    detal: 'Oryginalny przebieg zostaje nietknięty — nic nie zostaje nadpisane.',
    akcja: `
      s().setParam('solarArea', 620);
      s().setSpeed(4);
      s().setRunning(true);
    `,
    czas: 13,
  },
  {
    napis: 'Dwie rzeczywistości nałożone na jednym wykresie.',
    detal: 'Linia ciągła to gałąź bieżąca, przerywana — gałąź porównywana.',
    akcja: `
      s().setRunning(false);
      const ids = [...s().engine.timeline.branches.keys()];
      s().setCompareBranch(ids[0]);
    `,
    czas: 11,
  },

  // --- 6. Misconception Mirror ---
  {
    napis: 'Lustro błędów poznawczych: sprawdzamy założenie ucznia.',
    detal: '„Panele słoneczne produkują energię nieprzerwanie, więc akumulator jest tylko dodatkiem."',
    akcja: `
      s().setPanel('mirror');
      await pauza(500);
    `,
    czas: 8,
  },
  {
    napis: 'PARADOX uruchamia drugi przebieg tego samego silnika.',
    detal: 'Wyłączone jest dokładnie jedno prawo fizyki: cykl dobowy. Reszta równań bez zmian.',
    akcja: `s().runMirrorAxis('solar-always-on', ${10 * SOL});`,
    czas: 14,
  },
  {
    napis: 'Rozjazd po kilku godzinach. Różnica siega 137 procent.',
    detal: 'Zielona piła to rzeczywistość: akumulator rozładowuje się każdej nocy. Pomarańczowa prosta to model hipotezy.',
    akcja: `przewin('.col.right .scroll', 0.42);`,
    czas: 12,
  },

  // --- 7. Drugi eksperyment: laboratorium obwódów ---
  {
    napis: 'Drugi świat: laboratorium obwódów elektrycznych.',
    detal: 'Zmodyfikowana analiza węzłowa rozwiązywana w każdym kroku czasowym.',
    akcja: `
      s().selectScenario('circuits', 'circ-rc');
      s().setPanel('charts');
      await pauza(500);
      s().setSpeed(1);
      s().setRunning(true);
    `,
    czas: 11,
  },
  {
    napis: 'Ładowanie kondensatora zgodne ze wzorem u(t) = U(1 - e^(-t/RC)).',
    detal: 'Błąd względem rozwiązania analitycznego: 2,5 mikrowolta na pięciu woltach.',
    czas: 10,
  },
  {
    napis: 'Lustro błędów w obwodach: „prąd zużywa się w obwodzie".',
    akcja: `
      s().setRunning(false);
      s().selectScenario('circuits', 'circ-divider');
      s().setPanel('mirror');
      await pauza(400);
      s().engine.advanceTo(0.02);
      s().bump();
      await pauza(300);
      s().runMirrorAxis('current-consumed', 0.3);
    `,
    czas: 13,
  },
  {
    napis: 'W modelu hipotezy za rezystorem płynie mniej prądu.',
    detal: 'Obwód przestaje spelniac pierwsze prawo Kirchhoffa — i widać to w liczbach.',
    akcja: `przewin('.col.right .scroll', 0.4);`,
    czas: 11,
  },

  // --- 8. Generator misji ---
  {
    napis: 'Generator misji: opis po polsku zamieniony na scenariusz.',
    detal: 'Wyłącznie w granicach zatwierdzonych komponentów, z jawnym raportem walidatora.',
    akcja: `
      s().setPanel('generator');
      await pauza(700);
      klik('.suggestions button', 0);
      await pauza(600);
      klik('.btn.primary', 0);
    `,
    czas: 13,
  },

  // --- Plansza końcowa ---
  {
    plansza: {
      tytul: 'PARADOX',
      podtytul: '223 testy zaliczone',
      linie: [
        'Obliczenia niezależne od AI · działa bez internetu',
        'Dwa światy · dwanaście osi błędów poznawczych',
        'Kod źródłowy, dokumentacja i aplikacja Windows w zgłoszeniu',
      ],
    },
    czas: 6,
  },
];

/** Styl napisow i plansz — spojny z interfejsem aplikacji. */
const STYL = `
#demo-napis {
  position: fixed; left: 0; right: 0; bottom: 30px; z-index: 9000;
  padding: 18px 28px 20px;
  background: linear-gradient(to top, rgba(8,8,9,0.97) 55%, rgba(8,8,9,0));
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  pointer-events: none; opacity: 0; transition: opacity 320ms ease;
}
#demo-napis.on { opacity: 1; }
#demo-napis .glowny {
  font-size: 23px; font-weight: 600; color: #f0f0ee; letter-spacing: -0.005em;
  text-shadow: 0 2px 10px rgba(0,0,0,0.9);
}
#demo-napis .glowny::before {
  content: ''; display: inline-block; width: 4px; height: 19px;
  background: #c4552d; margin-right: 12px; vertical-align: -2px;
}
#demo-napis .detal {
  font-size: 15.5px; color: #a6a6a2; margin-top: 7px; padding-left: 16px;
  text-shadow: 0 2px 10px rgba(0,0,0,0.9);
}
#demo-plansza {
  position: fixed; inset: 0; z-index: 9500; background: #0b0b0c;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  opacity: 0; transition: opacity 420ms ease;
}
#demo-plansza.on { opacity: 1; }
#demo-plansza .tytul {
  font-size: 74px; font-weight: 650; letter-spacing: 0.16em; color: #e7e7e5;
}
#demo-plansza .tytul em { font-style: normal; color: #c4552d; }
#demo-plansza .podtytul {
  font-size: 20px; letter-spacing: 0.26em; color: #8d8e8b; margin-top: 10px;
  text-transform: uppercase;
}
#demo-plansza .kreska { width: 86px; height: 2px; background: #c4552d; margin: 34px 0 30px; }
#demo-plansza .linia { font-size: 19px; color: #a6a6a2; margin-bottom: 9px; }
`;

/** Kod pomocniczy wstrzykiwany do okna na czas nagrania. */
const PRZYGOTOWANIE = `
(() => {
  if (document.getElementById('demo-styl')) return;
  const st = document.createElement('style');
  st.id = 'demo-styl';
  st.textContent = ${JSON.stringify(STYL)};
  document.head.appendChild(st);

  const nap = document.createElement('div');
  nap.id = 'demo-napis';
  nap.appendChild(Object.assign(document.createElement('div'), { className: 'glowny' }));
  nap.appendChild(Object.assign(document.createElement('div'), { className: 'detal' }));
  document.body.appendChild(nap);

  const pl = document.createElement('div');
  pl.id = 'demo-plansza';
  document.body.appendChild(pl);

  const el = (klasa, tekst) => {
    const d = document.createElement('div');
    d.className = klasa;
    if (tekst !== undefined) d.textContent = tekst;
    return d;
  };

  window.__demo = {
    napis(glowny, detal) {
      const n = document.getElementById('demo-napis');
      n.classList.remove('on');
      setTimeout(() => {
        n.querySelector('.glowny').textContent = glowny || '';
        n.querySelector('.detal').textContent = detal || '';
        n.querySelector('.detal').style.display = detal ? 'block' : 'none';
        if (glowny) n.classList.add('on');
      }, 330);
    },
    plansza(dane) {
      const p = document.getElementById('demo-plansza');
      if (!dane) {
        p.classList.remove('on');
        setTimeout(() => { p.style.display = 'none'; }, 450);
        return;
      }
      p.textContent = '';
      const tytul = el('tytul');
      const znak = String(dane.tytul);
      const i = znak.indexOf('D');
      if (i >= 0) {
        tytul.appendChild(document.createTextNode(znak.slice(0, i)));
        const em = document.createElement('em');
        em.textContent = 'D';
        tytul.appendChild(em);
        tytul.appendChild(document.createTextNode(znak.slice(i + 1)));
      } else {
        tytul.textContent = znak;
      }
      p.appendChild(tytul);
      if (dane.podtytul) p.appendChild(el('podtytul', dane.podtytul));
      p.appendChild(el('kreska'));
      for (const l of dane.linie || []) p.appendChild(el('linia', l));
      p.style.display = 'flex';
      requestAnimationFrame(() => p.classList.add('on'));
    },
  };
})();
`;

/** Opakowanie akcji kroku w funkcje z pomocnikami dostepnymi w oknie. */
function opakuj(akcja: string): string {
  return `(async () => {
    const s = () => window.__paradoxStore.getState();
    const pauza = (ms) => new Promise((r) => setTimeout(r, ms));
    const klik = (sel, i = 0) => { const e = document.querySelectorAll(sel)[i]; if (e) e.click(); };
    const przewin = (sel, frakcja) => {
      const e = document.querySelector(sel);
      if (e) e.scrollTo({ top: (e.scrollHeight - e.clientHeight) * frakcja, behavior: 'smooth' });
    };
    ${akcja}
    return true;
  })()`;
}

export interface WynikNagrania {
  klatki: number;
  sekundy: number;
  fps: number;
  katalog: string;
}

/**
 * Przeprowadza scenariusz i zapisuje klatki jako kolejne pliki JPEG.
 * Zwraca rzeczywiscie osiągnięta liczbę klatek na sekunde — sluzy do
 * zlozenia filmu o poprawnym tempie.
 */
export async function nagraj(
  win: BrowserWindow,
  katalogKlatek: string,
  docelowyFps: number,
  log: (s: string) => void
): Promise<WynikNagrania> {
  await fs.mkdir(katalogKlatek, { recursive: true });
  await win.webContents.executeJavaScript(PRZYGOTOWANIE);

  let numer = 0;
  let nagrywaj = true;
  const odstep = 1000 / docelowyFps;
  const start = Date.now();

  const petlaKlatek = (async () => {
    while (nagrywaj) {
      const t0 = Date.now();
      const obraz = await win.capturePage();
      numer += 1;
      await fs.writeFile(
        path.join(katalogKlatek, `k${String(numer).padStart(5, '0')}.jpg`),
        obraz.toJPEG(88)
      );
      const zuzyte = Date.now() - t0;
      if (zuzyte < odstep) await new Promise((r) => setTimeout(r, odstep - zuzyte));
    }
  })();

  for (const [i, krok] of SCENARIUSZ.entries()) {
    if (krok.plansza) {
      await win.webContents.executeJavaScript(`window.__demo.napis('')`);
      await win.webContents.executeJavaScript(
        `window.__demo.plansza(${JSON.stringify(krok.plansza)})`
      );
    } else {
      await win.webContents.executeJavaScript(`window.__demo.plansza(null)`);
      if (krok.akcja) {
        try {
          await win.webContents.executeJavaScript(opakuj(krok.akcja));
        } catch (e) {
          log(`DEMO_BŁĄD krok ${i + 1}: ${(e as Error).message}`);
        }
      }
      await win.webContents.executeJavaScript(
        `window.__demo.napis(${JSON.stringify(krok.napis ?? '')}, ${JSON.stringify(krok.detal ?? '')})`
      );
    }
    log(`DEMO_KROK ${i + 1}/${SCENARIUSZ.length} (${krok.czas}s) ${krok.napis ?? krok.plansza?.tytul ?? ''}`);
    await new Promise((r) => setTimeout(r, krok.czas * 1000));
  }

  nagrywaj = false;
  await petlaKlatek;

  const sekundy = (Date.now() - start) / 1000;
  return { klatki: numer, sekundy, fps: numer / sekundy, katalog: katalogKlatek };
}

/** Laczny czas scenariusza — do oszacowania przed startem. */
export function czasScenariusza(): number {
  return SCENARIUSZ.reduce((a, k) => a + k.czas, 0);
}
