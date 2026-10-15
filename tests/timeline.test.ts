/**
 * Testy osi czasu: historia, cofanie, rozgalezianie i serializacja.
 *
 * To jest mechanizm, na ktorym opiera sie wymaganie tworzenia
 * alternatywnych przebiegow — musi byc bezwzglednie poprawny.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { Timeline, createBranch, makeFrame, resetBranchCounter } from '@core/timeline';
import type { Frame, SimEvent, SimState } from '@core/types';

const state = (t: number, v = 0): SimState => ({ t, step: Math.round(t), vars: { v }, modes: {} });
const frame = (t: number, v = 0, events: SimEvent[] = []): Frame =>
  makeFrame(0, state(t, v), { v, double: v * 2 }, events);

function freshTimeline(): Timeline {
  resetBranchCounter(0);
  const root = createBranch('Rzeczywistosc A', { p: 1 });
  root.frames.push(frame(0, 0));
  return new Timeline(root);
}

describe('historia ramek', () => {
  let tl: Timeline;
  beforeEach(() => {
    tl = freshTimeline();
  });

  it('dopisuje ramki i przesuwa kursor na koniec', () => {
    for (let i = 1; i <= 5; i++) tl.push(frame(i, i * 10));
    expect(tl.frames.length).toBe(6);
    expect(tl.cursor).toBe(5);
    expect(tl.atHead).toBe(true);
    expect(tl.currentFrame.t).toBe(5);
  });

  it('nadaje ramkom kolejne indeksy', () => {
    for (let i = 1; i <= 4; i++) tl.push(frame(i));
    tl.frames.forEach((f, i) => expect(f.index).toBe(i));
  });

  it('cofa sie do wskazanej ramki i do wskazanego czasu', () => {
    for (let i = 1; i <= 10; i++) tl.push(frame(i, i));
    tl.seek(3);
    expect(tl.currentFrame.t).toBe(3);
    expect(tl.atHead).toBe(false);
    tl.seekTime(7.4);
    expect(tl.currentFrame.t).toBe(8);
  });

  it('ogranicza kursor do zakresu istniejacych ramek', () => {
    for (let i = 1; i <= 3; i++) tl.push(frame(i));
    tl.seek(99);
    expect(tl.cursor).toBe(3);
    tl.seek(-5);
    expect(tl.cursor).toBe(0);
  });

  it('dopisanie ramki po cofnieciu obcina przyszlosc', () => {
    for (let i = 1; i <= 6; i++) tl.push(frame(i, i));
    tl.seek(2);
    tl.push(frame(99, 999));
    expect(tl.frames.length).toBe(4);
    expect(tl.currentFrame.observables.v).toBe(999);
  });

  it('przerzedza historie po przekroczeniu limitu, zachowujac ramki ze zdarzeniami', () => {
    const small = freshTimeline();
    small.maxFrames = 40;
    const event: SimEvent = { t: 7, code: 'x', severity: 'critical', message: 'alarm', data: {} };
    for (let i = 1; i <= 60; i++) small.push(frame(i, i, i === 7 ? [event] : []));
    expect(small.frames.length).toBeLessThanOrEqual(40);
    const kept = small.frames.flatMap((f) => f.events);
    expect(kept.some((e) => e.code === 'x')).toBe(true);
  });

  it('zwraca szereg czasowy metryki z ograniczeniem liczby punktow', () => {
    for (let i = 1; i <= 1000; i++) tl.push(frame(i, i * 2));
    const series = tl.series('v', undefined, 100);
    expect(series.length).toBeLessThanOrEqual(102);
    expect(series[0][1]).toBe(0);
    // Ostatni punkt zawsze odpowiada ostatniej ramce.
    expect(series[series.length - 1][1]).toBe(2000);
  });
});

describe('rozgalezianie rzeczywistosci', () => {
  let tl: Timeline;
  beforeEach(() => {
    tl = freshTimeline();
    for (let i = 1; i <= 10; i++) tl.push(frame(i, i));
  });

  it('nowa galaz dziedziczy historie do punktu rozgalezienia', () => {
    tl.seek(4);
    const b = tl.fork('Wariant B');
    expect(b.frames.length).toBe(5);
    expect(b.forkFrame).toBe(4);
    expect(b.parentId).toBe('b001');
    expect(tl.activeId).toBe(b.id);
    expect(tl.currentFrame.t).toBe(4);
  });

  it('zmiany w galezi nie dotykaja oryginalu', () => {
    tl.seek(4);
    const parentFrames = tl.frames.length;
    const b = tl.fork('Wariant B');
    tl.push(frame(500, 5000));
    expect(b.frames[b.frames.length - 1].observables.v).toBe(5000);
    tl.switchTo('b001', false);
    expect(tl.frames.length).toBe(parentFrames);
    expect(tl.frames[tl.frames.length - 1].observables.v).toBe(10);
  });

  it('stany ramek sa kopiowane gleboko', () => {
    tl.seek(3);
    const b = tl.fork('Wariant B');
    b.frames[2].state.vars.v = -1;
    const parent = tl.branches.get('b001')!;
    expect(parent.frames[2].state.vars.v).toBe(2);
  });

  it('przelaczanie galezi zachowuje pozycje w czasie', () => {
    tl.seek(6);
    const b = tl.fork('Wariant B');
    for (let i = 7; i <= 20; i++) tl.push(frame(i, i * 100));
    tl.switchTo('b001', true);
    expect(tl.activeId).toBe('b001');
    expect(tl.currentFrame.t).toBeLessThanOrEqual(20);
    tl.switchTo(b.id, true);
    expect(tl.activeId).toBe(b.id);
  });

  it('usuwa galaz i przepina jej potomkow', () => {
    tl.seek(5);
    const b = tl.fork('B');
    tl.seek(5);
    const c = tl.fork('C');
    expect(c.parentId).toBe(b.id);
    tl.switchTo('b001', false);
    expect(tl.remove(b.id)).toBe(true);
    expect(tl.branches.has(b.id)).toBe(false);
    expect(tl.branches.get(c.id)?.parentId).toBe('b001');
  });

  it('nie pozwala usunac ostatniej galezi', () => {
    expect(tl.remove(tl.activeId)).toBe(false);
    expect(tl.branches.size).toBe(1);
  });

  it('kazda galaz ma wlasny zestaw parametrow', () => {
    tl.seek(5);
    const b = tl.fork('B');
    b.params.p = 42;
    expect(tl.branches.get('b001')!.params.p).toBe(1);
  });
});

describe('serializacja', () => {
  it('zapis i odczyt zachowuja pelna strukture', () => {
    const tl = freshTimeline();
    for (let i = 1; i <= 8; i++) tl.push(frame(i, i));
    tl.seek(4);
    tl.fork('Wariant B');
    tl.push(frame(100, 1000));

    const json = JSON.parse(JSON.stringify(tl.toJSON()));
    const restored = Timeline.fromJSON(json);

    expect(restored.branches.size).toBe(2);
    expect(restored.activeId).toBe(tl.activeId);
    expect(restored.frames.length).toBe(tl.frames.length);
    expect(restored.currentFrame.observables.v).toBe(1000);
  });

  it('po odczycie nowe galezie nie kolidują identyfikatorami', () => {
    const tl = freshTimeline();
    for (let i = 1; i <= 5; i++) tl.push(frame(i));
    tl.fork('B');
    const restored = Timeline.fromJSON(JSON.parse(JSON.stringify(tl.toJSON())));
    const fresh = restored.fork('C');
    expect(restored.branches.has(fresh.id)).toBe(true);
    expect([...restored.branches.keys()].filter((k) => k === fresh.id).length).toBe(1);
    expect(restored.branches.size).toBe(3);
  });

  it('odrzuca dane bez galezi', () => {
    expect(() => Timeline.fromJSON({ activeId: 'x', branches: [] })).toThrow();
  });
});

describe('dziennik i zdarzenia', () => {
  it('gromadzi zdarzenia wszystkich ramek aktywnej galezi', () => {
    const tl = freshTimeline();
    const ev = (t: number): SimEvent => ({ t, code: `e${t}`, severity: 'warning', message: `zdarzenie ${t}`, data: {} });
    for (let i = 1; i <= 5; i++) tl.push(frame(i, i, i % 2 === 0 ? [ev(i)] : []));
    const events = tl.events();
    expect(events.length).toBe(2);
    expect(events.map((e) => e.code)).toEqual(['e2', 'e4']);
  });

  it('dziennik jest przypisany do galezi', () => {
    const tl = freshTimeline();
    tl.log({ t: 0, kind: 'action', text: 'akcja w galezi A' });
    for (let i = 1; i <= 3; i++) tl.push(frame(i));
    tl.fork('B');
    tl.log({ t: 3, kind: 'action', text: 'akcja w galezi B' });
    expect(tl.active.log.some((l) => l.text.includes('galezi B'))).toBe(true);
    expect(tl.branches.get('b001')!.log.length).toBe(1);
  });
});
