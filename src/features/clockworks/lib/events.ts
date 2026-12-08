import type {
  Action,
  Actor,
  BoundaryEvent,
  BoundaryEventKind,
  QueuedCommand,
  World,
  ZoneId,
} from '../../../shared/document';
import { actionLabel, sideLabel, waitBeats, zoneAtPoint } from '../../../shared/clockwork';
import type { Level } from '../../../shared/document';

export function appendBoundaryEvent(
  world: World,
  event: Omit<BoundaryEvent, 'id'>,
): World {
  const id = world.eventSeq + 1;
  return {
    ...world,
    eventSeq: id,
    boundaryEvents: [...world.boundaryEvents, { ...event, id }],
  };
}

export function actorSide(level: Level, actor: Actor): ZoneId {
  return zoneAtPoint(level, actor.position);
}

function baseEvent(
  world: World,
  kind: BoundaryEventKind,
  level: Level,
  actor: Actor,
  command: Pick<QueuedCommand, 'id' | 'action' | 'queuedTick'>,
  title: string,
  detail: string,
  extra: Partial<BoundaryEvent> = {},
): Omit<BoundaryEvent, 'id'> {
  return {
    tick: world.tick,
    kind,
    side: actorSide(level, actor),
    actorId: actor.id,
    round: actor.id,
    action: command.action as Action,
    title,
    detail,
    requestId: command.id,
    ...extra,
  };
}

export function recordQueuedCommand(
  world: World,
  level: Level,
  actor: Actor,
  command: QueuedCommand,
  detail?: string,
): World {
  const existing = world.boundaryEvents.find(
    event => event.requestId === command.id && event.kind === 'queued',
  );
  if (existing) return world;
  const side = actorSide(level, actor);
  const defaultDetail = `${sideLabel(side)}收到「${actionLabel(command.action)}」，等待该区行动窗口`;
  return appendBoundaryEvent(world, baseEvent(world, 'queued', level, actor, command,
    '输入已排队', detail ?? defaultDetail, { tick: command.queuedTick, waitTicks: 0 }));
}

export function recordExecutedCommand(
  world: World,
  level: Level,
  actor: Actor,
  command: Pick<QueuedCommand, 'id' | 'action' | 'queuedTick'>,
  detail: string,
  extra: Partial<BoundaryEvent> = {},
): World {
  return appendBoundaryEvent(world, baseEvent(world, 'executed', level, actor, command,
    '指令执行', detail, {
      waitTicks: waitBeats(command.queuedTick, world.tick),
      ...extra,
    }));
}

export function recordLostCommand(
  world: World,
  level: Level,
  actor: Actor,
  command: Pick<QueuedCommand, 'id' | 'action' | 'queuedTick'>,
  reason: BoundaryEvent['reason'],
  detail: string,
  extra: Partial<BoundaryEvent> = {},
): World {
  return appendBoundaryEvent(world, baseEvent(world, 'lost', level, actor, command,
    '失去取用资格', detail, {
      reason,
      waitTicks: waitBeats(command.queuedTick, world.tick),
      ...extra,
    }));
}

export function hasQueuedEvent(world: World, commandId: string): boolean {
  return world.boundaryEvents.some(event => event.requestId === commandId && event.kind === 'queued');
}
