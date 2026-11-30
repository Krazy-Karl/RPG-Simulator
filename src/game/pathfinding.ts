import { MAP_H, MAP_W } from "../config";

export interface Point {
  x: number;
  y: number;
}

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/**
 * Recherche en largeur (BFS) sur la grille, 4 directions.
 * Renvoie le chemin (sans la case de départ) vers la case la plus proche
 * qui satisfait `isGoal`, ou null si rien n'est atteignable.
 */
export function findPath(
  start: Point,
  isGoal: (p: Point) => boolean,
  isWalkable: (p: Point) => boolean,
  /** Passage autorisé entre deux cases voisines (relief : falaises, rampes). */
  canStep?: (a: Point, b: Point) => boolean,
): Point[] | null {
  const W = MAP_W;
  const prev = new Int32Array(W * MAP_H).fill(-2);
  const queue = new Int32Array(W * MAP_H);
  const s = start.y * W + start.x;
  prev[s] = -1;
  let head = 0;
  let tail = 0;
  queue[tail++] = s;

  while (head < tail) {
    const c = queue[head++];
    const cx = c % W;
    const cy = (c / W) | 0;
    if (isGoal({ x: cx, y: cy })) {
      const path: Point[] = [];
      for (let k = c; k !== s; k = prev[k]) path.push({ x: k % W, y: (k / W) | 0 });
      return path.reverse();
    }
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= MAP_H) continue;
      const n = ny * W + nx;
      if (prev[n] !== -2 || !isWalkable({ x: nx, y: ny })) continue;
      if (canStep && !canStep({ x: cx, y: cy }, { x: nx, y: ny })) continue;
      prev[n] = c;
      queue[tail++] = n;
    }
  }
  return null;
}

/** Prédicat : la case touche (4 directions) le rectangle x,y,w,h sans être dedans. */
export function adjacentTo(x: number, y: number, w = 1, h = 1) {
  return (p: Point) => {
    const inX = p.x >= x && p.x < x + w;
    const inY = p.y >= y && p.y < y + h;
    if (inX && inY) return false;
    return (inY && (p.x === x - 1 || p.x === x + w)) || (inX && (p.y === y - 1 || p.y === y + h));
  };
}
