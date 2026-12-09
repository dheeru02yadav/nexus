/** Layout of the decorative floating islands in both world states. */
export interface IslandDef {
  seed: number;
  radius: number;
  depth: number;
  a: [number, number, number];
  b: [number, number, number];
  crystals: number;
  pylon: boolean;
  bob: number;
}

const polar = (ang: number, r: number, y: number): [number, number, number] => [Math.sin(ang) * r, y, Math.cos(ang) * r];

export const ISLANDS: IslandDef[] = [
  { seed: 11, radius: 6, depth: 9, a: polar(0.05, 34, 9), b: polar(-0.45, 31, 21), crystals: 5, pylon: true, bob: 0.7 },
  { seed: 12, radius: 4.2, depth: 7, a: polar(1.55, 30, -6), b: polar(1.1, 38, 4), crystals: 3, pylon: false, bob: 1.1 },
  { seed: 13, radius: 7.5, depth: 12, a: polar(3.15, 32, 12), b: polar(2.7, 26, -8), crystals: 6, pylon: true, bob: 0.5 },
  { seed: 14, radius: 3.4, depth: 6, a: polar(4.7, 30, -9), b: polar(5.2, 36, 14), crystals: 3, pylon: false, bob: 1.3 },
  { seed: 15, radius: 5.2, depth: 8, a: polar(2.3, 64, 18), b: polar(1.9, 58, -4), crystals: 4, pylon: true, bob: 0.6 },
  { seed: 16, radius: 9, depth: 14, a: polar(5.6, 70, -14), b: polar(6.0, 64, 8), crystals: 7, pylon: true, bob: 0.4 },
  { seed: 17, radius: 2.6, depth: 5, a: polar(0.9, 58, 26), b: polar(0.3, 52, 30), crystals: 2, pylon: false, bob: 1.5 },
  { seed: 18, radius: 3.8, depth: 7, a: polar(3.9, 62, 22), b: polar(4.4, 70, -10), crystals: 3, pylon: false, bob: 1.0 },
];
