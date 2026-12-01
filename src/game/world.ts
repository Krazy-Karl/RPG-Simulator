import { MAP_H, MAP_W } from "../config";
import type { Item } from "./items";
import { fbm, mulberry32 } from "./noise";
import { findPath, type Point } from "./pathfinding";

export type Terrain = "grass" | "sand" | "water" | "rocky" | "mountain";
export type ObjType = "tree" | "rock" | "bush" | "iron" | "gold";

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
  iron: { item: "iron", n: 2, ms: 3200, verb: "Extrait du fer" },
  gold: { item: "gold", n: 1, ms: 4200, verb: "Extrait de l'or" },
};

/** Compétence utilisée pour récolter une ressource. */
export const skillOfItem = (i: Item) => (i === "wood" ? "wood" : i === "food" ? "food" : "stone") as "wood" | "stone" | "food";

export function isHarvestable(o: WorldObject | undefined) {
  return !!o && (o.type !== "bush" || !!o.berries);
}

export const key = (p: Point) => `${p.x},${p.y}`;

/** Données du monde (terrain, objets, cases bloquées par des bâtiments). Indépendant de l'affichage. */
export class World {
  terrain: Terrain[][] = [];
  objects = new Map<string, WorldObject>();
  private blocked = new Uint8Array(MAP_W * MAP_H);
  /** Hauteur de chaque case : 0 plaine, 1 plateau. On ne change de hauteur que par une rampe. */
  height = new Uint8Array(MAP_W * MAP_H);
  /** Rampes et escaliers : relient deux hauteurs. */
  ramps = new Uint8Array(MAP_W * MAP_H);
  spawn: Point = { x: 0, y: 0 };
  /** Entrées de grotte naturelles (au pied des montagnes) : mènent au sous-sol. */
  caves: Point[] = [];

  /** Couche : 0 surface, 1 sous-sol. */
  readonly z: number;

  constructor(readonly seed: number, kind: "surface" | "under" = "surface") {
    this.z = kind === "under" ? 1 : 0;
    if (kind === "under") {
      this.generateUnder();
      return;
    }
    const rand = mulberry32(seed);

    // Relief (eau, sable, herbe, rocaille) et humidité (forêts)
    const moist: number[][] = [];
    for (let y = 0; y < MAP_H; y++) {
      const row: Terrain[] = [];
      const mrow: number[] = [];
      for (let x = 0; x < MAP_W; x++) {
        const e = fbm(x / 16, y / 16, seed);
        mrow.push(fbm(x / 11 + 50, y / 11 + 50, seed + 7));
        // Plaine (eau, sable, herbe), plateau (herbe haute, rocaille), montagne (roche pleine, à creuser)
        row.push(e < 0.34 ? "water" : e < 0.38 ? "sand" : e < 0.62 ? "grass" : e < 0.7 ? "rocky" : "mountain");
        this.height[y * MAP_W + x] = e >= 0.55 ? 1 : 0;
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
    this.addRamps(rand);
    this.addCaves(rand);
  }

  /** Quelques entrées de grotte au pied des montagnes, à distance du camp. */
  private addCaves(rand: () => number) {
    // Seulement là où l'on peut marcher depuis le camp (arbres, rochers et falaises compris)
    const reach = new Uint8Array(MAP_W * MAP_H);
    const stack = [this.spawn];
    reach[this.spawn.y * MAP_W + this.spawn.x] = 1;
    while (stack.length) {
      const c = stack.pop()!;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = { x: c.x + dx, y: c.y + dy };
        if (!this.isWalkable(n) || reach[n.y * MAP_W + n.x] || !this.canStep(c, n)) continue;
        reach[n.y * MAP_W + n.x] = 1;
        stack.push(n);
      }
    }
    const spots: Point[] = [];
    for (let y = 2; y < MAP_H - 2; y++) {
      for (let x = 2; x < MAP_W - 2; x++) {
        const p = { x, y };
        if (!reach[y * MAP_W + x] || Math.abs(x - this.spawn.x) + Math.abs(y - this.spawn.y) < 10) continue;
        if (this.terrain[y - 1][x] === "mountain") spots.push(p);
      }
    }
    const caveCount = Math.round(3 * Math.max(1, (MAP_W * MAP_H) / 4800)); // plus de grottes sur une grande carte
    for (let i = 0; i < caveCount && spots.length; i++) {
      const p = spots.splice(Math.floor(rand() * spots.length), 1)[0];
      if (this.caves.some((c) => Math.abs(c.x - p.x) + Math.abs(c.y - p.y) < 15)) continue;
      this.caves.push(p);
    }
  }

  /**
   * Sous-sol : roche pleine (« mountain », à creuser) percée de grottes (« rocky », praticable),
   * avec des filons de fer et d'or le long des parois. L'or est plus fréquent loin du centre.
   */
  private generateUnder() {
    const seed = this.seed;
    const rand = mulberry32(seed);
    for (let y = 0; y < MAP_H; y++) {
      const row: Terrain[] = [];
      for (let x = 0; x < MAP_W; x++) {
        const a = fbm(x / 7, y / 7, seed);
        const b = fbm(x / 15 + 30, y / 15 + 30, seed + 5);
        row.push(a > 0.57 || b > 0.64 ? "rocky" : "mountain");
      }
      this.terrain.push(row);
    }
    for (let y = 1; y < MAP_H - 1; y++) {
      for (let x = 1; x < MAP_W - 1; x++) {
        if (this.terrain[y][x] !== "rocky") continue;
        const wall = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => this.terrain[y + dy][x + dx] === "mountain");
        if (!wall) continue;
        const far = Math.hypot(x - MAP_W / 2, y - MAP_H / 2) > 22;
        const r = rand();
        if (r < (far ? 0.03 : 0.012)) this.put("gold", x, y);
        else if (r < 0.09) this.put("iron", x, y);
      }
    }
  }

