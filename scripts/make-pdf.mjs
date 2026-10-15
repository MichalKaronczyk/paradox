/**
 * Konwersja dokumentacji markdown na PDF.
 *
 * Wykorzystuje silnik renderujący Electrona (`printToPDF`), więc nie wymaga
 * żadnych narzędzi systemowych — ani LaTeXa, ani pakietu biurowego.
 *
 * Uruchomienie: node scripts/make-pdf.mjs [katalog wyjściowy]
 */

import { spawn } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import electronPath from 'electron';
import { marked } from 'marked';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outDir = path.resolve(root, process.argv[2] ?? 'docs/pdf');

/**
 * Dokumenty do wygenerowania: plik źródłowy, nazwa wynikowa, tytuł, podtytuł
 * oraz opcjonalny tryb zwarty (dla materiałów z limitem jednej strony).
 */
const DOCS = [
  ['docs/opis-funkcjonalnosci.md', 'Opis_funkcjonalnosci.pdf', 'Opis funkcjonalności', 'PARADOX — AI Reality Engine', 'zwarty'],
  ['docs/kompilacja.md', 'Kompilacja.pdf', 'Instrukcja kompilacji', 'PARADOX — AI Reality Engine'],
  ['docs/uruchomienie.md', 'Uruchomienie.pdf', 'Instrukcja uruchomienia', 'PARADOX — AI Reality Engine'],
  ['docs/instrukcja-obslugi.md', 'Obsluga.pdf', 'Instrukcja obsługi', 'PARADOX — AI Reality Engine'],
  ['docs/architektura.md', 'Architektura.pdf', 'Architektura systemu', 'PARADOX — AI Reality Engine'],
  ['docs/model-marsjanski.md', 'Model_marsjanski.pdf', 'Model kolonii marsjańskiej', 'PARADOX — dokumentacja naukowa'],
  ['docs/model-obwodow.md', 'Model_obwodow.pdf', 'Model obwodów elektrycznych', 'PARADOX — dokumentacja naukowa'],
  ['docs/wyniki-testow.md', 'Wyniki_testow.pdf', 'Wyniki testów technicznych', 'PARADOX — AI Reality Engine'],
  ['docs/rozbudowa.md', 'Rozbudowa.pdf', 'Dodawanie nowych dziedzin nauki', 'PARADOX — AI Reality Engine'],
  ['docs/materialy-konkursowe.md', 'Materialy_konkursowe.pdf', 'Materiały konkursowe', 'PARADOX — AI Reality Engine'],
  ['PARADOX_zadanie_techniczne_2026.md', 'Zadanie_techniczne.pdf', 'Zadanie techniczne 2026', 'Dokument nadrzędny projektu'],
];

/**
 * Arkusz stylów dokumentu drukowanego.
 *
 * Czcionki systemowe, jeden akcent kolorystyczny, tabele z cienkimi liniami.
 * Nagłówki nie zostają same na końcu strony, bloki kodu i tabele nie pękają
 * w połowie.
 */
const CSS = `
  @page { size: A4; margin: 18mm 16mm 20mm 16mm; }
  * { box-sizing: border-box; }
  body {
    font-family: "Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif;
    font-size: 10.5pt; line-height: 1.5; color: #1a1a1a; margin: 0;
  }
  .okladka { margin-bottom: 14mm; padding-bottom: 5mm; border-bottom: 2px solid #c4552d; }
  .okladka .marka { font-size: 8.5pt; letter-spacing: 0.18em; color: #c4552d; font-weight: 600; }
  .okladka h1 { font-size: 20pt; margin: 2mm 0 1mm; font-weight: 650; letter-spacing: -0.01em; }
  .okladka .pod { font-size: 10pt; color: #666; }
  h1, h2, h3, h4 { page-break-after: avoid; break-after: avoid; line-height: 1.25; }
  h1 { font-size: 15pt; margin: 9mm 0 3mm; padding-bottom: 1.5mm; border-bottom: 1px solid #ddd; }
  h2 { font-size: 12.5pt; margin: 7mm 0 2.5mm; }
  h3 { font-size: 11pt; margin: 5mm 0 2mm; color: #333; }
  h4 { font-size: 10.5pt; margin: 4mm 0 1.5mm; color: #444; }
  p, li { margin: 0 0 2.2mm; orphans: 3; widows: 3; }
  ul, ol { margin: 0 0 3mm; padding-left: 6mm; }
  li { margin-bottom: 1.2mm; }
  strong { font-weight: 650; }
  code {
    font-family: Consolas, "SF Mono", Menlo, monospace; font-size: 9pt;
    background: #f2f2f0; padding: 0.4mm 1mm; border-radius: 1px;
  }
  pre {
    background: #f7f7f5; border: 1px solid #e2e2de; border-left: 2px solid #c4552d;
    padding: 2.5mm 3mm; overflow: hidden; page-break-inside: avoid; break-inside: avoid;
    margin: 0 0 3mm;
  }
  pre code { background: none; padding: 0; font-size: 8.5pt; line-height: 1.45; }
  table {
    border-collapse: collapse; width: 100%; margin: 0 0 4mm;
    font-size: 9.2pt; page-break-inside: avoid; break-inside: avoid;
  }
  th, td { border: 1px solid #ddd; padding: 1.4mm 2mm; text-align: left; vertical-align: top; }
  th { background: #f2f2f0; font-weight: 600; }
  tr:nth-child(even) td { background: #fafaf9; }
  blockquote {
    margin: 0 0 3mm; padding-left: 3.5mm; border-left: 2px solid #c4552d; color: #555;
  }
  hr { border: none; border-top: 1px solid #e2e2de; margin: 6mm 0; }
  a { color: #1a1a1a; text-decoration: none; border-bottom: 1px solid #ccc; }
  img { max-width: 100%; }
`;

