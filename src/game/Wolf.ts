import Phaser from "phaser";
import { TILE } from "../config";
import type { Colony } from "./colony";
import { adjacentTo, findPath, type Point } from "./pathfinding";
import type { Villager } from "./Villager";
import { FACTION_EVENTS } from "./factions";

const STATS = {
  // Loup : surface, la nuit, craint le feu. Un peu plus lent qu'un villageois : on peut fuir
  wolf: { speed: 86, sight: 9, bite: 12, biteMs: 1100, hp: 45, meat: 2, texture: "wolf", fearsLight: true },
  // Araignée géante : sous-sol, jour et nuit, ne craint pas les torches
  spider: { speed: 72, sight: 7, bite: 10, biteMs: 1100, hp: 32, meat: 0, texture: "spider", fearsLight: false },
  // Cerf : gibier paisible (fuit les personnages), viande et peaux pour le chasseur
  deer: { speed: 70, sight: 6, bite: 0, biteMs: 1e9, hp: 18, meat: 3, texture: "deer", fearsLight: false },
};
export type Beast = keyof typeof STATS;
export const WOLF_HP = STATS.wolf.hp;

const px = (t: number) => t * TILE + TILE / 2;

/** Loup : sort la nuit, chasse les personnages à découvert, craint la lumière du feu, fuit au lever du jour. */
export class Wolf {
  sprite?: Phaser.GameObjects.Sprite;
  hpBar?: Phaser.GameObjects.Graphics;
  hp: number;
  dead = false;
  tile: Point;
  /** Couche : 0 surface (loups), 1 sous-sol (araignées). */
  z: number;
  private path: Point[] = [];
  private repath = 0;
  private biteCd = 0;
  /** Meute en chasse : se dirige vers le village (s'arrête à la lumière des feux). */
  prowl: Point | null = null;
  /** Gardien de tanière : reste aussi le jour. */
  guard = false;
  private wanderCd = 0;

  constructor(
    readonly colony: Colony,
    readonly id: number,
    start: Point,
    readonly kind: Beast = "wolf",
  ) {
    this.tile = { ...start };
    this.z = kind === "spider" ? 1 : 0;
    this.hp = STATS[kind].hp;
  }

  get stats() {
    return STATS[this.kind];
  }

  private get layer() {
    return this.colony.layer(this.z);
  }

  attach(scene: Phaser.Scene) {
    this.sprite = scene.add.sprite(px(this.tile.x), px(this.tile.y), this.stats.texture);
    this.hpBar = scene.add.graphics().setDepth(400);
  }

  detach() {
    this.sprite?.destroy();
    this.hpBar?.destroy();
  }

  private walkable = (p: Point) => this.layer.isWalkable(p) && !(this.z === 0 && this.colony.isGate(p)) && !(this.stats.fearsLight && this.colony.inLight(p));

  private findTarget(): Villager | null {
    let best: Villager | null = null;
    let bd = this.stats.sight + 1;
    for (const v of this.colony.villagers) {
      if (!v.recruited || v.dead || v.sheltered || v.z !== this.z || v.graceLeft > 0) continue;
      if (this.stats.fearsLight && this.colony.inLight(v.tile)) continue;
      const d = Math.abs(v.tile.x - this.tile.x) + Math.abs(v.tile.y - this.tile.y) - (v.cls === "warrior" ? 3 : 0);
      if (d < bd) {
        bd = d;
        best = v;
      }
    }
    return best;
  }

  /** Gibier : fuit si quelqu'un approche, sinon broute. */
  private flee(dt: number) {
    const c = this.colony;
    const near = c.villagers.find((v) => !v.dead && v.z === this.z && Math.abs(v.tile.x - this.tile.x) + Math.abs(v.tile.y - this.tile.y) <= this.stats.sight);
    if (near && this.path.length === 0) {
      const dx = Math.sign(this.tile.x - near.tile.x) || 1;
      const dy = Math.sign(this.tile.y - near.tile.y) || 1;
      const goal = { x: this.tile.x + dx * 4, y: this.tile.y + dy * 4 };
      this.path = findPath(this.tile, (p) => Math.abs(p.x - goal.x) + Math.abs(p.y - goal.y) <= 1, this.walkable, this.layer.canStep)?.slice(0, 6) ?? [];
    } else if (!near) {
      this.wanderCd -= dt;
      if (this.wanderCd <= 0 && this.path.length === 0) {
        this.wanderCd = 3000 + Math.random() * 4000;
        const goal = { x: this.tile.x + Math.round((Math.random() - 0.5) * 6), y: this.tile.y + Math.round((Math.random() - 0.5) * 6) };
        if (this.walkable(goal)) this.path = findPath(this.tile, (p) => p.x === goal.x && p.y === goal.y, this.walkable, this.layer.canStep)?.slice(0, 6) ?? [];
      }
    }
    this.walk(dt);
    this.drawHp();
  }

