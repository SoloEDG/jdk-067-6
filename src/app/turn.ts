import type {
  Action,
  Actor,
  Frame,
  Outcome,
  QueuedCommand,
  Tape,
  World,
  ZoneId,
} from '../shared/document';
import { addDirection } from '../shared/grid';
import { firstDivergence, type Divergence } from '../features/echoes';
import { reachedExit } from '../features/goals';
import { gatePower, interactWithBeacon } from '../features/mechanisms';
import { obstruction, station } from '../features/scene';
import {
  actionLabel,
  isZoneOpportunity,
  nextOpportunityTick,
  waitBeats,
  zoneAtPoint,
} from '../shared/clockwork';
import { chooseBoxPickup, createBoxCandidate } from '../features/clockworks/lib/box';
import {
  hasQueuedEvent,
  recordExecutedCommand,
  recordLostCommand,
  recordQueuedCommand,
} from '../features/clockworks/lib/events';

export type Turn = Readonly<{
  world: World;
  recorded: readonly Frame[];
  divergences: readonly Divergence[];
  pending: Readonly<Record<number, QueuedCommand>>;
}>;

export type StepInput = Action | QueuedCommand | null | undefined;

export function initialTurn(active: number): Turn {
  const actors = Array.from({ length: active }, (_, index) => ({ id: index + 1, position: station.spawn }));
  return {
    world: {
      tick: 0,
      actors,
      beacon: { position: station.beacon },
      gates: { A: false, B: false },
      handoffs: [],
      won: false,
      boundaryEvents: [],
      eventSeq: 0,
    },
    recorded: [],
    divergences: [],
    pending: {},
  };
}

export function advanceTurn(previous: Turn, past: readonly Tape[], input: StepInput, reference?: Tape): Turn {
  const tick = previous.world.tick + 1;
  let world: World = { ...previous.world, tick };
  const divergences = [...previous.divergences];
  let recorded = previous.recorded;
  const pending: Record<number, QueuedCommand> = { ...previous.pending };
  const liveActorId = world.actors.length;

  const commands = new Map<number, QueuedCommand | null>();
  for (const actor of world.actors) {
    const tape = past[actor.id - 1];
    if (tape) {
      const frame = tape.frames[tick - 1];
      commands.set(actor.id, frame
        ? {
            id: frame.clock?.commandId ?? `echo-${tape.id}-${tick}-${actor.id}`,
            action: frame.action,
            queuedTick: frame.clock?.queuedTick ?? Math.max(0, tick - 1),
            sequence: tick,
          }
        : null);
    } else if (actor.id === liveActorId) {
      const command = normalizeInput(input, tick, previous.world.tick);
      commands.set(actor.id, command);
      if (command) pending[actor.id] = command;
      else delete pending[actor.id];
    } else {
      commands.set(actor.id, null);
    }
  }

  // Queue moments are part of the same deterministic clock step as execution.
  for (const actor of world.actors) {
    const command = commands.get(actor.id);
    if (command && command.action !== 'wait' && !hasQueuedEvent(world, command.id)) {
      world = recordQueuedCommand(world, station, actor, command);
    }
  }

  const boxFrames = new Map<number, Frame>();
  const candidates = world.actors
    .map(actor => ({ actor, command: commands.get(actor.id) }))
    .filter((entry): entry is { actor: Actor; command: QueuedCommand } => Boolean(entry.command))
    .map(entry => createBoxCandidate(station, entry.actor, entry.command))
    .filter((candidate): candidate is NonNullable<typeof candidate> => Boolean(candidate))
    .filter(candidate => 'box' in world.beacon);

  if (candidates.length > 0) {
    const winner = chooseBoxPickup(candidates)!;
    const result = interactWithBeacon(world, winner.actor, station.boundaryBox);
    world = result.world;
    world = recordExecutedCommand(
      world,
      station,
      winner.actor,
      winner.command,
      describeBoxGrant(winner.actor.id, winner.command, candidates.length, winner.queuedTick, tick, result.outcome),
    );
    boxFrames.set(winner.actor.id, clockFrame(
      winner.command.action,
      winner.actor.position,
      result.outcome,
      winner.command,
      tick,
      winner.side,
      true,
    ));
    delete pending[winner.actor.id];

    for (const candidate of candidates) {
      if (candidate.actor.id === winner.actor.id) continue;
      const outcome: Outcome = { kind: 'box-lost', reason: 'arbitration', winner: winner.actor.id };
      world = recordLostCommand(
        world,
        station,
        candidate.actor,
        candidate.command,
        'arbitration',
        `同拍取用排序落后：已等待 ${waitBeats(candidate.queuedTick, tick)} 拍；` +
          `轮次 ${winner.actor.id} 的请求等待 ${waitBeats(winner.queuedTick, tick)} 拍并优先`,
      );
      boxFrames.set(candidate.actor.id, clockFrame(
        candidate.command.action,
        candidate.actor.position,
        outcome,
        candidate.command,
        tick,
        candidate.side,
        true,
      ));
      delete pending[candidate.actor.id];
    }
  }

  for (const actor of world.actors) {
    const tape = past[actor.id - 1];
    const command = commands.get(actor.id) ?? null;
    let frame: Frame;

    const boxFrame = boxFrames.get(actor.id);
    if (boxFrame) {
      frame = boxFrame;
    } else if (!command || command.action === 'wait') {
      const result = act(world, actor, 'wait');
      world = result.after;
      frame = result.frame;
    } else {
      const zone = zoneAtPoint(station, actor.position);
      // Movement is the only command whose cadence is explicitly split by
      // zone. Interaction still reaches the boundary arbitration on this beat.
      const due = command.action === 'interact' || isZoneOpportunity(zone, tick);
      if (!due) {
        const nextTick = nextOpportunityTick(zone, tick);
        frame = clockFrame(
          command.action,
          actor.position,
          { kind: 'clock-wait', zone, nextTick },
          command,
          tick,
          zone,
          false,
          nextTick,
        );
      } else {
        const result = act(world, actor, command.action);
        world = result.after;
        frame = clockFrame(
          command.action,
          result.frame.position,
          result.frame.outcome,
          command,
          tick,
          zone,
          true,
        );
        delete pending[actor.id];

        if (result.frame.outcome.kind === 'miss' && command.action === 'interact') {
          world = recordLostCommand(
            world,
            station,
            actor,
            command,
            'unreachable',
            '互动没有可取用的信标，或目标已离开交接范围',
          );
        } else {
          world = recordExecutedCommand(
            world,
            station,
            actor,
            command,
            describeExecution(command.action, actor, result.frame, zone, tick),
          );
        }
      }
    }

    if (!tape) recorded = [...recorded, frame];
    const baseline = tape ?? reference;
    if (baseline && !divergences.some(entry => entry.actor === actor.id)) {
      const difference = firstDivergence(baseline, world.tick, frame);
      if (difference) divergences.push(difference);
    }
  }

  const live = world.actors.length;
  world = { ...world, won: world.won || reachedExit(station, world, live) };
  return { world, recorded, divergences, pending };
}

