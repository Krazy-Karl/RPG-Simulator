export interface Point {
  x: number;
  y: number;
}

const DIRS: Point[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

/**
 * Recherche en largeur (BFS) sur grille, 4 directions.
 * Renvoie le chemin (sans la case de départ) vers la case la plus proche
 * qui satisfait `isGoal`, ou null si rien n'est atteignable.
 */
export function findPath(
  start: Point,
  isGoal: (p: Point) => boolean,
  isWalkable: (p: Point) => boolean,
): Point[] | null {
  const key = (p: Point) => `${p.x},${p.y}`;
  const prev = new Map<string, Point | null>([[key(start), null]]);
  const queue: Point[] = [start];

  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    if (isGoal(cur)) {
      const path: Point[] = [];
      let p: Point | null = cur;
      while (p && key(p) !== key(start)) {
        path.unshift(p);
        p = prev.get(key(p)) ?? null;
      }
      return path;
    }
    for (const d of DIRS) {
      const n = { x: cur.x + d.x, y: cur.y + d.y };
      if (prev.has(key(n)) || !isWalkable(n)) continue;
      prev.set(key(n), cur);
      queue.push(n);
    }
  }
  return null;
}
