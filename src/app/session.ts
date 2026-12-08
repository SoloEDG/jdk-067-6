import type { Action, Point, QueuedCommand, Tape } from '../shared/document';
import { roundLimit, roundTicks } from '../shared/clock';
import { actionLabel, nextOpportunityTick, zoneAtPoint } from '../shared/clockwork';
import { makeTape, replaceInterval, type Interval } from '../features/recording';
import { routeTo, station } from '../features/scene';
import { advanceTurn, initialTurn, runActions, type Turn } from './turn';
import { makeQueuedCommand } from '../features/clockworks/lib/command';
import { recordLostCommand, recordQueuedCommand } from '../features/clockworks/lib/events';

type Editing = Readonly<{ tape: Tape; interval: Interval }>;
type Recording = Readonly<{
  active: number;
  turn: Turn;
  pending: QueuedCommand | null;
  inputSeq: number;
  paused: boolean;
  edit?: Editing;
}>;
type Review = Readonly<{ active: number; tick: number }>;
export type Session = Readonly<{
  tapes: readonly Tape[];
  recording: Recording | null;
  review: Review | null;
  message: string;
}>;

type Command = { type: 'start' | 'reset' | 'cancel-edit' | 'tick' | 'wait-out' | 'pause' }
  | { type: 'queue'; action: Action }
  | { type: 'route'; point: Point }
  | { type: 'select'; id: number }
  | { type: 'seek'; tick: number }
  | { type: 'edit'; id: number; interval: Interval };

export const initialSession: Session = { tapes: [], recording: null, review: null, message: '' };

export function sessionReducer(session: Session, command: Command): Session {
  const recording = session.recording;
  switch (command.type) {
    case 'reset': return initialSession;
    case 'start': {
      const active = session.tapes.length + 1;
      if (recording || active > roundLimit) return session;
      return {
        ...session,
        recording: { active, turn: initialTurn(active), pending: null, inputSeq: 0, paused: false },
        review: null,
        message: '',
      };
    }
    case 'cancel-edit':
      if (!recording?.edit) return session;
      return { ...session, recording: null, message: '已取消重录' };
    case 'pause':
      return recording ? { ...session, recording: { ...recording, paused: !recording.paused } } : session;
    case 'queue':
      return recording && !recording.paused
        ? enqueueAction(session, recording, command.action)
        : session;
    case 'route': {
      if (!recording || recording.paused) return session;
      const world = recording.turn.world;
      const actor = world.actors[recording.active - 1];
      const path = routeTo(station, world.gates, actor.position, command.point);
      if (!path) {
        return {
          ...session,
          message: '路线受阻。请等待对应闸门开启，或选择相邻可通行格。',
        };
      }
      if (path.length === 0) return session;
      return enqueueAction(session, recording, path[0]);
    }
    case 'tick':
      return recording && !recording.paused ? nextTick(session, recording) : session;
    case 'wait-out': {
      if (!recording) return session;
      const cancelled = cancelPending(session, recording, 'cancelled', '选择等待至段末，旧的排队指令已取消');
      const cancelledRecording = cancelled.recording!;
      let next: Session = {
        ...cancelled,
        recording: { ...cancelledRecording, pending: null, paused: false },
      };
      while (next.recording) next = nextTick(next, next.recording);
      return next;
    }
    case 'select':
      return recording ? session : { ...session, review: { active: command.id, tick: roundTicks }, message: '' };
    case 'seek':
      return recording || !session.review ? session
        : { ...session, review: { ...session.review, tick: command.tick } };
    case 'edit': {
      const tape = session.tapes[command.id - 1];
      if (recording || !tape) return session;
      const prefix = tape.frames.slice(0, command.interval.start).map(frame => frame.action);
      const turn = runActions(session.tapes.slice(0, tape.id - 1), prefix).at(-1)!;
      return {
        ...session,
        recording: {
          active: tape.id,
          turn,
          pending: null,
          inputSeq: 0,
          paused: false,
          edit: { tape, interval: command.interval },
        },
        message: '正在重录选段。',
      };
    }
  }
}

export function reviewTurns(tapes: readonly Tape[], active: number) {
  const tape = tapes[active - 1];
  return runActions(tapes.slice(0, active - 1), tape.frames.map(frame => frame.action), tape);
}

function enqueueAction(session: Session, recording: Recording, action: Action): Session {
  const actor = recording.turn.world.actors[recording.active - 1];
  if (!actor) return session;

  const sequence = recording.inputSeq + 1;
  const command = makeQueuedCommand(
    recording.active,
    action,
    recording.turn.world.tick,
    sequence,
  );

  let world = recording.turn.world;
  if (recording.pending) {
    world = recordLostCommand(
      world,
      station,
      actor,
      recording.pending,
      'replaced',
      `新指令「${actionLabel(action)}」替换了尚未执行的「${actionLabel(recording.pending.action)}」`,
    );
  }
  world = recordQueuedCommand(world, station, actor, command);

  const zone = zoneAtPoint(station, actor.position);
  const windowTick = nextOpportunityTick(zone, world.tick);
  const schedule = action === 'interact' || action === 'wait'
    ? '互动将在下一模拟拍处理'
    : zone === 'blue'
      ? `蓝区下一移动窗口为第 ${windowTick} 拍`
      : '红区下一拍即可移动';

  return {
    ...session,
    recording: {
      ...recording,
      turn: { ...recording.turn, world },
      pending: command,
      inputSeq: sequence,
    },
    message: `已排队「${actionLabel(action)}」。${schedule}；每个角色至多保留一条未执行指令。`,
  };
}

function cancelPending(
  session: Session,
  recording: Recording,
  reason: string,
  detail: string,
): Session {
  if (!recording.pending) {
    return { ...session, recording: { ...recording, pending: null } };
  }
  const actor = recording.turn.world.actors[recording.active - 1];
  const world = recordLostCommand(
    recording.turn.world,
    station,
    actor,
    recording.pending,
    reason,
    detail,
  );
  return {
    ...session,
    recording: {
      ...recording,
      turn: { ...recording.turn, world },
      pending: null,
    },
  };
}

function nextTick(session: Session, recording: Recording): Session {
  const past = session.tapes.slice(0, recording.active - 1);
  const turn = advanceTurn(recording.turn, past, recording.pending);
  const livePending = turn.pending[recording.active] ?? null;
  const stop = recording.edit?.interval.end ?? roundTicks;

  if (turn.world.tick < stop) {
    return {
      ...session,
      recording: { ...recording, turn, pending: livePending },
    };
  }

  let tape = makeTape(recording.active, turn.recorded);
  if (recording.edit) {
    const { interval } = recording.edit;
    const updated = replaceInterval(recording.edit.tape, interval, turn.recorded.slice(interval.start));
    const replayed = runActions(past, updated).at(-1)!;
    tape = makeTape(recording.active, replayed.recorded);
  }
  const tapes = [...session.tapes];
  tapes[recording.active - 1] = tape;
  return {
    tapes,
    recording: null,
    review: { active: tapes.length, tick: roundTicks },
    message: recording.edit ? '已替换选段，并使用同一套边界时钟重新回放后续分身。' : '本轮已保存。',
  };
}
