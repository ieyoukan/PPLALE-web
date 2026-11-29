'use client';

// 卓の移動：今の卓が横へ出ていき、次の卓が反対側から入ってくる。カメラは飛ばさない。
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

type Listener = (direction: 1 | -1, request: Promise<unknown>) => void;
const listeners = new Set<Listener>();

/** Starts the move to another table: the current one slides out towards `-direction` while `request` goes. */
export function moveTable(direction: 1 | -1, request: Promise<unknown>) {
  for (const listener of listeners) listener(direction, request);
  return request;
}

/**
 * - `out`: the old table slides away (the view stays the old one until it is gone);
 * - `wait`: hidden, the new table is being drawn (its board staged, the camera set without a flight);
 * - `in`: the new table slides in.
 */
export type SlidePhase = 'idle' | 'out' | 'wait' | 'in';
export interface Slide { phase: SlidePhase; direction: 1 | -1; id: number }

/**
 * Holds the view of the table being left until it has slid away, then lets the next table's view
 * through. A table change nobody asked for here (a tournament call) slides in without the way out.
 */
export function useTableSlide<V>(view: V, tableOf: (view: V) => number) {
  const [slide, setSlide] = useState<Slide>({ phase: 'idle', direction: 1, id: 0 });
  const [held, setHeld] = useState<V | null>(null);
  const live = useRef(view);
  useLayoutEffect(() => { live.current = view; }, [view]);
  const gone = useRef(false), settled = useRef(false), from = useRef(tableOf(view)), move = useRef(0);

  // The next table goes on once the old one has gone and its view has come (or the request settled without one).
  const finishOut = useCallback(() => {
    const moved = tableOf(live.current) !== from.current;
    if (!gone.current || !moved && !settled.current) return;
    gone.current = false;
    setHeld(null);
    // The way back, when the request failed or led nowhere: the same table returns from where it went.
    setSlide(s => s.phase === 'out' ? { ...s, phase: moved ? 'wait' : 'in', direction: moved ? s.direction : -s.direction as 1 | -1 } : s);
  }, [tableOf]);

  useEffect(() => {
    const listener: Listener = (direction, request) => {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const id = ++move.current;
      gone.current = false; settled.current = false; from.current = tableOf(live.current);
      setHeld(live.current);
      setSlide(s => ({ phase: 'out', direction, id: s.id + 1 }));
      const settle = () => { if (move.current === id) { settled.current = true; finishOut(); } };
      // The view of the new table may come a moment after the answer.
      void request.then(() => setTimeout(settle, 500), () => setTimeout(settle, 500));
      // A request that never answers does not keep the room away.
      setTimeout(settle, 4000);
    };
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, [tableOf, finishOut]);

  const table = tableOf(view);
  useLayoutEffect(() => { finishOut(); }, [table, finishOut]);
  // Moved by someone else: no way out to show, only the way in.
  const [shownTable, setShownTable] = useState(table);
  if (slide.phase === 'idle' && held === null && table !== shownTable) {
    setShownTable(table);
    if (typeof window !== 'undefined' && !matchMedia('(prefers-reduced-motion: reduce)').matches) setSlide(s => ({ phase: 'wait', direction: table > shownTable ? 1 : -1, id: s.id + 1 }));
  }
  if (slide.phase !== 'out' && held === null && table !== shownTable) setShownTable(table);

  const out = useCallback(() => { gone.current = true; finishOut(); }, [finishOut]);
  const ready = useCallback(() => setSlide(s => s.phase === 'wait' ? { ...s, phase: 'in' } : s), []);
  const done = useCallback(() => setSlide(s => s.phase === 'in' ? { ...s, phase: 'idle' } : s), []);
  return { view: held ?? view, slide, out, ready, done };
}
