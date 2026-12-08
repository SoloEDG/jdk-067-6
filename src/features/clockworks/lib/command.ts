import type { Action, QueuedCommand } from '../../../shared/document';

export function makeQueuedCommand(
  actorId: number,
  action: Action,
  queuedTick: number,
  sequence: number,
): QueuedCommand {
  return {
    id: `cmd-r${actorId}-t${queuedTick}-s${sequence}`,
    action,
    queuedTick,
    sequence,
  };
}
