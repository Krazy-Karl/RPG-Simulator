import Phaser from "phaser";
import { MAP_H, MAP_W, TILE } from "../config";
import { GameClock } from "../game/clock";
import type { Point } from "../game/pathfinding";
import { type Order, Villager } from "../game/Villager";
import { World } from "../game/world";

const LONG_PRESS_MS = 350;
const TAP_MAX_MOVE = 12;

export class GameScene extends Phaser.Scene {
  private world!: World;
  private hero!: Villager;
  private clock = new GameClock();
  private treeSprites = new Map<string, Phaser.GameObjects.Image>();
  /** Cadres jaunes sur les arbres dont la coupe est dans la file d'ordres. */
  private queuedMarks = new Map<string, Phaser.GameObjects.Rectangle>();
  private moveMarker!: Phaser.GameObjects.Rectangle;
  private zoneBox!: Phaser.GameObjects.Rectangle;
  private press: { x: number; y: number; since: number; zone: boolean; start: Point } | null = null;

  constructor() {
    super("game");
  }

  create() {
    this.world = new World();
    this.clock = new GameClock();
    this.registry.set("wood", 0);
    this.registry.set("speed", 1);
    this.registry.set("uiRects", []);

    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        this.add.image(x * TILE, y * TILE, this.world.terrain[y][x]).setOrigin(0);
      }
    }
    for (const k of this.world.trees) {
      const [x, y] = k.split(",").map(Number);
      this.treeSprites.set(k, this.add.image(x * TILE, y * TILE, "tree").setOrigin(0).setDepth(y + 1));
    }

    this.moveMarker = this.add
      .rectangle(0, 0, TILE, TILE)
      .setOrigin(0)
      .setStrokeStyle(2, 0xffffff, 0.9)
      .setDepth(50)
      .setVisible(false);
    this.zoneBox = this.add
      .rectangle(0, 0, TILE, TILE, 0xffe066, 0.25)
      .setOrigin(0)
      .setStrokeStyle(2, 0xffe066, 1)
      .setDepth(60)
      .setVisible(false);

    this.hero = new Villager(
      this,
      this.world,
      this.world.spawn(),
      (tree, wood) => {
        this.treeSprites.get(`${tree.x},${tree.y}`)?.destroy();
        this.treeSprites.delete(`${tree.x},${tree.y}`);
        this.registry.set("wood", (this.registry.get("wood") as number) + wood);
      },
      (order) => this.onOrderEnd(order),
    );

    const cam = this.cameras.main;
    cam.setBounds(0, 0, MAP_W * TILE, MAP_H * TILE);
    cam.startFollow(this.hero.sprite, true, 0.1, 0.1);
    this.fitZoom();
    this.scale.on("resize", () => this.fitZoom());

    this.input.on("pointerdown", (p: Phaser.Input.Pointer) => {
      if (this.overUI(p)) return;
      this.press = { x: p.x, y: p.y, since: this.time.now, zone: false, start: this.worldTile(p) };
    });
    this.input.on("pointerup", (p: Phaser.Input.Pointer) => {
      const press = this.press;
      this.press = null;
      if (!press) return;
      if (press.zone) {
        this.zoneBox.setVisible(false);
        this.applyZone(press.start, this.worldTile(p));
      } else if (p.getDistance() <= TAP_MAX_MOVE) {
        this.onTap(this.worldTile(p));
      }
    });
  }

  /** Paysage : on vise ~10 tuiles visibles en hauteur, avec un zoom entier (pixel art net). */
  private fitZoom() {
    this.cameras.main.setZoom(Math.max(1, Math.round(this.scale.height / (TILE * 10))));
  }

  private worldTile(p: Phaser.Input.Pointer): Point {
    const wp = p.positionToCamera(this.cameras.main) as Phaser.Math.Vector2;
    return {
      x: Phaser.Math.Clamp(Math.floor(wp.x / TILE), 0, MAP_W - 1),
      y: Phaser.Math.Clamp(Math.floor(wp.y / TILE), 0, MAP_H - 1),
    };
  }

  /** Les boutons de l'interface déclarent leur zone : on ignore les touches dessus. */
  private overUI(p: Phaser.Input.Pointer) {
    const rects = this.registry.get("uiRects") as { x: number; y: number; w: number; h: number }[];
    return rects.some((r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
  }

  private onTap(tile: Point) {
    if (this.world.hasTree(tile)) {
      this.queueChop(tile); // s'ajoute à la file
    } else if (this.world.isWalkable(tile)) {
      this.hero.clear(); // aller quelque part annule la file
      this.hero.enqueue({ kind: "move", to: tile });
      this.moveMarker.setPosition(tile.x * TILE, tile.y * TILE).setVisible(true);
    }
  }

  private queueChop(tree: Point) {
    const key = `${tree.x},${tree.y}`;
    if (this.queuedMarks.has(key)) return;
    this.hero.enqueue({ kind: "chop", tree });
    this.queuedMarks.set(
      key,
      this.add
        .rectangle(tree.x * TILE, tree.y * TILE, TILE, TILE)
        .setOrigin(0)
        .setStrokeStyle(2, 0xffe066, 1)
        .setDepth(40),
    );
  }

  /** Ramassage rapide : tous les arbres de la zone sont ajoutés à la file, les plus proches d'abord. */
  private applyZone(a: Point, b: Point) {
    const [x0, x1] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
    const [y0, y1] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
    const from = this.hero.tile;
    const trees: Point[] = [];
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) if (this.world.hasTree({ x, y })) trees.push({ x, y });
    }
    const d = (p: Point) => Math.abs(p.x - from.x) + Math.abs(p.y - from.y);
    trees.sort((p, q) => d(p) - d(q));
    trees.forEach((t) => this.queueChop(t));
  }

  private onOrderEnd(order: Order) {
    if (order.kind === "chop") {
      const key = `${order.tree.x},${order.tree.y}`;
      this.queuedMarks.get(key)?.destroy();
      this.queuedMarks.delete(key);
    }
  }

  update(_time: number, delta: number) {
    const speed = this.registry.get("speed") as number; // 0 = pause, 1, 2 ou 3
    const dt = delta * speed;

    // Appui long : on passe en mode "zone"
    const press = this.press;
    if (press) {
      const p = this.input.activePointer;
      if (!press.zone && this.time.now - press.since > LONG_PRESS_MS && p.getDistance() <= TAP_MAX_MOVE * 2) {
        press.zone = true;
      }
      if (press.zone) {
        const cur = this.worldTile(p);
        const x0 = Math.min(press.start.x, cur.x);
        const y0 = Math.min(press.start.y, cur.y);
        this.zoneBox
          .setPosition(x0 * TILE, y0 * TILE)
          .setSize((Math.abs(cur.x - press.start.x) + 1) * TILE, (Math.abs(cur.y - press.start.y) + 1) * TILE)
          .setVisible(true);
      }
    }

    this.clock.advance(dt);
    this.hero.update(dt);
    this.hero.sprite.setDepth(this.hero.sprite.y / TILE + 1);
    this.moveMarker.setVisible(this.hero.current?.kind === "move");

    this.registry.set("timeLabel", this.clock.label());
    this.registry.set("darkness", this.clock.darkness());
    this.registry.set("queueLength", this.hero.queue.length + (this.hero.current ? 1 : 0));
  }
}