  /** Ouvre une salle autour d'un puits de mine (sous-sol). */
  carve(c: Point, radius = 1) {
    for (let y = c.y - radius; y <= c.y + radius; y++) {
      for (let x = c.x - radius; x <= c.x + radius; x++) {
        if (!this.inBounds({ x, y })) continue;
        this.terrain[y][x] = "rocky";
        this.objects.delete(`${x},${y}`);
      }
    }
  }

  // ---------- Relief ----------

  heightAt(p: Point) {
    return this.height[p.y * MAP_W + p.x];
  }

  isRamp(p: Point) {
    return this.ramps[p.y * MAP_W + p.x] === 1;
  }

  setRamp(p: Point, v = true) {
    this.ramps[p.y * MAP_W + p.x] = v ? 1 : 0;
  }

  /** Peut-on passer de a à b (cases voisines) ? Même hauteur, ou une rampe d'un côté. */
  canStep = (a: Point, b: Point) => this.heightAt(a) === this.heightAt(b) || this.isRamp(a) || this.isRamp(b);

  /** Différence de hauteur avec une case voisine (pour dessiner les falaises). Montagne = 2. */
  level(p: Point) {
    if (!this.inBounds(p)) return 0;
    return this.terrain[p.y][p.x] === "mountain" ? 2 : this.heightAt(p);
  }

  /** Creuse la montagne : la case devient un sol de rocaille, à la hauteur de celui qui creuse. */
  dig(p: Point, h: number) {
    if (this.terrain[p.y][p.x] !== "mountain") return false;
    this.terrain[p.y][p.x] = "rocky";
    this.height[p.y * MAP_W + p.x] = h;
    return true;
  }

  /** Rampes naturelles : chaque plateau est relié à la plaine par quelques passages. */
  private addRamps(rand: () => number) {
    const seen = new Uint8Array(MAP_W * MAP_H);
    const walk = (p: Point) => this.inBounds(p) && this.terrain[p.y][p.x] !== "water" && this.terrain[p.y][p.x] !== "mountain";
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        const i = y * MAP_W + x;
        if (seen[i] || this.height[i] !== 1 || !walk({ x, y })) continue;
        // Une zone de plateau : on cherche ses bords qui touchent la plaine
        const edges: Point[] = [];
        const stack = [{ x, y }];
        seen[i] = 1;
        while (stack.length) {
          const c = stack.pop()!;
          let edge = false;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const n = { x: c.x + dx, y: c.y + dy };
            if (!walk(n)) continue;
            const ni = n.y * MAP_W + n.x;
            if (this.height[ni] === 0) edge = true;
            else if (!seen[ni]) {
              seen[ni] = 1;
              stack.push(n);
            }
          }
          if (edge) edges.push(c);
        }
        const count = Math.max(1, Math.floor(edges.length / 22));
        for (let k = 0; k < count && edges.length; k++) {
          const e = edges.splice(Math.floor(rand() * edges.length), 1)[0];
          this.setRamp(e);
        }
      }
    }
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
        if (this.terrain[y][x] === "water" || this.terrain[y][x] === "mountain" || comp[y * MAP_W + x] !== -1) continue;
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
            if (comp[n] === -1 && this.terrain[ny][nx] !== "water" && this.terrain[ny][nx] !== "mountain") {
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
        if (comp[y * MAP_W + x] !== best || this.terrain[y][x] !== "grass" || this.height[y * MAP_W + x] !== 0) continue;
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
        if (!this.inBounds({ x, y })) continue;
        // Le camp est plat et dégagé
        this.height[y * MAP_W + x] = 0;
        if (this.terrain[y][x] === "mountain" || this.terrain[y][x] === "rocky") this.terrain[y][x] = "grass";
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
        if (!this.inBounds({ x, y }) || this.terrain[y][x] === "water" || this.terrain[y][x] === "mountain" || this.objects.has(`${x},${y}`)) continue;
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
    if (!this.inBounds(p)) return false;
    const t = this.terrain[p.y][p.x];
    return t !== "water" && t !== "mountain" && !this.objects.has(key(p)) && !this.isBlocked(p);
  }

  /** La case praticable la plus proche de p (p compris). */
  nearestWalkable(p: Point): Point {
    if (this.isWalkable(p)) return p;
    const path = findPath(p, (q) => this.isWalkable(q), (q) => this.inBounds(q));
    return path && path.length ? path[path.length - 1] : p;
  }
}
