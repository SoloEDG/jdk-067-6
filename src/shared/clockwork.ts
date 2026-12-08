import type { Level, Point, ZoneId } from './document';

export const zoneClock: Record<ZoneId, { period: number; name: string; cadence: string; short: string }> = {
  blue: {
    period: 2,
    name: '蓝区',
    short: '蓝',
    cadence: '每两步才接收一次移动',
  },
  red: {
    period: 1,
    name: '红区',
    short: '红',
    cadence: '每一步都可以移动',
  },
};

/**
 * The boundary box is the last blue-side threshold cell. The edge after it is
 * the blue/red boundary, so a move leaving that cell is judged by blue clock.
 */
export function zoneAtPoint(level: Level, point: Point): ZoneId {
  return point.x <= level.boundaryBox.x ? 'blue' : 'red';
}

/**
 * Simulation tick 1 is step index 0. Blue windows are therefore ticks
 * 1, 3, 5, ...: two accepted moments are always two ticks apart.
 */
export function isZoneOpportunity(zone: ZoneId, tick: number): boolean {
  const period = zoneClock[zone].period;
  if (period === 1) return true;
  const stepIndex = tick - 1;
  return stepIndex >= 0 && stepIndex % period === 0;
}

export function nextOpportunityTick(zone: ZoneId, currentTick: number): number {
  let tick = currentTick + 1;
  while (!isZoneOpportunity(zone, tick)) tick += 1;
  return tick;
}

export function opportunityAtNextTick(zone: ZoneId, currentTick: number): boolean {
  return isZoneOpportunity(zone, currentTick + 1);
}

export function waitBeats(queuedTick: number, resolvedTick: number): number {
  return Math.max(0, resolvedTick - queuedTick);
}

export function actionLabel(action: string): string {
  switch (action) {
    case 'up': return '向上';
    case 'down': return '向下';
    case 'left': return '向左';
    case 'right': return '向右';
    case 'interact': return '信标互动';
    case 'wait': return '原地等待';
    default: return action;
  }
}

export function sideLabel(side: ZoneId | 'boundary'): string {
  if (side === 'boundary') return '界盒';
  return zoneClock[side].name;
}
