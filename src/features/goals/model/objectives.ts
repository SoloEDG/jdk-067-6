import type { World } from '../../../shared/document';

export function relayProgress(world: World) {
  let last = 1;
  for (const handoff of world.handoffs) {
    if (handoff.from === last && handoff.to === last + 1) last++;
  }
  return last - 1;
}

const roundHints = [
  '蓝区是双拍钟：拾取北侧信标后，到边界盒左侧相邻格按 E 放入；再去踏板 A 守住闸门 A。',
  '分身 1 正守住踏板 A。穿过闸门 A 到边界盒红侧按 E 取用，随即把信标放回盒中，再去踏板 B 守住闸门 B。',
  '双闸门已由分身守住。从蓝区一侧到边界盒取回信标，穿过蓝红两区，把信标送到最右侧出口。',
];

export function hintForRound(round: number) {
  return roundHints[round - 1] ?? roundHints[0];
}