  update(dt: number) {
    if (this.dead) return;
    if (this.kind === "deer") return this.flee(dt);
    const target = this.findTarget();
    if (target && Math.abs(target.tile.x - this.tile.x) + Math.abs(target.tile.y - this.tile.y) <= 1) {
      this.path = [];
      this.biteCd -= dt;
      if (this.biteCd <= 0) {
        this.biteCd = this.stats.biteMs;
        target.hurt(this.stats.bite, this.kind === "spider" ? "araignée" : "loup");
        if (this.sprite) this.sprite.setFlipX(target.tile.x < this.tile.x);
      }
    } else if (target) {
      this.repath -= dt;
      if (this.repath <= 0 || this.path.length === 0) {
        this.repath = 500;
        this.path = findPath(this.tile, adjacentTo(target.tile.x, target.tile.y), this.walkable, this.layer.canStep) ?? [];
      }
    } else if (this.prowl) {
      // En chasse : on avance vers le village par étapes ; arrivée (ou lumière) : on rôde autour
      if (Math.abs(this.prowl.x - this.tile.x) + Math.abs(this.prowl.y - this.tile.y) <= 4) this.prowl = null;
      else if (this.path.length === 0) {
        const goal = this.prowl;
        const p = findPath(this.tile, (q) => Math.abs(q.x - goal.x) + Math.abs(q.y - goal.y) <= 4, this.walkable, this.layer.canStep);
        if (p) this.path = p.slice(0, 10);
        else this.prowl = null;
      }
    } else {
      this.wanderCd -= dt;
      if (this.wanderCd <= 0 && this.path.length === 0) {
        this.wanderCd = 2500 + Math.random() * 3000;
        const goal = { x: this.tile.x + Math.round((Math.random() - 0.5) * 8), y: this.tile.y + Math.round((Math.random() - 0.5) * 8) };
        if (this.walkable(goal)) this.path = findPath(this.tile, (p) => p.x === goal.x && p.y === goal.y, this.walkable, this.layer.canStep)?.slice(0, 8) ?? [];
      }
    }
    this.walk(dt);
    this.drawHp();
  }

  private walk(dt: number) {
    const next = this.path[0];
    if (!next) return;
    if (!this.walkable(next) || !this.layer.canStep(this.tile, next)) {
      this.path = [];
      return;
    }
    const s = this.sprite;
    const tx = px(next.x);
    const ty = px(next.y);
    const dx = tx - (s?.x ?? tx);
    const dy = ty - (s?.y ?? ty);
    const dist = Math.hypot(dx, dy);
    const step = (this.stats.speed * dt) / 1000;
    if (dist <= step) {
      s?.setPosition(tx, ty);
      this.tile = { ...next };
      this.path.shift();
    } else if (s) {
      s.x += (dx / dist) * step;
      s.y += (dy / dist) * step;
      if (dx !== 0) s.setFlipX(dx < 0);
    }
  }

  private drawHp() {
    const g = this.hpBar;
    const s = this.sprite;
    if (!g || !s) return;
    g.clear();
    s.setDepth(s.y / TILE + 0.5);
    g.setVisible(s.visible);
    if (this.hp >= this.stats.hp) return;
    g.fillStyle(0x000000, 0.6).fillRect(s.x - 12, s.y - 20, 24, 4);
    g.fillStyle(0xe0604c, 1).fillRect(s.x - 12, s.y - 20, 24 * (this.hp / this.stats.hp), 4);
  }

  /** Dégâts reçus ; `by` = le villageois qui frappe (absent pour une tour de guet). */
  hurt(n: number, by?: Villager) {
    if (this.dead) return;
    this.hp -= n;
    this.sprite?.setTint(0xff8080);
    this.sprite?.scene.time.delayedCall(120, () => this.sprite?.clearTint());
    if (this.hp <= 0) {
      this.dead = true;
      const meat = this.stats.meat ? this.stats.meat + (by?.has("hunter") ? 2 : 0) + (by?.cls === "ranger" ? 1 : 0) : 0;
      const extra = by && this.kind === "deer" && Math.random() < (by.cm.yield ?? 0) ? 1 : 0;
      const meatN = meat + extra;
      const pocketLeft = by ? by.inv.add("food", meatN) : meatN;
      const left = this.colony.stock.add({ food: pocketLeft }).food ?? 0;
      if (this.kind === "deer") {
        const hide = by ? by.inv.add("hide", 1) : 1;
        this.colony.stock.add({ hide });
        if (by?.job === "hunter") by.gainJobXp(20);
      } else {
        by?.gainXp("combat", 20, 2);
        if (this.kind === "wolf") this.colony.stock.add({ hide: by ? by.inv.add("hide", 1) : 1 }); // peau de loup
      }
      if (this.z === 0 && this.kind === "wolf") this.colony.helpNear(this.tile, FACTION_EVENTS.defend, "Tu les as défendus contre un loup");
      const name = this.kind === "spider" ? "Araignée géante abattue" : this.kind === "deer" ? "Cerf chassé" : "Loup abattu";
      this.colony.toast(`${name}${meatN && left < meatN ? ` : +${meatN - left} viande${this.kind === "deer" ? ", +1 peau" : ""}` : ""}`);
      this.colony.removeWolf(this);
    }
  }
}
