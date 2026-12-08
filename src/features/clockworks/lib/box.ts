import type { Actor, QueuedCommand, ZoneId } from '../../../shared/document';
import { zoneAtPoint } from '../../../shared/clockwork';
import { samePoint, withinReach } from '../../../shared/grid';
import type { Level } from '../../../shared/document';

export type BoxPickupCandidate = Readonly<{
  actor: Actor;
  command: QueuedCommand;
  side: ZoneId;
  queuedTick: number;
}>;

export function createBoxCandidate(
  level: Level,
  actor: Actor,
  command: QueuedCommand,
): BoxPickupCandidate | undefined {
  if (command.action !== 'interact') return undefined;
  if (!withinReach(actor.position, level.boundaryBox)) return undefined;
  return {
    actor,
    command,
    side: zoneAtPoint(level, actor.position),
    queuedTick: command.queuedTick,
  };
}

/**
 * Same-beat box requests are ordered by oldest queue time first. Equal wait
 * times are broken by the earlier recording round, which is actor/tape id.
 */
export function chooseBoxPickup(candidates: readonly BoxPickupCandidate[]): BoxPickupCandidate | undefined {
  return [...candidates].sort((a, b) =>
    a.queuedTick - b.queuedTick || a.actor.id - b.actor.id,
  )[0];
}

export function isAtBox(point: Actor['position'], level: Level): boolean {
  return samePoint(point, level.boundaryBox) || withinReach(point, level.boundaryBox);
}