export function runActions(past: readonly Tape[], actions: readonly Action[], reference?: Tape): Turn[] {
  const turns = [initialTurn(past.length + 1)];
  for (const action of actions) {
    turns.push(advanceTurn(turns[turns.length - 1], past, action, reference));
  }
  return turns;
}

function normalizeInput(input: StepInput, tick: number, previousTick: number): QueuedCommand | null {
  if (!input) return null;
  if (typeof input === 'object') return input;
  return {
    id: `input-${tick}-${previousTick}-${input}`,
    action: input,
    queuedTick: previousTick,
    sequence: tick,
  };
}

function clockFrame(
  action: Action,
  position: Frame['position'],
  outcome: Outcome,
  command: QueuedCommand,
  tick: number,
  zone: ZoneId,
  due: boolean,
  nextTick?: number,
): Frame {
  return {
    action,
    position,
    outcome,
    clock: {
      zone,
      due,
      queuedTick: command.queuedTick,
      commandId: command.id,
      ...(nextTick ? { nextTick } : {}),
    },
  };
}

function describeExecution(
  action: Action,
  actor: Actor,
  frame: Frame,
  zone: ReturnType<typeof zoneAtPoint>,
  tick: number,
): string {
  const route = `(${actor.position.x},${actor.position.y}) → (${frame.position.x},${frame.position.y})`;
  if (action === 'interact') {
    if (frame.outcome.kind === 'box-place') return `在边界交接盒放入信标 · ${route}`;
    if (frame.outcome.kind === 'pick') return `拾取信标 · ${route}`;
    if (frame.outcome.kind === 'take') return `从轮次 ${frame.outcome.from} 接过信标 · ${route}`;
    if (frame.outcome.kind === 'drop') return `放下信标 · ${route}`;
    if (frame.outcome.kind === 'miss') return `互动未找到信标 · ${route}`;
    return `信标互动完成 · ${route}`;
  }
  if (frame.outcome.kind === 'move') {
    const crossed = zoneAtPoint(station, frame.position) !== zone;
    return `${actionLabel(action)}执行${crossed ? '并跨越快慢边界' : ''} · ${route} · 第${tick}拍 ${zone === 'blue' ? '蓝区窗口' : '红区节拍'}`;
  }
  if (frame.outcome.kind === 'wall') return `${actionLabel(action)}被墙壁阻挡 · ${route}`;
  if (frame.outcome.kind === 'gate') return `${actionLabel(action)}被闸门 ${frame.outcome.gate} 阻挡 · ${route}`;
  return `${actionLabel(action)}已处理 · ${route}`;
}

function describeBoxGrant(
  winnerId: number,
  command: QueuedCommand,
  candidateCount: number,
  queuedTick: number,
  tick: number,
  outcome: Outcome,
): string {
  const wait = waitBeats(queuedTick, tick);
  const arbitration = candidateCount > 1
    ? `经同拍仲裁优先（等待 ${wait} 拍）`
    : `唯一交接盒请求（等待 ${wait} 拍）`;
  if (outcome.kind === 'take' && outcome.from) {
    return `从交接盒取得信标，完成轮次 ${outcome.from} → 轮次 ${winnerId} 交接；${arbitration}`;
  }
  return `轮次 ${winnerId} 从交接盒取得信标；${arbitration}`;
}

function act(world: World, actor: Actor, action: Action): { after: World; frame: Frame } {
  if (action === 'wait') return { after: world, frame: { action, position: actor.position, outcome: { kind: 'wait' } } };
  if (action === 'interact') {
    const result = interactWithBeacon(world, actor, station.boundaryBox);
    return { after: result.world, frame: { action, position: actor.position, outcome: result.outcome } };
  }
  const target = addDirection(actor.position, action);
  const blocked = obstruction(station, world.gates, target);
  if (blocked) return { after: world, frame: { action, position: actor.position, outcome: blocked } };
  const actors = world.actors.map(other => other.id === actor.id ? { ...other, position: target } : other);
  return {
    after: { ...world, actors, gates: gatePower(station, actors) },
    frame: { action, position: target, outcome: { kind: 'move' } },
  };
}
