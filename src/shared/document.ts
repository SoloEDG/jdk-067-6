export type Point = Readonly<{ x: number; y: number }>;
export type Direction = 'up' | 'down' | 'left' | 'right';
export type Gate = 'A' | 'B';
export type ZoneId = 'blue' | 'red';
export type Action = 'wait' | 'interact' | Direction;
export type Actor = Readonly<{ id: number; position: Point }>;

export type Beacon =
  | { position: Point }
  | { holder: number }
  | { box: Point; placedBy: number | null };

export type Handoff = Readonly<{ from: number; to: number; tick: number }>;

export type ZoneClockSpec = Readonly<{
  id: ZoneId;
  name: string;
  /** Blue accepts movement on every second simulation step; red accepts it every step. */
  period: number;
  cadence: string;
}>;

export type Level = Readonly<{
  name: string;
  map: readonly string[];
  spawn: Point;
  beacon: Point;
  exit: Point;
  gates: Record<Gate, Point>;
  plates: Record<Gate, Point>;
  zones: Record<ZoneId, ZoneClockSpec>;
  /** Shared handoff box sitting on the vertical fast/slow boundary. */
  boundaryBox: Point;
}>;

export type Outcome =
  | { kind: 'wait' | 'move' | 'wall' | 'pick' | 'drop' | 'miss' }
  | { kind: 'gate'; gate: Gate }
  | { kind: 'take'; from: number }
  | { kind: 'box-place' }
  | { kind: 'box-pick'; from?: number }
  | { kind: 'box-lost'; reason: 'arbitration' | 'unreachable' | 'replaced'; winner?: number }
  | { kind: 'clock-wait'; zone: ZoneId; nextTick: number };

export type QueuedCommand = Readonly<{
  id: string;
  action: Action;
  /** Completed world tick at which the input was received. */
  queuedTick: number;
  sequence: number;
}>;

export type BoundaryEventKind = 'queued' | 'executed' | 'lost';
export type BoundaryEvent = Readonly<{
  id: number;
  tick: number;
  kind: BoundaryEventKind;
  side: ZoneId | 'boundary';
  actorId: number;
  round: number;
  action: Action;
  title: string;
  detail: string;
  requestId?: string;
  waitTicks?: number;
  reason?: string;
}>;

export type FrameClock = Readonly<{
  zone: ZoneId;
  due: boolean;
  queuedTick: number;
  commandId: string;
  nextTick?: number;
}>;

export type Frame = Readonly<{
  action: Action;
  position: Point;
  outcome: Outcome;
  clock?: FrameClock;
}>;

export type Tape = Readonly<{ id: number; frames: readonly Frame[] }>;
export type World = Readonly<{
  tick: number;
  actors: readonly Actor[];
  beacon: Beacon;
  gates: Record<Gate, boolean>;
  handoffs: readonly Handoff[];
  won: boolean;
  boundaryEvents: readonly BoundaryEvent[];
  eventSeq: number;
}>;
