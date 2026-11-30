import Phaser from "phaser";
import { TILE } from "../config";
import { findPath, type Point } from "./pathfinding";
import type { World } from "./world";

/** Ordres que le joueur peut donner. À enrichir (construire, cueillir, ...). */
export type Order = { kind: "move"; to: Point } | { kind: "chop"; tree: Point };

const SPEED = 90; // pixels / seconde de jeu
const CHOP_MS = 1800;
const WOOD_PER_TREE = 3;

/**
 * Un personnage contrôlé indirectement : on lui donne une file d'ordres,
 * il décide lui-même du chemin et de l'exécution.
 */
export class Villager {
  readonly sprite: Phaser.GameObjects.Sprite;
  tile: Point;
  queue: Order[] = [];
  current: Order | null = null;
  private path: Point[] = [];
  private chopLeft = 0;

  constructor(
    scene: Phaser.Scene,
    private world: World,
    start: Point,
    private onChopped: (tree: Point, wood: number) => void,
    /** Appelé quand un ordre se termine, est abandonné ou est annulé. */
    private onOrderEnd: (order: Order) => void,
  ) {
    this.tile = { ...start };
    this.sprite = scene.add
      .sprite(start.x * TILE + TILE / 2, start.y * TILE + TILE / 2, "villager")
      .setDepth(5);
  }

  get busy() {
    return this.current !== null || this.queue.length > 0;
  }

  enqueue(order: Order) {
    this.queue.push(order);
  }

  /** Annule tout (ordre en cours et file). */
  clear() {
    const dropped = [...(this.current ? [this.current] : []), ...this.queue];
    this.current = null;
    this.queue = [];
    this.path = [];
    this.sprite.angle = 0;
    dropped.forEach((o) => this.onOrderEnd(o));
  }

  /** Prépare l'ordre : calcule le chemin. Renvoie false si inatteignable. */
  private start(order: Order): boolean {
    const w = this.world;
    let path: Point[] | null;
    if (order.kind === "move") {
      path = findPath(this.tile, (p) => p.x === order.to.x && p.y === order.to.y, (p) => w.isWalkable(p));
    } else {
      const t = order.tree;
      if (!w.hasTree(t)) return false;
      path = findPath(this.tile, (p) => Math.abs(p.x - t.x) + Math.abs(p.y - t.y) === 1, (p) => w.isWalkable(p));
    }
    if (!path) return false;
    this.path = path;
    this.chopLeft = CHOP_MS;
    return true;
  }

  update(deltaMs: number) {
    if (deltaMs <= 0) return;

    // Prend l'ordre suivant de la file (en ignorant ceux qui sont impossibles)
    while (!this.current && this.queue.length > 0) {
      const next = this.queue.shift()!;
      if (this.start(next)) this.current = next;
      else this.onOrderEnd(next);
    }
    const order = this.current;
    if (!order) return;

    if (this.path.length > 0) {
      const next = this.path[0];
      const tx = next.x * TILE + TILE / 2;
      const ty = next.y * TILE + TILE / 2;
      const dx = tx - this.sprite.x;
      const dy = ty - this.sprite.y;
      const dist = Math.hypot(dx, dy);
      const step = (SPEED * deltaMs) / 1000;
      if (dist <= step) {
        this.sprite.setPosition(tx, ty);
        this.tile = { ...next };
        this.path.shift();
      } else {
        this.sprite.x += (dx / dist) * step;
        this.sprite.y += (dy / dist) * step;
      }
      if (dx !== 0) this.sprite.setFlipX(dx < 0);
      return;
    }

    if (order.kind === "chop") {
      if (!this.world.hasTree(order.tree)) return this.finish();
      this.chopLeft -= deltaMs;
      this.sprite.angle = Math.sin(this.chopLeft / 70) * 6; // balancement
      if (this.chopLeft <= 0) {
        this.world.removeTree(order.tree);
        this.onChopped(order.tree, WOOD_PER_TREE);
        this.finish();
      }
    } else {
      this.finish();
    }
  }

  private finish() {
    const done = this.current;
    this.current = null;
    this.sprite.angle = 0;
    if (done) this.onOrderEnd(done);
  }
}
