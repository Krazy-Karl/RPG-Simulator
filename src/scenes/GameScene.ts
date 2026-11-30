import Phaser from "phaser";
import { MAP_H, MAP_W, TILE } from "../config";
import type { Point } from "../game/pathfinding";
import { Villager } from "../game/Villager";
import { World } from "../game/world";

export class GameScene extends Phaser.Scene {
  private world!: World;
  private hero!: Villager;
  private treeSprites = new Map<string, Phaser.GameObjects.Image>();
  private marker!: Phaser.GameObjects.Rectangle;

  constructor() {
    super("game");
  }

  create() {
    this.world = new World();
    this.registry.set("wood", 0);

    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        this.add.image(x * TILE, y * TILE, this.world.terrain[y][x]).setOrigin(0);
      }
    }
    for (const k of this.world.trees) {
      const [x, y] = k.split(",").map(Number);
      const img = this.add.image(x * TILE, y * TILE, "tree").setOrigin(0).setDepth(y + 1);
      this.treeSprites.set(k, img);
    }

    this.marker = this.add
      .rectangle(0, 0, TILE, TILE)
      .setOrigin(0)
      .setStrokeStyle(2, 0xffffff, 0.9)
      .setDepth(50)
      .setVisible(false);

    this.hero = new Villager(this, this.world, this.world.spawn(), (tree, wood) => {
      this.treeSprites.get(`${tree.x},${tree.y}`)?.destroy();
      this.treeSprites.delete(`${tree.x},${tree.y}`);
      this.registry.set("wood", (this.registry.get("wood") as number) + wood);
      this.marker.setVisible(false);
    });

    const cam = this.cameras.main;
    cam.setBounds(0, 0, MAP_W * TILE, MAP_H * TILE);
    cam.startFollow(this.hero.sprite, true, 0.1, 0.1);
    this.fitZoom();
    this.scale.on("resize", () => this.fitZoom());

    // Un "tap" = appui + relâchement sans trop bouger (compatible tactile et souris).
    this.input.on("pointerup", (p: Phaser.Input.Pointer) => {
      if (p.getDistance() > 12) return;
      this.onTap({
        x: Math.floor(p.worldX / TILE),
        y: Math.floor(p.worldY / TILE),
      });
    });
  }

  /** Paysage : on vise ~10 tuiles visibles en hauteur, avec un zoom entier (pixel art net). */
  private fitZoom() {
    this.cameras.main.setZoom(Math.max(1, Math.round(this.scale.height / (TILE * 10))));
  }

  private onTap(tile: Point) {
    if (!this.world.inBounds(tile)) return;

    const ok = this.world.hasTree(tile)
      ? this.hero.give({ kind: "chop", tree: tile })
      : this.hero.give({ kind: "move", to: tile });

    if (ok) {
      this.marker.setPosition(tile.x * TILE, tile.y * TILE).setVisible(true);
    }
  }

  update(_time: number, delta: number) {
    this.hero.update(delta);
    this.hero.sprite.setDepth(this.hero.sprite.y / TILE + 1);
    if (
      this.marker.visible &&
      !this.world.hasTree({ x: this.marker.x / TILE, y: this.marker.y / TILE }) &&
      this.hero.tile.x === this.marker.x / TILE &&
      this.hero.tile.y === this.marker.y / TILE
    ) {
      this.marker.setVisible(false);
    }
  }
}
