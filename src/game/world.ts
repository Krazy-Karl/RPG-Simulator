import { MAP_H, MAP_W } from "../config";
import type { Item } from "./items";
import { fbm, mulberry32 } from "./noise";
import { findPath, type Point } from "./pathfinding";

export type Terrain = "grass" | "sand" | "water" | "rocky";
export type ObjType = "tree" | "rock" | "bush";

export interface WorldObject {
  type: ObjType;
  x: number;
  y: number;
  /** Buisson : porte des baies ? */
  berries?: boolean;
  /** Buisson : minute de jeu à laquelle les baies repoussent. */
  regrowAt?: number;
}

/** Ce que rapporte chaque élément récoltable, et le temps nécessaire (ms à x1). */
export const HARVEST: Record<ObjType, { item: Item; n: number; ms: number; verb: string }> = {
  tree: { item: "wood", n: 3, ms: 1800, verb: "Coupe du bois" },
  rock: { item: "stone", n: 2, ms: 2600, verb: "Extrait de la pierre" },
  bush: { item: "food", n: 3, ms: 900, verb: "Cueille des baies" },
};

export function isHarvestable(o: WorldObject | undefined) {
  return !!o && (o.type !== "bush" || !!o.berries);
}

export const key = (p: Point) => `${p.x},${p.y}`;

/** Données du monde (terrain, objets, cases bloquées par des bâtiments). Indépendant de l'affichage. */
export class World {
  terrain: Terrain[][] = [];
  objects = new Map<string, WorldObject>();
  private blocked = new Uint8Array(MAP_W * MAP_H);
  spawn: Point = { x: 0, y: 0 };

  constructor(readonly seed: number) {
    const rand = mulberry32(seed);

    // Relief (eau, sable, herbe, rocaille) et humidité (forêts)
    const moist: number[][] = [];
    for (let y = 0; y < MAP_H; y++) {
      const row: Terrain[] = [];
      const mrow: number[] = [];
      for (let x = 0; x < MAP_W; x++) {
        const e = fbm(x / 16, y / 16, seed);
        mrow.push(fbm(x / 11 + 50, y / 11 + 50, seed + 7));
        row.push(e < 0.34 ? "water" : e < 0.38 ? "sand" : e > 0.67 ? "rocky" : "grass");
      }
      this.terrain.push(row);
      moist.push(mrow);
    }

    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        const t = this.terrain[y][x];
        const m = moist[y][x];
        const r = rand();
        if (t === "grass") {
          if (m > 0.52 && r < (m - 0.45) * 1.3) this.put("tree", x, y);
          else if (r > 0.975) this.put("bush", x, y);
          else if (r < 0.006) this.put("rock", x, y);
        } else if (t === "rocky" && r < 0.32) {
          this.put("rock", x, y);
        }
      }
    }

    this.spawn = this.findSpawn();
    this.prepareCamp(rand);
  }

  private put(type: ObjType, x: number, y: number) {
    this.objects.set(`${x},${y}`, { type, x, y, berries: type === "bush" ? true : undefined });
  }

  /** Point de départ : la case d'herbe la plus proche du centre dans la plus grande zone de terre. */
  private findSpawn(): Point {
    const comp = new Int32Array(MAP_W * MAP_H).fill(-1);
    let best = -1;
    let bestSize = 0;
    let id = 0;
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        if (this.terrain[y][x] === "water" || comp[y * MAP_W + x] !== -1) continue;
        let size = 0;
        const stack = [y * MAP_W + x];
        comp[y * MAP_W + x] = id;
        while (stack.length) {
          const c = stack.pop()!;
          size++;
          const cx = c % MAP_W;
          const cy = (c / MAP_W) | 0;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
            const n = ny * MAP_W + nx;
            if (comp[n] === -1 && this.terrain[ny][nx] !== "water") {
              comp[n] = id;
              stack.push(n);
            }
          }
        }
        if (size > bestSize) {
          bestSize = size;
          best = id;
        }
        id++;
      }
    }
    let spawn = { x: MAP_W >> 1, y: MAP_H >> 1 };
    let bestD = Infinity;
    for (let y = 4; y < MAP_H - 4; y++) {
      for (let x = 4; x < MAP_W - 4; x++) {
        if (comp[y * MAP_W + x] !== best || this.terrain[y][x] !== "grass") continue;
        // On évite de camper au bord de l'eau : pénalité si de l'eau est à moins de 5 cases
        let water = 0;
        for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) if (this.terrain[y + j]?.[x + i] === "water") water++;
        const d = Math.abs(x - MAP_W / 2) + Math.abs(y - MAP_H / 2) + (water > 0 ? 40 + water : 0);
        if (d < bestD) {
          bestD = d;
          spawn = { x, y };
        }
      }
    }
    return spawn;
  }

  /** Dégage le camp et garantit quelques arbres, rochers et buissons à proximité. */
  private prepareCamp(rand: () => number) {
    const s = this.spawn;
    for (let y = s.y - 3; y <= s.y + 3; y++) {
      for (let x = s.x - 3; x <= s.x + 3; x++) {
        this.objects.delete(`${x},${y}`);
      }
    }
    const near = (type: ObjType) =>
      [...this.objects.values()].filter((o) => o.type === type && Math.abs(o.x - s.x) + Math.abs(o.y - s.y) <= 12).length;
    const want: [ObjType, number][] = [["tree", 10], ["bush", 4], ["rock", 4]];
    for (const [type, n] of want) {
      let missing = n - near(type);
      for (let tries = 0; missing > 0 && tries < 400; tries++) {
        const x = s.x + Math.round((rand() - 0.5) * 20);
        const y = s.y + Math.round((rand() - 0.5) * 20);
        if (Math.abs(x - s.x) <= 3 && Math.abs(y - s.y) <= 3) continue;
        if (!this.inBounds({ x, y }) || this.terrain[y][x] === "water" || this.objects.has(`${x},${y}`)) continue;
        this.put(type, x, y);
        missing--;
      }
    }
  }

  inBounds(p: Point) {
    return p.x >= 0 && p.y >= 0 && p.x < MAP_W && p.y < MAP_H;
  }

  objectAt(p: Point) {
    return this.objects.get(key(p));
  }

  setBlocked(x: number, y: number, w: number, h: number, v: boolean) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.blocked[j * MAP_W + i] = v ? 1 : 0;
  }

  isBlocked(p: Point) {
    return this.blocked[p.y * MAP_W + p.x] === 1;
  }

  isWalkable(p: Point) {
    return this.inBounds(p) && this.terrain[p.y][p.x] !== "water" && !this.objects.has(key(p)) && !this.isBlocked(p);
  }

  /** La case praticable la plus proche de p (p compris). */
  nearestWalkable(p: Point): Point {
    if (this.isWalkable(p)) return p;
    const path = findPath(p, (q) => this.isWalkable(q), (q) => this.inBounds(q));
    return path && path.length ? path[path.length - 1] : p;
  }
}
