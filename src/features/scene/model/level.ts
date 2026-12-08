import type { Level } from '../../../shared/document';

export const station: Level = {
  name: '双钟交接站',
  map: [
    '#############',
    '#....#...#..#',
    '#....#...#..#',
    '#....#...#..#',
    '#...........#',
    '#....#...#..#',
    '#....#...#..#',
    '#....#...#..#',
    '#############',
  ],
  spawn: { x: 1, y: 4 },
  beacon: { x: 1, y: 2 },
  exit: { x: 11, y: 4 },
  gates: { A: { x: 5, y: 4 }, B: { x: 9, y: 4 } },
  plates: { A: { x: 2, y: 2 }, B: { x: 2, y: 6 } },
  zones: {
    blue: { id: 'blue', name: '蓝区', period: 2, cadence: '每两步才接收一次移动' },
    red: { id: 'red', name: '红区', period: 1, cadence: '每一步都可以移动' },
  },
  boundaryBox: { x: 5, y: 4 },
};