/** Zagęszczenie składu dla dokumentów, które muszą zmieścić się na jednej stronie. */
const CSS_ZWARTY = `
  @page { margin: 13mm 14mm 15mm 14mm; }
  body { font-size: 9.3pt; line-height: 1.42; }
  .okladka { margin-bottom: 6mm; padding-bottom: 3mm; }
  .okladka h1 { font-size: 17pt; }
  .okladka .pod { font-size: 9pt; }
  h2 { font-size: 11pt; margin: 4mm 0 1.5mm; }
  p, li { margin-bottom: 1.6mm; }
  table { font-size: 8.4pt; margin-bottom: 2.5mm; }
  th, td { padding: 1mm 1.6mm; }
`;

function buildHtml(markdown, title, subtitle, tryb) {
  marked.setOptions({ gfm: true, breaks: false });
  // Pierwszy nagłówek pierwszego stopnia trafia na okładkę, więc usuwamy go z treści.
  const body = marked.parse(markdown.replace(/^#\s+.*\n/, ''));
  const style = CSS + (tryb === 'zwarty' ? CSS_ZWARTY : '');
  return `<!doctype html><html lang="pl"><head><meta charset="utf-8">
    <title>${title}</title><style>${style}</style></head><body>
    <div class="okladka">
      <div class="marka">PARADOX</div>
      <h1>${title}</h1>
      <div class="pod">${subtitle}</div>
    </div>
    ${body}
  </body></html>`;
}

// --- Przygotowanie plików HTML -------------------------------------------

mkdirSync(outDir, { recursive: true });
const tmpDir = path.join(root, 'dist', 'pdf-tmp');
mkdirSync(tmpDir, { recursive: true });

const jobs = [];
for (const [src, out, title, subtitle, tryb] of DOCS) {
  const srcPath = path.join(root, src);
  let markdown;
  try {
    markdown = readFileSync(srcPath, 'utf8');
  } catch {
    console.warn(`  pominięto (brak pliku): ${src}`);
    continue;
  }
  const htmlPath = path.join(tmpDir, out.replace(/\.pdf$/, '.html'));
  writeFileSync(htmlPath, buildHtml(markdown, title, subtitle, tryb), 'utf8');
  jobs.push({ htmlPath, pdfPath: path.join(outDir, out), title });
}

writeFileSync(path.join(tmpDir, 'zadania.json'), JSON.stringify(jobs), 'utf8');

// --- Renderowanie przez Electron -----------------------------------------

const runner = path.join(tmpDir, 'runner.cjs');
writeFileSync(
  runner,
  `
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs/promises');
const jobs = require(${JSON.stringify(path.join(tmpDir, 'zadania.json'))});

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1240, height: 1754 });
  for (const job of jobs) {
    await win.loadFile(job.htmlPath);
    // Chwila na ułożenie tabel i zawinięcie tekstu.
    await new Promise((r) => setTimeout(r, 350));
    const pdf = await win.webContents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      margins: { marginType: 'custom', top: 0, bottom: 0, left: 0, right: 0 },
      displayHeaderFooter: true,
      headerTemplate: '<div></div>',
      footerTemplate:
        '<div style="width:100%;font-size:8pt;color:#999;font-family:Segoe UI,sans-serif;' +
        'padding:0 16mm;display:flex;justify-content:space-between;">' +
        '<span>PARADOX — AI Reality Engine</span>' +
        '<span class="pageNumber"></span></div>',
    });
    await fs.writeFile(job.pdfPath, pdf);
    process.stdout.write('PDF ' + job.pdfPath + ' ' + Math.round(pdf.length / 1024) + 'kB\\n');
  }
  app.exit(0);
});
`,
  'utf8'
);

const child = spawn(electronPath, [runner], {
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: '1' },
});

let stderr = '';
child.stdout.on('data', (d) => process.stdout.write(d));
child.stderr.on('data', (d) => (stderr += d.toString()));

const code = await new Promise((r) => child.on('close', r));
if (code !== 0) {
  console.error(`Generowanie PDF nie powiodło się (kod ${code}).`);
  if (stderr.trim()) console.error(stderr.split('\n').slice(0, 20).join('\n'));
  process.exit(1);
}
console.log(`\nDokumenty PDF zapisane w: ${outDir}`);
