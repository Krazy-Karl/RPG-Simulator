import Phaser from "phaser";
import { TILE } from "../config";
import { findPath, type Point } from "./pathfinding";
import type { World } from "./world";

/** Ordres que le joueur peut donner. À enrichir (construire, cueillir, ...). */
export type Order = { kind: "move"; to: Point } | { kind: "chop"; tree: Point };

const SPEED = 90; // pixels / seconde
const CHOP_MS = 1800;
const WOOD_PER_TREE = 3;

/**
 * Un personnage contrôlé indirectement : on lui donne un ordre,
 * il décide lui-même du chemin et de l'exécution.
 */
export class Villager {
  readonly sprite: Phaser.GameObjects.Sprite;
  tile: Point;
  private path: Point[] = [];
  private order: Order | null = null;
  private chopLeft = 0;

  constructor(
    scene: Phaser.Scene,
    private world: World,
    start: Point,
    private onChopped: (tree: Point, wood: number) => void,
  ) {
    this.tile = { ...start };
    this.sprite = scene.add
      .sprite(start.x * TILE + TILE / 2, start.y * TILE + TILE / 2, "villager")
      .setDepth(5);
  }

  give(order: Order) {
    const w = this.world;
    let path: Point[] | null = null;

    if (order.kind === "move") {
      path = findPath(this.tile, (p) => p.x === order.to.x && p.y === order.to.y, (p) => w.isWalkable(p));
    } else {
      // Aller sur une case voisine de l'arbre
      const t = order.tree;
      const adjacent = (p: Point) => Math.abs(p.x - t.x) + Math.abs(p.y - t.y) === 1;
      path = findPath(this.tile, adjacent, (p) => w.isWalkable(p));
    }

    if (!path) return false; // inatteignable
    this.order = order;
    this.path = path;
    this.chopLeft = CHOP_MS;
    return true;
  }

  update(deltaMs: number) {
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

    if (this.order?.kind === "chop") {
      const tree = this.order.tree;
      if (!this.world.hasTree(tree)) {
        this.order = null;
        return;
      }
      this.chopLeft -= deltaMs;
      // Petit balancement pendant que le personnage coupe
      this.sprite.angle = Math.sin(this.chopLeft / 70) * 6;
      if (this.chopLeft <= 0) {
        this.sprite.angle = 0;
        this.world.removeTree(tree);
        this.onChopped(tree, WOOD_PER_TREE);
        this.order = null;
      }
    } else {
      this.order = null;
    }
  }
}
