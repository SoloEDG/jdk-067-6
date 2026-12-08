import type { Gate, World } from '../../../shared/document';

export function gateTelemetry(world: World) {
  return (['A', 'B'] as const).map((id: Gate) => ({
    id,
    open: world.gates[id],
    label: world.gates[id] ? '已开启' : '已关闭',
  }));
}

export function beaconTelemetry(world: World, active: number) {
  const beacon = world.beacon;
  if ('box' in beacon) {
    return beacon.placedBy ? `交接盒内 · 轮次 ${beacon.placedBy} 放入` : '位于边界交接盒';
  }
  if ('position' in beacon) return '位于地面';
  return beacon.holder === active ? '当前角色持有' : `分身 ${beacon.holder} 持有`;
}
