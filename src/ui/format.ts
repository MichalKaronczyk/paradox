/** Formatowanie liczb i czasu dla interfejsu. Jeden styl w calej aplikacji. */

import { SOL_SECONDS } from '@core/constants';
import type { MetricSpec } from '@core/types';

/** Liczba z ustalona precyzja; separator dziesietny zgodny z polska konwencja. */
export function fmt(value: number | undefined, precision = 2): string {
  if (value === undefined || !Number.isFinite(value)) return '—';
  if (Math.abs(value) >= 1e7) return value.toExponential(2).replace('.', ',');
  if (Math.abs(value) > 0 && Math.abs(value) < 1e-4) return value.toExponential(2).replace('.', ',');
  return value.toFixed(precision).replace('.', ',');
}

export function fmtMetric(value: number | undefined, spec?: MetricSpec): string {
  return fmt(value, spec?.precision ?? 2);
}

/** Czas symulacji w jednostkach naturalnych dla danego swiata. */
export function fmtSimTime(worldId: string, t: number): string {
  if (worldId === 'circuits') {
    if (t < 0.001) return `${fmt(t * 1e6, 1)} us`;
    if (t < 1) return `${fmt(t * 1000, 2)} ms`;
    return `${fmt(t, 4)} s`;
  }
  const sol = Math.floor(t / SOL_SECONDS);
  const rest = t - sol * SOL_SECONDS;
  const h = Math.floor(rest / 3600);
  const min = Math.floor((rest - h * 3600) / 60);
  return `sol ${sol} ${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

/** Zwiezly odstep czasu. */
export function fmtDuration(worldId: string, s: number): string {
  if (worldId === 'circuits') {
    if (s < 1) return `${fmt(s * 1000, 2)} ms`;
    return `${fmt(s, 3)} s`;
  }
  if (s < 3600) return `${fmt(s / 60, 0)} min`;
  if (s < SOL_SECONDS) return `${fmt(s / 3600, 1)} h`;
  return `${fmt(s / SOL_SECONDS, 2)} sol`;
}

export function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * Minimalny renderer formatowania tekstu AI: **pogrubienie**, `kod`,
 * listy i akapity. Celowo nie jest to pelny Markdown — chcemy przewidywalnego,
 * bezpiecznego wyniku bez wstrzykiwania HTML.
 */
export function renderInline(text: string): (string | { b?: string; c?: string })[] {
  const out: (string | { b?: string; c?: string })[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const token = m[0];
    if (token.startsWith('**')) out.push({ b: token.slice(2, -2) });
    else out.push({ c: token.slice(1, -1) });
    last = m.index + token.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Procent wypelnienia zakresu — do pasków w panelu metryk. */
export function rangeFill(value: number, domain: [number, number]): number {
  const [lo, hi] = domain;
  if (!(hi > lo)) return 0;
  return Math.max(0, Math.min(1, (value - lo) / (hi - lo)));
}
