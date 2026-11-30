import Phaser from "phaser";
import { TILE } from "../config";
import type { Colony } from "./colony";
import { adjacentTo, findPath, type Point } from "./pathfinding";
import type { Villager } from "./Villager";

const SPEED = 78; // un peu plus lent qu'un villageois : on peut fuir
const SIGHT = 8; // distance de repérage (tuiles)
const BITE = 8;
const BITE_MS = 1200;
export const WOLF_HP = 30;
const MEAT = 2;

const px = (t: number) => t * TILE + TILE / 2;

/** Loup : sort la nuit, chasse les personnages à découvert, craint la lumière du feu, fuit au lever du jour. */
export class Wolf {
  sprite?: Phaser.GameObjects.Sprite;
  hpBar?: Phaser.GameObjects.Graphics;
  hp = WOLF_HP;
  dead = false;
  tile: Point;
  private path: Point[] = [];
  private repath = 0;
  private biteCd = 0;
  private wanderCd = 0;

  constructor(
    readonly colony: Colony,
    readonly id: number,
    start: Point,
  ) {
    this.tile = { ...start };
  }

  attach(scene: Phaser.Scene) {
    this.sprite = scene.add.sprite(px(this.tile.x), px(this.tile.y), "wolf");
    this.hpBar = scene.add.graphics().setDepth(400);
  }

  detach() {
    this.sprite?.destroy();
    this.hpBar?.destroy();
  }

  private walkable = (p: Point) => this.colony.world.isWalkable(p) && !this.colony.inLight(p);

  private findTarget(): Villager | null {
    let best: Villager | null = null;
    let bd = SIGHT + 1;
    for (const v of this.colony.villagers) {
      if (!v.recruited || v.dead || v.sheltered || this.colony.inLight(v.tile)) continue;
      const d = Math.abs(v.tile.x - this.tile.x) + Math.abs(v.tile.y - this.tile.y) - (v.cls === "warrior" ? 3 : 0);
      if (d < bd) {
        bd = d;
        best = v;
      }
    }
    return best;
  }

  update(dt: number) {
    if (this.dead) return;
    const target = this.findTarget();
    if (target && Math.abs(target.tile.x - this.tile.x) + Math.abs(target.tile.y - this.tile.y) <= 1) {
      this.path = [];
      this.biteCd -= dt;
      if (this.biteCd <= 0) {
        this.biteCd = BITE_MS;
        target.hurt(BITE, "loup");
        if (this.sprite) this.sprite.setFlipX(target.tile.x < this.tile.x);
      }
    } else if (target) {
      this.repath -= dt;
      if (this.repath <= 0 || this.path.length === 0) {
        this.repath = 500;
        this.path = findPath(this.tile, adjacentTo(target.tile.x, target.tile.y), this.walkable, this.colony.world.canStep) ?? [];
      }
    } else {
      this.wanderCd -= dt;
      if (this.wanderCd <= 0 && this.path.length === 0) {
        this.wanderCd = 2500 + Math.random() * 3000;
        const goal = { x: this.tile.x + Math.round((Math.random() - 0.5) * 8), y: this.tile.y + Math.round((Math.random() - 0.5) * 8) };
        if (this.walkable(goal)) this.path = findPath(this.tile, (p) => p.x === goal.x && p.y === goal.y, this.walkable, this.colony.world.canStep)?.slice(0, 8) ?? [];
      }
    }
    this.walk(dt);
    this.drawHp();
  }

  private walk(dt: number) {
    const next = this.path[0];
    if (!next) return;
    if (!this.walkable(next) || !this.colony.world.canStep(this.tile, next)) {
      this.path = [];
      return;
    }
    const s = this.sprite;
    const tx = px(next.x);
    const ty = px(next.y);
    const dx = tx - (s?.x ?? tx);
    const dy = ty - (s?.y ?? ty);
    const dist = Math.hypot(dx, dy);
    const step = (SPEED * dt) / 1000;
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
    if (this.hp >= WOLF_HP) return;
    g.fillStyle(0x000000, 0.6).fillRect(s.x - 12, s.y - 20, 24, 4);
    g.fillStyle(0xe0604c, 1).fillRect(s.x - 12, s.y - 20, 24 * (this.hp / WOLF_HP), 4);
  }

  /** Dégâts reçus ; `by` = le villageois qui frappe (absent pour une tour de guet). */
  hurt(n: number, by?: Villager) {
    if (this.dead) return;
    this.hp -= n;
    this.sprite?.setTint(0xff8080);
    this.sprite?.scene.time.delayedCall(120, () => this.sprite?.clearTint());
    if (this.hp <= 0) {
      this.dead = true;
      const meat = MEAT + (by?.has("hunter") ? 2 : 0) + (by?.cls === "ranger" ? 1 : 0);
      const pocketLeft = by ? by.inv.add("food", meat) : meat;
      const left = this.colony.stock.add({ food: pocketLeft }).food ?? 0;
      by?.gainXp("combat", 20);
      this.colony.toast(`Loup abattu${left < meat ? ` : +${meat - left} viande` : ""}`);
      this.colony.removeWolf(this);
    }
  }
}
