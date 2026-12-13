/**
 * Brouillard de guerre (surface) : inexploré (noir), exploré (grisé, mémoire), en vue.
 * La carte est découpée en chunks de 16×16 : seuls les chunks modifiés sont redessinés.
 */
import { MAP_H, MAP_W } from "../config";
import type { Colony } from "./colony";
import type { Point } from "./pathfinding";
import { type PeopleId, PEOPLES } from "./peoples";

export const CHUNK = 16;
export const chunksX = () => Math.ceil(MAP_W / CHUNK);
export const chunksY = () => Math.ceil(MAP_H / CHUNK);

export class Fog {
  explored = new Uint8Array(MAP_W * MAP_H);
  visible = new Uint8Array(MAP_W * MAP_H);
  /** Chunks à redessiner. */
  dirty = new Set<number>();
  private timer = 0;

  constructor(private c: Colony) {}

  isExplored(p: Point) {
    return p.x >= 0 && p.y >= 0 && p.x < MAP_W && p.y < MAP_H && this.explored[p.y * MAP_W + p.x] === 1;
  }

  isVisible(p: Point) {
    return p.x >= 0 && p.y >= 0 && p.x < MAP_W && p.y < MAP_H && this.visible[p.y * MAP_W + p.x] === 1;
  }

  /** Révèle un disque (au départ, ou par la vue des villageois). */
  reveal(cx: number, cy: number, r: number, into = this.explored) {
    const found: Point[] = [];
    for (let y = Math.max(0, cy - r); y <= Math.min(MAP_H - 1, cy + r); y++) {
      for (let x = Math.max(0, cx - r); x <= Math.min(MAP_W - 1, cx + r); x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 > r * r + r) continue;
        const i = y * MAP_W + x;
        if (into[i]) continue;
        into[i] = 1;
        this.dirty.add(Math.floor(y / CHUNK) * chunksX() + Math.floor(x / CHUNK));
        if (into === this.explored) found.push({ x, y });
      }
    }
    return found;
  }

  /** Portée de vue d'un villageois : 4 cases, +2 pour un éclaireur ou un rôdeur, +1 sur un plateau. */
  sight(v: { occupation: string; cls: string; tile: Point; race: PeopleId }) {
    // En hauteur (plateau, colline), on voit bien plus loin
    return 4 + (v.occupation === "explore" ? 1 : 0) + (v.cls === "ranger" ? 2 : 0) + (PEOPLES[v.race]?.sight ?? 0) + 3 * this.c.world.heightAt(v.tile);
  }

  update(dt: number) {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 500;
    const before = this.visible;
    this.visible = new Uint8Array(MAP_W * MAP_H);
    const newly: Point[] = [];
    for (const v of this.c.villagers) {
      if (!v.recruited || v.dead || v.z !== 0) continue;
      const r = this.sight(v);
      this.reveal(v.tile.x, v.tile.y, r, this.visible);
      newly.push(...this.reveal(v.tile.x, v.tile.y, r));
    }
    // Zone du village : les abords de chaque bâtiment restent toujours en vue
    for (const b of this.c.buildings) {
      if (!b.built || b.owner !== undefined) continue;
      const r = this.c.villageRadius(b);
      if (r) {
        this.reveal(b.x, b.y, r, this.visible);
        newly.push(...this.reveal(b.x, b.y, r));
      }
    }
    // Ce qui sort de la vue redevient grisé : chunks à redessiner
    for (let i = 0; i < before.length; i++) {
      if (before[i] !== this.visible[i]) this.dirty.add(Math.floor(Math.floor(i / MAP_W) / CHUNK) * chunksX() + Math.floor((i % MAP_W) / CHUNK));
    }
    // Inconnus en vue : on les a rencontrés, on retient où on les a vus
    for (const v of this.c.villagers) {
      if (v.recruited || v.raider || v.z !== 0 || !this.visible[v.tile.y * MAP_W + v.tile.x]) continue;
      v.met = true;
      v.lastSeen = { ...v.tile };
    }
    // Mémoire : on ne « voit » les bâtiments des hameaux et les tanières qu'une fois passés en vue
    for (const b of this.c.buildings) if (b.owner !== undefined && !b.seen && this.inView(b.x, b.y, b.w, b.h)) b.seen = true;
    for (const d of this.c.dens) if (!d.seen && this.visible[d.y * MAP_W + d.x]) d.seen = true;
    if (newly.length) this.c.discover(newly);
    if (this.dirty.size) this.c.emit("fog:changed");
  }

  private inView(x: number, y: number, w: number, h: number) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (this.visible[j * MAP_W + i]) return true;
    return false;
  }

  /** Sauvegarde compacte : une chaîne de 0/1 compressée en plages (« 120a35b… »). */
  serialize() {
    let out = "";
    let cur = this.explored[0];
    let n = 0;
    for (let i = 0; i < this.explored.length; i++) {
      if (this.explored[i] === cur) n++;
      else {
        out += `${n}${cur ? "b" : "a"}`;
        cur = this.explored[i];
        n = 1;
      }
    }
    return out + `${n}${cur ? "b" : "a"}`;
  }

  load(s: string) {
    let i = 0;
    for (const m of s.matchAll(/(\d+)([ab])/g)) {
      const n = Number(m[1]);
      this.explored.fill(m[2] === "b" ? 1 : 0, i, i + n);
      i += n;
    }
    for (let c = 0; c < chunksX() * chunksY(); c++) this.dirty.add(c);
  }
}
