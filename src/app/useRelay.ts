import { useEffect, useMemo, useReducer } from 'react';
import { tickMs } from '../shared/clock';
import type { Action, Direction, Point, QueuedCommand } from '../shared/document';
import { addDirection } from '../shared/grid';
import { initialSession, reviewTurns, sessionReducer } from './session';
import { initialTurn } from './turn';

const keyActions: Record<string, Action> = {
  arrowup: 'up', w: 'up',
  arrowdown: 'down', s: 'down',
  arrowleft: 'left', a: 'left',
  arrowright: 'right', d: 'right',
  e: 'interact',
};

const directions = new Set<Action>(['up', 'down', 'left', 'right']);

export function useRelay() {
  const [session, dispatch] = useReducer(sessionReducer, initialSession);
  const { recording, review } = session;
  const running = recording !== null && !recording.paused;

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => dispatch({ type: 'tick' }), tickMs);
    return () => window.clearInterval(timer);
  }, [running]);

  useEffect(() => {
    if (!running) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.target instanceof HTMLInputElement) return;
      const action = keyActions[event.key.toLowerCase()];
      if (!action) return;
      event.preventDefault();
      // OS key repeat is not a new input; one physical press enqueues once.
      if (event.repeat) return;
      dispatch({ type: 'queue', action });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [running]);

  const reviewedId = review?.active;
  const turns = useMemo(() => reviewedId ? reviewTurns(session.tapes, reviewedId) : null,
    [session.tapes, reviewedId]);
  const active = recording?.active ?? review?.active ?? 1;
  const turn = recording?.turn ?? (review && turns?.[review.tick]) ?? initialTurn(active);
  const divergences = recording ? turn.divergences : (turns?.at(-1)?.divergences ?? []);
  const pending: QueuedCommand | null = recording?.pending ?? null;
  const current: Point = turn.world.actors[active - 1]?.position ?? turn.world.actors[0].position;
  const route: readonly Point[] = pending && directions.has(pending.action)
    ? [addDirection(current, pending.action as Direction)]
    : [];

  return { session, dispatch, turn, divergences, active, running, pending, route };
}
