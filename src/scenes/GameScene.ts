import Phaser from "phaser";
import { DPR, MAP_H, MAP_SIZES, MAP_W, type MapSize, setMapSize, TILE } from "../config";
import { BLUEPRINTS, type Building, type BuildingType, buildingTexture, floorCost, type FurnitureId, remaining } from "../game/buildings";
import { CLASSES, type ClassId } from "../game/classes";
import { type JobId, JOBS } from "../game/jobs";
import { Colony, type ColonySave, type NewGameOptions, SITE_NAMES } from "../game/colony";
import { type Den, HAMLET_TIERS } from "../game/evolution";
import { bagToString } from "../game/items";
import { adjacentTo, findPath, type Point } from "../game/pathfinding";
import type { Order, Villager } from "../game/Villager";
import { type Occupation, occupationName, type PerkId } from "../game/skills";
import type { TechId } from "../game/tech";
import { NOCTURNAL, type Wolf } from "../game/Wolf";
import type { UIScene } from "./UIScene";
import { Audio, type SfxId } from "./audio";
import { LORE, type LoreId } from "../game/lore";
import { CHUNK, chunksX } from "../game/fog";
import { HARVEST, isHarvestable, key, skillOfItem, type WorldObject } from "../game/world";
import { SKILLS, xpFactor } from "../game/skills";
import { ITEMS } from "../game/items";

const LONG_PRESS_MS = 350;
const TAP_MAX_MOVE = 12;
const SAVE_KEY = "rpg-simulator-save-v1";
const SAVE_EVERY_MS = 20000;
/** Limites du zoom (1 = une tuile de 32 px à l'écran). */
export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 3;
const ZOOM_KEY = "rpg-zoom";
const SEASON_TINT = [0xffffff, 0xfff6dc, 0xf4e2b8, 0xe2ecf6];

type Press = { x: number; y: number; since: number; mode: "tap" | "zone" | "pan" | "ghost" | "done"; start: Point; lastX: number; lastY: number; grab?: Point; info?: boolean };

export class GameScene extends Phaser.Scene {
  colony!: Colony;
  /** Placement d'un bâtiment en cours (choisi dans le menu Construire). */
  placing: { type: BuildingType; x: number; y: number; valid: boolean; set: boolean; moveId?: number; reachable?: boolean } | null = null;
  private layer!: Phaser.Tilemaps.TilemapLayer;
  private relief!: Phaser.GameObjects.Graphics;
  private rampSprites: Phaser.GameObjects.Image[] = [];
  /** Couche affichée : 0 surface, 1 sous-sol. */
  viewZ = 0;
  private lastSelZ = 0;
  private underLayer!: Phaser.Tilemaps.TilemapLayer;
  private underRelief!: Phaser.GameObjects.Graphics;
  private underObj = new Map<string, Phaser.GameObjects.Image>();
  private entranceSprites: { img: Phaser.GameObjects.Image; z: number }[] = [];
  private objSprites = new Map<string, Phaser.GameObjects.Image>();
  private bSprites = new Map<number, { img: Phaser.GameObjects.Image; bar: Phaser.GameObjects.Graphics; glow?: Phaser.GameObjects.Image }>();
  /** Cadres jaunes sur les éléments à récolter (ordres en file). */
  private marks = new Map<string, Phaser.GameObjects.Rectangle>();
  private moveMarker!: Phaser.GameObjects.Rectangle;
  private zoneBox!: Phaser.GameObjects.Rectangle;
  private ghost!: Phaser.GameObjects.Image;
  private ghostBox!: Phaser.GameObjects.Rectangle;
  private press: Press | null = null;
  /** Zoom choisi par le joueur (pincer, molette, boutons), mémorisé. */
  zoom = 0;
  private pinchDist = 0;
  /** Personnage sélectionné : c'est lui qui reçoit les ordres. */
  selectedId = 0;
  /** Groupe sélectionné (Kenshi) : tous reçoivent les ordres. Contient toujours le personnage principal. */
  group = new Set<number>();
  private rings: Phaser.GameObjects.Ellipse[] = [];
  private labels = new Map<number, Phaser.GameObjects.Text>();
  /** Jauge de confiance sous le nom des inconnus. */
  private trustBars = new Map<number, Phaser.GameObjects.Graphics>();
  private ring!: Phaser.GameObjects.Ellipse;
  private season = -1;
  private saveTimer = 0;
  private freshStart = false;
  private newOpts: NewGameOptions | null = null;
  /** Brouillard : une texture d'1 pixel par case, étirée sur la carte (redessinée par chunks). */
  private fogTex!: Phaser.Textures.CanvasTexture;
  private siteSprites = new Map<number, Phaser.GameObjects.Image>();
  /** Marques « ? » : dernière position connue d'un inconnu rencontré, hors de vue. */
  private ghostMarks = new Map<number, Phaser.GameObjects.Text>();
  private fogImg!: Phaser.GameObjects.Image;
  private newSeed = 0;
  private denSprites = new Map<number, Phaser.GameObjects.Image>();

  constructor() {
    super("game");
  }

  get hero(): Villager {
    return this.colony.hero() ?? this.colony.villagers[0];
  }

  /** Le personnage sélectionné (le héros par défaut). */
  get sel(): Villager {
    return this.colony.villagers.find((v) => v.id === this.selectedId && v.recruited) ?? this.hero;
  }

  /** Les personnages qui reçoivent les ordres (groupe, ou le personnage principal seul). */
  get selection(): Villager[] {
    const list = this.colony.villagers.filter((v) => v.recruited && this.group.has(v.id));
    return list.length ? list : [this.sel];
  }

  /** Ajoute ou retire un personnage du groupe. */
  toggleGroup(v: Villager) {
    if (!v.recruited) return;
    if (this.group.has(v.id) && this.group.size > 1) {
      this.group.delete(v.id);
      if (this.selectedId === v.id) this.selectedId = [...this.group][0];
    } else {
      this.group.add(v.id);
    }
    this.game.events.emit("toast", this.group.size > 1 ? `Groupe : ${this.group.size} personnages` : `${v.name} sélectionné`);
  }

  selectAll() {
    for (const v of this.colony.villagers) if (v.recruited) this.group.add(v.id);
    this.game.events.emit("toast", `Groupe : ${this.group.size} personnages`);
  }

  /** Le membre du groupe le plus proche d'une case (de préférence sur la même couche). */
  private nearestMember(p: Point, z: number) {
    let best = this.sel;
    let bd = Infinity;
    for (const v of this.selection) {
      const d = Math.abs(v.tile.x - p.x) + Math.abs(v.tile.y - p.y) + (v.z === z ? 0 : 200) + (v.dead ? 1e6 : 0);
      if (d < bd) {
        bd = d;
        best = v;
      }
    }
    return best;
  }

  /** Cases libres autour d'une destination, pour se déplacer en formation. */
  private formation(target: Point, n: number, z: number) {
    const L = this.colony.layer(z);
    const out: Point[] = [];
    const seen = new Set([`${target.x},${target.y}`]);
    const queue = [target];
    while (queue.length && out.length < n) {
      const c = queue.shift()!;
      if (L.isWalkable(c)) out.push(c);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const q = { x: c.x + dx, y: c.y + dy };
        const k = `${q.x},${q.y}`;
        if (seen.has(k) || !L.inBounds(q) || (!L.isWalkable(q) && Math.abs(q.x - target.x) + Math.abs(q.y - target.y) > 1)) continue;
        seen.add(k);
        queue.push(q);
      }
    }
    while (out.length < n) out.push(target);
    return out;
  }

  /** Tout le groupe va à une case, en formation (aller quelque part annule leurs files). */
  private moveGroup(tile: Point, z: number) {
    const members = this.selection.filter((v) => !v.dead);
    const spots = this.formation(tile, members.length, z);
    members.forEach((v, i) => {
      v.clear();
      v.enqueue({ kind: "move", to: spots[i], z });
    });
    this.moveMarker.setPosition(tile.x * TILE, tile.y * TILE);
  }

  select(v: Villager) {
    if (!v.recruited) return;
    this.selectedId = v.id;
    this.group = new Set([v.id]);
    this.lastSelZ = v.z;
    this.setView(v.z);
    if (v.sprite) this.cameras.main.startFollow(v.sprite, true, 0.1, 0.1);
  }

  /** Affiche la surface ou le sous-sol. */
  /** Une tombe là où un villageois est mort. */
  private addGrave(g: { x: number; y: number; name: string }) {
    this.add.image(g.x * TILE + TILE / 2, g.y * TILE + TILE / 2, "tomb").setDepth(g.y + 0.3).setAlpha(0.9);
  }

  /** Redessine seulement les chunks modifiés du brouillard. */
  private drawFog() {
    const fog = this.colony.fog;
    if (!this.fogTex || !fog.dirty.size) return;
    const ctx = this.fogTex.getContext();
    for (const c of fog.dirty) {
      const cx = (c % chunksX()) * CHUNK;
      const cy = Math.floor(c / chunksX()) * CHUNK;
      const w = Math.min(CHUNK, MAP_W - cx);
      const h = Math.min(CHUNK, MAP_H - cy);
      if (w <= 0 || h <= 0) continue;
      const img = ctx.createImageData(w, h);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (cy + y) * MAP_W + cx + x;
          const a = fog.explored[i] ? 0 : 255; // exploré : affiché normalement (seules les bêtes et étrangers hors de vue sont cachés)
          const o = (y * w + x) * 4;
          img.data[o] = 8;
          img.data[o + 1] = 10;
          img.data[o + 2] = 18;
          img.data[o + 3] = a;
        }
      }
      ctx.putImageData(img, cx, cy);
    }
    fog.dirty.clear();
    this.fogTex.refresh();
  }

  setView(z: number) {
    this.viewZ = z;
    const top = z === 0;
    this.fogImg?.setVisible(top);
    for (const img of this.siteSprites.values()) img.setVisible(top);
    this.layer.setVisible(top);
    this.relief.setVisible(top);
    for (const r of this.rampSprites) r.setVisible(top);
    for (const img of this.objSprites.values()) img.setVisible(top);
    for (const sp of this.bSprites.values()) {
      sp.img.setVisible(top);
      sp.bar.setVisible(top);
      sp.glow?.setVisible(top);
    }
    for (const img of this.denSprites.values()) img.setVisible(top);
    this.underLayer.setVisible(!top);
    this.underRelief.setVisible(!top);
    for (const img of this.underObj.values()) img.setVisible(!top);
    for (const e of this.entranceSprites) e.img.setVisible(e.z === z);
    for (const m of this.marks.values()) m.setVisible(m.getData("z") === z);
    this.game.events.emit("view:changed", z);
  }

  /** Grottes et mines : bouche en surface, échelle de sortie au sous-sol. */
  private drawEntrances() {
    for (const e of this.entranceSprites) e.img.destroy();
    this.entranceSprites = [];
    for (const cv of this.colony.world.caves) {
      this.entranceSprites.push({ img: this.add.image(cv.x * TILE, (cv.y + 1) * TILE, "cave").setOrigin(0, 1).setDepth(cv.y + 0.85), z: 0 });
    }
    for (const e of this.colony.entrances()) {
      this.entranceSprites.push({ img: this.add.image(e.x * TILE, e.y * TILE, "ladder").setOrigin(0).setDepth(0.7), z: 1 });
    }
    for (const e of this.entranceSprites) e.img.setVisible(e.z === this.viewZ);
  }

  init(data: { fresh?: boolean; opts?: NewGameOptions; seed?: number }) {
    this.freshStart = !!data?.fresh;
    this.newOpts = data?.opts ?? null;
    this.newSeed = data?.seed ?? 0;
  }

  create() {
    this.colony = this.loadOrCreate();
    this.objSprites.clear();
    this.bSprites.clear();
    this.marks.clear();
    this.labels.clear();
    this.trustBars.clear();
    this.denSprites.clear();
    this.siteSprites.clear();
    this.ghostMarks.clear();
    this.rampSprites = [];
    this.underObj.clear();
    this.entranceSprites = [];
    this.viewZ = 0;
    this.lastSelZ = 0;
    this.placing = null;
    this.selectedId = this.colony.villagers[0].id;
    this.group = new Set([this.selectedId]);
    this.rings = [];
    this.season = -1;
    if (this.registry.get("speed") === undefined) this.registry.set("speed", 1);

    this.buildMap();
    for (const o of this.colony.world.objects.values()) this.addObjectSprite(o);
    for (const o of this.colony.under.objects.values()) this.addObjectSprite(o, 1);
    this.drawEntrances();
    for (const b of this.colony.buildings) this.addBuildingSprite(b);
    for (const d of this.colony.dens) this.addDenSprite(d);
    this.ring = this.add.ellipse(0, 0, 24, 9, 0xffe066, 0.55).setDepth(1);
    for (const v of this.colony.villagers) this.addVillager(v);
    for (const w of this.colony.wolves) w.attach(this);
    for (const g of this.colony.graves) this.addGrave(g);
    // Lieux à explorer
    for (const st of this.colony.sites) {
      const img = this.add.image(st.x * TILE, (st.y + 1) * TILE, `site-${st.kind}`).setOrigin(0, 1).setDepth(st.y + 0.9);
      if (st.kind === "ruin" && st.looted) img.setAlpha(0.6);
      this.siteSprites.set(st.id, img);
    }
    if (this.textures.exists("fog")) this.textures.remove("fog");
    this.fogTex = this.textures.createCanvas("fog", MAP_W, MAP_H)!;
    this.fogImg = this.add.image(0, 0, "fog").setOrigin(0).setScale(TILE).setDepth(99);
    this.fogImg.texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
    for (let i = 0; i < chunksX() * Math.ceil(MAP_H / CHUNK); i++) this.colony.fog.dirty.add(i);
    this.drawFog();

    this.moveMarker = this.add.rectangle(0, 0, TILE, TILE).setOrigin(0).setStrokeStyle(2, 0xffffff, 0.9).setDepth(500).setVisible(false);
    this.zoneBox = this.add.rectangle(0, 0, TILE, TILE, 0xffe066, 0.22).setOrigin(0).setStrokeStyle(2, 0xffe066, 1).setDepth(600).setVisible(false);
    this.ghost = this.add.image(0, 0, "b-stock").setOrigin(0, 1).setAlpha(0.7).setDepth(550).setVisible(false);
    this.ghostBox = this.add.rectangle(0, 0, TILE, TILE).setOrigin(0).setStrokeStyle(2, 0xffffff).setDepth(551).setVisible(false);

    this.listenColony();
    this.setupCamera();
    this.setupInput();
    this.listenUI();

    const onHide = () => document.visibilityState === "hidden" && this.save();
    document.addEventListener("visibilitychange", onHide);
    this.events.once("shutdown", () => document.removeEventListener("visibilitychange", onHide));

    if (this.scene.isActive("ui")) this.scene.stop("ui");
    this.scene.launch("ui");
    (window as unknown as { __colony: Colony }).__colony = this.colony;
  }

  // ---------- Partie : chargement / sauvegarde ----------

  private loadOrCreate(): Colony {
    const params = new URLSearchParams(location.search);
    const urlSeed = Number(params.get("seed"));
    const size = (o?: { mapSize?: MapSize }) => setMapSize(MAP_SIZES[o?.mapSize ?? "normal"].w, MAP_SIZES[o?.mapSize ?? "normal"].h);
    if (this.newOpts) size(this.newOpts);
    if (this.newOpts) return new Colony(this.newSeed || Math.floor(Math.random() * 1e9), undefined, this.newOpts);
    if (!this.freshStart && !urlSeed) {
      try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (raw) {
          const save = JSON.parse(raw) as ColonySave;
          if (save.v === 1) {
            setMapSize(save.mapW ?? 80, save.mapH ?? 60);
            return new Colony(save.seed, save);
          }
        }
      } catch {
        /* sauvegarde illisible ou stockage indisponible : nouvelle partie */
      }
    }
    const seed = urlSeed || Math.floor(Math.random() * 1e9);
    const cls = (params.get("class") as ClassId) || "warrior";
    const job = (params.get("job") as JobId) || null;
    const mapSize: MapSize = params.get("size") === "large" ? "large" : "normal";
    size({ mapSize });
    return new Colony(seed, undefined, {
      mapSize,
      evolution: Number(params.get("evo") ?? 1),
      heroClass: CLASSES[cls] ? cls : "warrior",
      heroJob: job && JOBS[job] ? job : null,
      heroMain: params.get("main") === "job" ? "job" : "class",
      scenario: (params.get("scenario") as NewGameOptions["scenario"]) || "pioneers",
      heroRace: (params.get("race") as NewGameOptions["heroRace"]) || "human",
    });
  }

  save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.colony.toSave()));
    } catch {
      /* stockage indisponible (navigation privée…) : on continue sans sauvegarde */
    }
  }

  newGame() {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      /* rien */
    }
    this.scene.stop("ui");
    this.scene.start("newgame");
  }

  // ---------- Affichage ----------

  /** Index de tuile selon le terrain et la hauteur (plateau = version plus claire). */
  private tileIndex(x: number, y: number, z = 0) {
    if (z === 1) return this.colony.under.terrain[y][x] === "mountain" ? 12 : 11;
    const w = this.colony.world;
    const t = w.terrain[y][x];
    const high = w.heightAt({ x, y }) === 1;
    if (t === "grass") {
      // Herbe : surtout unie, parfois touffue ou fleurie (répartition pseudo-aléatoire)
      const h = Math.imul((x * 73856093) ^ (y * 19349663), 2654435761) >>> 0;
      const r = (h % 1000) / 1000;
      const v = r < 0.06 ? 2 : r < 0.2 ? 1 : 0;
      return high ? 7 + v : v;
    }
    if (t === "rocky") return high ? 10 : 5;
    return { sand: 3, water: 4, mountain: 6 }[t];
  }

  private buildMap() {
    const w = this.colony.world;
    const data = w.terrain.map((row, y) => row.map((_t, x) => this.tileIndex(x, y)));
    const map = this.make.tilemap({ data, tileWidth: TILE, tileHeight: TILE });
    const ts = map.addTilesetImage("tiles", "tiles", TILE, TILE, 0, 0)!;
    this.layer = map.createLayer(0, ts, 0, 0)!;
    this.relief = this.add.graphics().setDepth(0.5);
    // Sous-sol : une seconde carte, cachée tant qu'on regarde la surface
    const u = this.colony.under;
    const udata = u.terrain.map((row, y) => row.map((_t, x) => this.tileIndex(x, y, 1)));
    const umap = this.make.tilemap({ data: udata, tileWidth: TILE, tileHeight: TILE });
    const uts = umap.addTilesetImage("tiles", "tiles", TILE, TILE, 0, 0)!;
    this.underLayer = umap.createLayer(0, uts, 0, 0)!.setVisible(false);
    this.underRelief = this.add.graphics().setDepth(0.5).setVisible(false);
    this.drawRelief();
    this.drawRelief(1);
  }

  /** Falaises (face sombre sous un plateau ou une montagne), ombres latérales, rampes. */
  private drawRelief(z = 0) {
    const w = this.colony.layer(z);
    const g = z === 1 ? this.underRelief : this.relief;
    g.clear();
    if (z === 0) {
      for (const img of this.rampSprites) img.destroy();
      this.rampSprites = [];
    }
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        const p = { x, y };
        const lv = w.level(p);
        if (z === 0 && w.isRamp(p) && !this.colony.buildingAt(p)) {
          this.rampSprites.push(this.add.image(x * TILE, y * TILE, "ramp").setOrigin(0).setDepth(0.6).setVisible(this.viewZ === 0));
        }
        if (lv === 0) continue;
        const ramp = w.isRamp(p);
        const below = { x, y: y + 1 };
        if (y + 1 < MAP_H && w.level(below) < lv && !(ramp || w.isRamp(below))) {
          // Face de falaise en haut de la case du dessous
          const hgt = lv - w.level(below) >= 2 ? 14 : 11;
          const top = (y + 1) * TILE;
          const dark = z === 1;
          g.fillStyle(dark ? 0x2c2630 : lv === 2 ? 0x5d6470 : 0x7a5f45, 1).fillRect(x * TILE, top, TILE, hgt);
          g.fillStyle(dark ? 0x463c48 : lv === 2 ? 0x777f8c : 0x977a5a, 1).fillRect(x * TILE, top, TILE, 2);
          g.fillStyle(0x3e2d3c, 1).fillRect(x * TILE, top + hgt - 2, TILE, 2);
          g.fillStyle(0x3e2d3c, 0.35);
          for (let i = 4; i < TILE; i += 9) g.fillRect(x * TILE + i, top + 3, 2, hgt - 5);
        }
        for (const dx of [-1, 1]) {
          const side = { x: x + dx, y };
          if (x + dx < 0 || x + dx >= MAP_W || w.level(side) >= lv || ramp || w.isRamp(side)) continue;
          g.fillStyle(0x000000, 0.22).fillRect(dx < 0 ? x * TILE - 4 : (x + 1) * TILE, y * TILE, 4, TILE);
        }
        const above = { x, y: y - 1 };
        if (y > 0 && w.level(above) < lv && !ramp) g.fillStyle(0xffffff, 0.18).fillRect(x * TILE, y * TILE, TILE, 2);
      }
    }
  }

  private addVillager(v: Villager) {
    v.attach(this);
    if (v.name === "Gobelin") v.sprite?.setTint(0x9be070); // peau verte
    const label = this.add
      .text(0, 0, v.name, { fontFamily: "system-ui, sans-serif", fontSize: "10px", color: "#ffffff", stroke: "#000000", strokeThickness: 3, resolution: DPR })
      .setOrigin(0.5, 1)
      .setResolution(3)
      .setDepth(700);
    this.labels.set(v.id, label);
    this.trustBars.set(v.id, this.add.graphics().setDepth(700));
  }

  /** Texture d'un objet : 3 variantes d'arbres, orange en automne. */
  private objTexture(o: WorldObject) {
    if (o.type === "bush") return o.berries ? "bush" : "bush-empty";
    if (o.type === "iron" || o.type === "gold") return `ore-${o.type}`;
    if (o.type === "tree") return `${this.colony.clock.season === 2 ? "treeA" : "tree"}${(o.x * 7 + o.y * 3) % 3}`;
    return o.type;
  }

  private addObjectSprite(o: WorldObject, z = 0) {
    const tex = this.objTexture(o);
    const img = this.add.image(o.x * TILE, (o.y + 1) * TILE, tex).setOrigin(0, 1).setDepth(o.y + 0.9).setVisible(this.viewZ === z);
    (z === 1 ? this.underObj : this.objSprites).set(key(o), img);
  }

  private addDenSprite(d: Den) {
    const img = this.add.image(d.x * TILE + 16, (d.y + 1) * TILE, "den").setOrigin(0.5, 1).setDepth(d.y + 0.9).setVisible(this.viewZ === 0);
    this.denSprites.set(d.id, img);
    this.refreshDen(d);
  }

  private refreshDen(d: Den) {
    this.denSprites.get(d.id)?.setScale(0.9 + d.level * 0.15);
  }

  /** Effets visuels des capacités de classe. */
  private fx(e: { kind: "arrow" | "fireball" | "heal" | "grow"; from?: Point; to: Point; z?: number }) {
    if ((e.z ?? 0) !== this.viewZ) return;
    const c = (p: Point) => ({ x: p.x * TILE + 16, y: p.y * TILE + 16 });
    const to = c(e.to);
    if (e.kind === "arrow" || e.kind === "fireball") {
      const from = c(e.from!);
      const big = e.kind === "fireball";
      const ball = this.add.circle(from.x, from.y, big ? 6 : 2, big ? 0xff8a2a : 0xf3e3b0).setDepth(800);
      if (big) ball.setStrokeStyle(2, 0xffe08a);
      this.tweens.add({
        targets: ball, x: to.x, y: to.y, duration: big ? 260 : 140,
        onComplete: () => {
          ball.destroy();
          if (!big) return;
          const boom = this.add.circle(to.x, to.y, 6, 0xffb040, 0.8).setDepth(800);
          this.tweens.add({ targets: boom, scale: 3, alpha: 0, duration: 300, onComplete: () => boom.destroy() });
        },
      });
    } else {
      const t = this.add
        .text(to.x, to.y - 10, e.kind === "heal" ? "+" : "❦", { fontFamily: "system-ui, sans-serif", fontSize: "14px", color: e.kind === "heal" ? "#7dff8a" : "#b6f08a", stroke: "#000", strokeThickness: 3, resolution: DPR * 2 })
        .setOrigin(0.5)
        .setResolution(3)
        .setDepth(800);
      this.tweens.add({ targets: t, y: to.y - 30, alpha: 0, duration: 900, onComplete: () => t.destroy() });
    }
  }

  private addBuildingSprite(b: Building) {
    const img = this.add.image(b.x * TILE, (b.y + b.h) * TILE, buildingTexture(b)).setOrigin(0, 1).setDepth(b.y + b.h - 0.1);
    const bar = this.add.graphics().setDepth(400);
    img.setVisible(this.viewZ === 0);
    bar.setVisible(this.viewZ === 0);
    this.bSprites.set(b.id, { img, bar });
    this.refreshBuilding(b);
  }

  private refreshBuilding(b: Building) {
    const s = this.bSprites.get(b.id);
    if (!s) return;
    const bp = BLUEPRINTS[b.type];
    s.img.setTexture(buildingTexture(b)).setAlpha(b.built ? 1 : 0.45).setTint(b.built ? 0xffffff : 0xb8d8ff);
    s.bar.clear();
    if (b.built && !b.upgrading && b.hp !== undefined && bp.hp && b.hp < bp.hp) {
      const x = b.x * TILE + 2;
      const y = b.y * TILE - 6;
      const w = b.w * TILE - 4;
      s.bar.fillStyle(0x000000, 0.6).fillRect(x, y, w, 4);
      s.bar.fillStyle(b.hp < bp.hp * 0.35 ? 0xe0604c : 0xe9a93c, 1).fillRect(x, y, (w * b.hp) / bp.hp, 4);
    }
    if (!b.built || b.upgrading) {
      const cost = Object.values(b.upgrading ? floorCost(b) : bp.cost).reduce((a, n) => a + (n ?? 0), 0);
      const left = Object.values(remaining(b)).reduce((a, n) => a + (n ?? 0), 0);
      const ratio = cost ? 1 - left / cost : 1;
      const x = b.x * TILE + 2;
      const y = b.y * TILE - 8;
      const w = b.w * TILE - 4;
      s.bar.fillStyle(0x000000, 0.6).fillRect(x, y, w, 5);
      s.bar.fillStyle(0x8fd17a, 1).fillRect(x, y, w * ratio, 5);
    }
    if (b.built && bp.light && !s.glow) {
      s.glow = this.add
        .image((b.x + 0.5) * TILE, (b.y + 0.5) * TILE, "light")
        .setScale(0.35)
        .setTint(0xffa040)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(b.y + 1)
        .setAlpha(0.5)
        .setVisible(this.viewZ === 0);
      this.tweens.add({ targets: s.glow, alpha: 0.25, scale: 0.32, duration: 260, yoyo: true, repeat: -1, ease: "Sine.inOut" });
    }
  }

  private listenColony() {
    const c = this.colony;
    c.on("object:removed", (k: string, z = 0) => {
      const m = z === 1 ? this.underObj : this.objSprites;
      m.get(k)?.destroy();
      m.delete(k);
    });
    c.on("under:changed", () => {
      for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) this.underLayer.putTileAt(this.tileIndex(x, y, 1), x, y);
      for (const [k, img] of this.underObj) {
        if (!c.under.objects.has(k)) {
          img.destroy();
          this.underObj.delete(k);
        }
      }
      this.drawRelief(1);
      this.drawEntrances();
    });
    c.on("object:changed", (o: WorldObject) => {
      this.objSprites.get(key(o))?.setTexture(this.objTexture(o));
    });
    c.on("building:added", (b: Building) => this.addBuildingSprite(b));
    c.on("object:added", (o: WorldObject) => this.addObjectSprite(o));
    c.on("terrain:changed", (p: Point, z = 0) => {
      (z === 1 ? this.underLayer : this.layer).putTileAt(this.tileIndex(p.x, p.y, z), p.x, p.y);
      this.marks.get(`${z}:${key(p)}`)?.destroy();
      this.marks.delete(`${z}:${key(p)}`);
      this.drawRelief(z);
    });
    c.on("den:added", (d: Den) => this.addDenSprite(d));
    c.on("den:changed", (d: Den) => this.refreshDen(d));
    c.on("den:removed", (d: Den) => {
      this.denSprites.get(d.id)?.destroy();
      this.denSprites.delete(d.id);
    });
    c.on("fx", (e: Parameters<GameScene["fx"]>[0]) => this.fx(e));
    c.on("building:changed", (b: Building) => {
      this.refreshBuilding(b);
      if (b.type === "mine" && b.built) this.drawEntrances();
    });
    const dropSprite = (b: Building) => {
      const sp = this.bSprites.get(b.id);
      sp?.img.destroy();
      sp?.bar.destroy();
      sp?.glow?.destroy();
      this.bSprites.delete(b.id);
    };
    c.on("building:moved", (b: Building) => {
      dropSprite(b);
      this.addBuildingSprite(b);
    });
    c.on("building:removed", (b: Building) => dropSprite(b));
    c.on("order:end", (_v: Villager, o: Order) => {
      if (o.kind === "harvest" || o.kind === "dig") {
        const mk = `${o.z ?? 0}:${key(o.at)}`;
        this.marks.get(mk)?.destroy();
        this.marks.delete(mk);
      }
    });
    c.on("toast", (msg: string) => this.game.events.emit("toast", msg));
    c.on("wolf:added", (w: Wolf) => w.attach(this));
    c.on("fog:changed", () => this.drawFog());
    // Sons du monde : plus forts près de la caméra, muets loin ou sur l'autre couche
    c.on("sfx", (id: SfxId, p: Point, z = 0) => {
      if (z !== this.viewZ) return;
      const v = this.cameras.main.worldView;
      const d = Math.hypot((p.x + 0.5) * TILE - v.centerX, (p.y + 0.5) * TILE - v.centerY) / TILE;
      const reach = id === "wolf" || id === "werewolf" ? 40 : 18;
      Audio.play(this, id, 1 - d / reach);
    });
    c.on("fx", (e: { kind: string; to: Point; z: number }) => {
      const id: SfxId | null = e.kind === "fireball" ? "magic" : e.kind === "arrow" ? "swing2" : null;
      if (id) c.emit("sfx", id, e.to, e.z);
    });
    c.on("villager:added", (v: Villager) => this.addVillager(v));
    c.on("villager:left", (v: Villager) => {
      v.sprite?.destroy();
      this.trustBars.get(v.id)?.destroy();
      this.trustBars.delete(v.id);
      this.labels.get(v.id)?.destroy();
      this.labels.delete(v.id);
      this.game.events.emit("npc:close", v.id);
      this.group.delete(v.id);
      // Le personnage choisi est mort : on passe au suivant
      if (v.recruited && this.selectedId === v.id) {
        const next = this.colony.hero();
        if (next) this.select(next);
      }
    });
    c.on("grave:added", (g: { x: number; y: number; name: string }) => this.addGrave(g));
    c.on("game:over", () => this.game.events.emit("toast", "Tous tes villageois sont morts… Ouvre ⚙ → Nouvelle partie pour recommencer."));
    c.on("villager:recruited", (v: Villager) => this.game.events.emit("npc:close", v.id));
    c.on("wolf:removed", (w: Wolf) => {
      if (!w.sprite) return;
      const { sprite, hpBar } = w;
      this.tweens.add({ targets: sprite, alpha: 0, duration: 400, onComplete: () => w.detach() });
      hpBar?.clear();
    });
  }

  private setupCamera() {
    const cam = this.cameras.main;
    cam.setBounds(0, 0, MAP_W * TILE, MAP_H * TILE);
    cam.startFollow(this.hero.sprite!, true, 0.1, 0.1);
    this.fitZoom();
    this.scale.on("resize", this.fitZoom, this);
    this.events.once("shutdown", () => this.scale.off("resize", this.fitZoom, this));
  }

  /** Zoom minimal effectif : jamais plus petit que ce qu'il faut pour que la carte remplisse l'écran. */
  zoomMin() {
    return Math.max(ZOOM_MIN, this.scale.width / DPR / (MAP_W * TILE), this.scale.height / DPR / (MAP_H * TILE));
  }

  /** Zoom de départ : ~10 tuiles en hauteur, ou le dernier zoom choisi. */
  private fitZoom() {
    if (!this.zoom) {
      let saved = 0;
      try {
        saved = Number(localStorage.getItem(ZOOM_KEY)) || 0;
      } catch {
        /* rien */
      }
      this.zoom = saved || Math.max(1, Math.round(this.scale.height / DPR / (TILE * 10)));
    }
    this.setZoom(this.zoom, false);
  }

  /** Applique un zoom, borné entre le minimum et le maximum. */
  setZoom(z: number, remember = true) {
    const min = this.zoomMin();
    const clamped = Phaser.Math.Clamp(z, min, ZOOM_MAX);
    this.zoom = clamped;
    this.cameras.main.setZoom(clamped * DPR); // zoom « joueur » × densité de l'écran
    if (remember) {
      try {
        localStorage.setItem(ZOOM_KEY, String(clamped));
      } catch {
        /* rien */
      }
    }
    return clamped;
  }

  zoomBy(factor: number) {
    const before = this.zoom;
    const after = this.setZoom(before * factor);
    if (after === before) this.game.events.emit("toast", factor > 1 ? "Zoom maximum" : "Zoom minimum");
  }

  // ---------- Commandes venant de l'interface ----------

  private listenUI() {
    const ev = this.game.events;
    const handlers: [string, (...a: never[]) => void][] = [
      ["build:choose", (type: BuildingType) => this.startPlacing(type)],
      ["bld:build", (id: number) => this.selection.forEach((v) => v.enqueue({ kind: "build", site: id }))],
      ["bld:deposit", () => this.selection.forEach((v) => v.enqueue({ kind: "deposit" }))],
      ["bld:sleep", () => this.selection.forEach((v) => v.interrupt({ kind: "sleep" }))],
      ["bld:move", (id: number) => {
        const b = this.colony.building(id);
        if (b) this.startPlacing(b.type, b);
      }],
      ["bld:cancel", (id: number) => {
        const b = this.colony.building(id);
        if (b) {
          const floor = !!b.upgrading;
          if (!this.colony.cancelSite(b)) return this.game.events.emit("toast", "Entrepôts pleins : impossible de récupérer les matériaux, libère de la place d'abord");
          this.game.events.emit("toast", floor ? "Étage annulé, matériaux rendus au stock" : "Chantier annulé, matériaux rendus au stock");
        }
      }],
      ["village:upgrade", () => this.game.events.emit("toast", this.colony.upgradeTier())],
      ["bld:floor", (id: number) => {
        const b = this.colony.building(id);
        if (!b) return;
        const msg = this.colony.startFloor(b);
        this.game.events.emit("toast", msg);
        if (b.upgrading) this.selection.forEach((v) => v.enqueue({ kind: "build", site: b.id }));
      }],
      ["bld:upgrade", (id: number) => {
        const b = this.colony.building(id);
        if (!b) return;
        this.game.events.emit("toast", this.colony.upgradeBuilding(b));
        if (!b.built) this.selection.forEach((v) => v.enqueue({ kind: "build", site: b.id }));
      }],
      ["tech:start", (id: TechId) => this.game.events.emit("toast", this.colony.startResearch(id))],
      ["build:confirm", () => this.confirmPlacing()],
      ["build:again", () => this.confirmPlacing(true)],
      ["build:undo", () => this.undoLastPlan()],
      ["build:cancel", () => this.stopPlacing()],
      ["cam:follow", () => this.select(this.sel)],
      ["move:to", (p: Point) => this.moveGroup(this.colony.world.nearestWalkable(p), 0)],
      ["cam:look", (p: Point) => {
        const cam = this.cameras.main;
        cam.stopFollow();
        cam.pan(p.x * TILE + TILE / 2, p.y * TILE + TILE / 2, 400);
      }],
      ["cam:zoom", (factor: number) => this.zoomBy(factor)],
      ["hero:eat", () => this.selection.forEach((v) => v.interrupt({ kind: "eat" }))],
      ["hero:sleep", () => this.selection.forEach((v) => v.interrupt({ kind: "sleep" }))],
      ["hero:cancel", () => this.selection.forEach((v) => v.clear())],
      ["select", (id: number) => {
        const v = this.colony.villagerById(id);
        if (v) this.select(v);
      }],
      ["select:toggle", (id: number) => {
        const v = this.colony.villagerById(id);
        if (v) this.toggleGroup(v);
      }],
      ["select:all", () => this.selectAll()],
      ["npc:do", (id: number, what: "chat" | "gift" | "recruit") => this.sel.enqueue({ kind: "talk", npc: id, what })],
      ["npc:fight", (id: number) => this.selection.forEach((v) => v.interrupt({ kind: "fight", target: id }))],
      ["furn:place", (id: number, slot: number, f: FurnitureId) => {
        const b = this.colony.building(id);
        if (b) this.game.events.emit("toast", this.colony.placeFurniture(b, slot, f));
      }],
      ["furn:remove", (id: number, slot: number) => {
        const b = this.colony.building(id);
        if (b) this.game.events.emit("toast", this.colony.removeFurniture(b, slot));
      }],
      ["bld:repair", (id: number) => this.selection.forEach((v) => v.enqueue({ kind: "repair", site: id }))],
      ["hero:occupation", (occ: Occupation) => {
        this.sel.occupation = occ;
        this.game.events.emit("toast", `${this.sel.name} : ${occupationName(occ)}`);
      }],
      ["hero:perk", (perk: PerkId) => this.game.events.emit("toast", this.sel.buyPerk(perk))],
      ["hero:classperk", (id: string) => this.game.events.emit("toast", this.sel.buyClassPerk(id))],
      ["game:new", () => this.newGame()],
    ];
    for (const [name, fn] of handlers) ev.on(name, fn);
    this.events.once("shutdown", () => handlers.forEach(([name, fn]) => ev.off(name, fn)));
  }

  /** Placer un nouveau plan, ou déplacer un chantier / bâtiment existant (`moving`). */
  private startPlacing(type: BuildingType, moving?: Building) {
    if (this.viewZ !== 0) this.setView(0);
    this.placedPlans = [];
    if (!moving) {
      const can = this.colony.canBuild(type);
      if (!can.ok) return this.game.events.emit("toast", `${BLUEPRINTS[type].name} : ${can.reason}`);
    } else if (moving.built && !BLUEPRINTS[type].movable) {
      return this.game.events.emit("toast", `${BLUEPRINTS[type].name} ne peut pas être déplacé`);
    }
    const t = this.sel.tile;
    this.placing = moving
      ? { type, x: moving.x, y: moving.y, valid: false, set: true, moveId: moving.id }
      : { type, x: t.x + 1, y: t.y + 1, valid: false, set: true };
    this.ghost.setTexture(BLUEPRINTS[type].texture);
    this.updateGhost();
  }

  private stopPlacing() {
    this.placing = null;
    this.ghost.setVisible(false);
    this.ghostBox.setVisible(false);
    this.game.events.emit("place:end");
  }

  private updateGhost() {
    const p = this.placing;
    if (!p) return;
    const bp = BLUEPRINTS[p.type];
    const moving = p.moveId !== undefined ? this.colony.building(p.moveId) : undefined;
    // Pour un déplacement, l'emplacement actuel du bâtiment ne compte pas comme occupé
    const blocks = moving && !BLUEPRINTS[moving.type].walkable;
    if (moving) this.colony.world.setBlocked(moving.x, moving.y, moving.w, moving.h, false);
    p.valid = p.set && this.colony.canPlace(p.type, p.x, p.y, moving);
    if (moving && blocks) this.colony.world.setBlocked(moving.x, moving.y, moving.w, moving.h, true);
    // Il faut aussi pouvoir l'atteindre (plateau sans rampe, forêt fermée…)
    p.reachable = true;
    if (p.valid) {
      const w = this.colony.world;
      const from = this.sel.z === 0 ? this.sel.tile : this.colony.world.spawn;
      p.reachable = findPath(from, adjacentTo(p.x, p.y, bp.w, bp.h), (q) => w.isWalkable(q), w.canStep) !== null;
      p.valid = p.reachable;
    }
    this.ghost.setPosition(p.x * TILE, (p.y + bp.h) * TILE).setVisible(p.set).setTint(p.valid ? 0xc8ffc8 : 0xff8080);
    this.ghostBox.setPosition(p.x * TILE, p.y * TILE).setSize(bp.w * TILE, bp.h * TILE).setVisible(p.set).setStrokeStyle(2, p.valid ? 0x8fd17a : 0xff5050);
    this.game.events.emit("place:update", { type: p.type, valid: p.valid, set: p.set, moving: p.moveId !== undefined, unreachable: p.reachable === false });
  }

  /** Plans posés pendant ce placement (pour « annuler le dernier »). */
  private placedPlans: number[] = [];

  /** Retire le dernier plan posé (matériaux livrés rendus au stock). */
  private undoLastPlan() {
    const id = this.placedPlans.pop();
    const b = id !== undefined ? this.colony.building(id) : undefined;
    if (!b || b.built) return this.game.events.emit("toast", "Aucun plan à annuler");
    if (!this.colony.cancelSite(b)) return this.game.events.emit("toast", "Entrepôts pleins : impossible de récupérer les matériaux");
    this.game.events.emit("toast", `Plan retiré : ${BLUEPRINTS[b.type].name}`);
  }

  /** Total des matériaux qu'il reste à livrer sur tous les chantiers du joueur. */
  private pendingNeeds() {
    const need: Record<string, number> = {};
    for (const b of this.colony.buildings) {
      if (b.owner !== undefined || (b.built && !b.upgrading)) continue;
      for (const [k, n] of Object.entries(remaining(b))) need[k] = (need[k] ?? 0) + (n ?? 0);
    }
    return need;
  }

  private confirmPlacing(again = false) {
    const p = this.placing;
    if (!p) return;
    this.updateGhost(); // quelqu'un a pu venir se poser sur l'emplacement entre-temps
    if (!p.valid) return this.game.events.emit("toast", "Emplacement occupé : déplace le plan");
    if (p.moveId !== undefined) {
      const b = this.colony.building(p.moveId);
      if (b && this.colony.relocate(b, p.x, p.y)) {
        this.selection.forEach((v) => v.enqueue({ kind: "build", site: b.id }));
        this.game.events.emit("toast", `${BLUEPRINTS[b.type].name} : déplacement lancé`);
      }
      return this.stopPlacing();
    }
    const cost = BLUEPRINTS[p.type].cost;
    if (!this.colony.canAfford(cost)) {
      const a = this.colony.available();
      const miss = Object.fromEntries(Object.entries(cost).map(([k, n]) => [k, Math.max(0, (n ?? 0) - ((a as Record<string, number>)[k] ?? 0))]).filter(([, n]) => (n as number) > 0));
      this.game.events.emit("toast", `Il manque ${bagToString(miss)} (stock + sacs des villageois)`);
      return;
    }
    const b = this.colony.addBuilding(p.type, p.x, p.y);
    this.placedPlans.push(b.id);
    this.selection.forEach((v) => v.enqueue({ kind: "build", site: b.id }));
    // Prévenir si le stock ne couvrira pas tous les chantiers en attente
    const need = this.pendingNeeds();
    const have = this.colony.available() as Record<string, number>;
    const short = Object.entries(need).filter(([k, n]) => (have[k] ?? 0) < n);
    if (short.length) this.game.events.emit("toast", `Plan posé · stock + sacs ne suffisent pas pour tous les chantiers (manque : ${bagToString(Object.fromEntries(short.map(([k, n]) => [k, n - (have[k] ?? 0)])))})`);
    if (!again) return this.stopPlacing();
    // « Encore » : on prépare le plan suivant juste à côté
    const bp = BLUEPRINTS[p.type];
    for (const [dx, dy] of [[bp.w + 1, 0], [0, bp.h + 1], [-(bp.w + 1), 0], [0, -(bp.h + 1)], [bp.w, 0], [0, bp.h]]) {
      p.x = b.x + dx;
      p.y = b.y + dy;
      this.updateGhost();
      if (p.valid) return;
    }
    p.x = b.x + bp.w + 1;
    p.y = b.y;
    this.updateGhost();
  }

  // ---------- Touches ----------

  private setupInput() {
    this.input.on("pointerdown", (p: Phaser.Input.Pointer) => {
      if (this.overUI(p)) return;
      const tile = this.worldTile(p);
      this.press = { x: p.x, y: p.y, since: this.time.now, mode: "tap", start: tile, lastX: p.x, lastY: p.y };
      // Placement : un appui sur le plan permet de le faire glisser
      const pl = this.placing;
      if (pl) {
        const bp = BLUEPRINTS[pl.type];
        if (tile.x >= pl.x - 1 && tile.x <= pl.x + bp.w && tile.y >= pl.y - 1 && tile.y <= pl.y + bp.h) {
          this.press.mode = "ghost";
          this.press.grab = { x: tile.x - pl.x, y: tile.y - pl.y };
        }
      }
    });
    this.input.on("wheel", (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
      if (this.overUI(p) || dy === 0) return;
      this.setZoom(this.zoom * (dy > 0 ? 1 / 1.12 : 1.12));
    });
    this.input.on("pointerup", (p: Phaser.Input.Pointer) => {
      const press = this.press;
      this.press = null;
      if (!press) return;
      if (press.mode === "ghost") return this.updateGhost();
      if (press.mode === "zone") {
        this.zoneBox.setVisible(false);
        const end = this.worldTile(p);
        if (press.info && end.x === press.start.x && end.y === press.start.y) return; // simple consultation
        this.applyZone(press.start, end);
      } else if (press.mode === "tap" && p.getDistance() <= TAP_MAX_MOVE) {
        this.onTap(this.worldTile(p));
      }
    });
  }

  /**
   * Fiche d'une ressource : l'essentiel pour tous ; les chiffres et les sous-produits seulement
   * si quelqu'un au village a la connaissance (sinon un indice sur la compétence à acquérir).
   */
  private resourceInfo(o: WorldObject) {
    const c = this.colony;
    const names = { tree: "🌲 Arbre", rock: "🪨 Rocher", bush: "🍓 Buisson", iron: "⛓ Filon de fer", gold: "✨ Filon d'or" } as const;
    const h = HARVEST[o.type];
    const lore = o.type === "tree" ? "woodlore" : o.type === "bush" ? "plantlore" : "stonelore";
    if (!c.knows(lore)) return `${names[o.type]} : donne du ${ITEMS[h.item].name}.\nPersonne n'en sait plus (il faut ${LORE[lore].how}).`;
    const skill = skillOfItem(h.item);
    const rank = o.type === "gold" ? 3 : o.type === "iron" ? 2 : 1;
    const v = this.sel;
    const lvl = v.level(skill);
    const f = xpFactor(lvl, rank);
    const secs = (h.ms / (v.skillMul(skill) * (v.has("quick") ? 1.15 : 1) * (c.has("iron_tools") ? 1.2 : 1) * (1 + (v.cm[skill] ?? 0)) * (1 + (v.cm.harvest ?? 0)))) / 1000;
    const lines = [`${names[o.type]} : ${h.n + (v.has("abundance") ? 1 : 0)} ${ITEMS[h.item].name} par récolte · ${SKILLS[skill].name} · rang ${rank}`];
    if (o.type === "bush" && !o.berries) lines.push("Plus de baies : elles repoussent avec le temps");
    lines.push(`XP pleine jusqu'au niveau ${3 * rank} ; ${v.name} (niv. ${lvl}) : ${secs.toFixed(1)} s, XP ${f >= 1 ? "pleine" : `−${Math.round((1 - f) * 100)} %`}`);
    const extras = { tree: ["sap"], rock: ["gems"], iron: ["gems", "mana"], gold: ["gems", "mana"], bush: ["herbs"] }[o.type] as LoreId[];
    lines.push(extras.map((id) => (c.knows(id) ? `✓ ${LORE[id].desc}` : `? Un expert en tirerait plus (${LORE[id].how})`)).join("\n"));
    return lines.join("\n");
  }

  /** Fiche d'une bête (appui long) : détaillée avec la connaissance des bêtes. */
  private beastInfo(w: Wolf) {
    const c = this.colony;
    const names: Record<string, string> = { wolf: "🐺 Loup", deer: "🦌 Cerf", spider: "🕷 Araignée géante", werewolf: "🐺 Loup-garou", wisp: "✧ Feu follet", troll: "👹 Troll des cavernes" };
    if (!c.knows("beastlore")) return `${names[w.kind]}. Personne ne connaît bien cette bête (il faut ${LORE.beastlore.how}).`;
    const st = w.stats;
    const lines = [`${names[w.kind]} : ${Math.round(w.hp)}/${st.hp} PV${st.bite ? ` · morsure ${st.bite}` : st.drain ? ` · aspire ${st.drain} d'énergie` : " · inoffensif"}${st.fearsLight ? " · craint le feu" : ""}`];
    const drops: Record<string, string> = { wolf: "viande", deer: "viande", werewolf: "or", wisp: "cristal de mana", troll: "or, gemmes, viande", spider: "rien" };
    lines.push(`Donne : ${drops[w.kind]}`);
    if (w.kind === "wolf" || w.kind === "deer" || w.kind === "werewolf") lines.push(c.knows("skinning") ? "✓ Dépeçage : la peau" : `? Dépeçage inconnu (${LORE.skinning.how})`);
    if (w.kind === "wolf" || w.kind === "werewolf") lines.push(c.knows("fangs") ? "✓ Trophées : des crocs" : `? Trophées inconnus (${LORE.fangs.how})`);
    if (NOCTURNAL.has(w.kind)) lines.push("Créature de la nuit : la lumière (mage, arme enchantée) la blesse doublement");
    return lines.join("\n");
  }

  private overUI(p: Phaser.Input.Pointer) {
    const ui = this.scene.get("ui") as UIScene | undefined;
    if (!ui || !ui.scene.isActive()) return false;
    // Une fenêtre ouverte : la carte ne bouge plus (on fait défiler la fenêtre, pas la carte)
    return ui.isModalOpen() || ui.input.hitTestPointer(p).length > 0;
  }

  private worldTile(p: Phaser.Input.Pointer): Point {
    const wp = p.positionToCamera(this.cameras.main) as Phaser.Math.Vector2;
    return {
      x: Phaser.Math.Clamp(Math.floor(wp.x / TILE), 0, MAP_W - 1),
      y: Phaser.Math.Clamp(Math.floor(wp.y / TILE), 0, MAP_H - 1),
    };
  }

  private onTap(tile: Point) {
    const c = this.colony;
    const z = this.viewZ;
    const L = c.layer(z);
    if (this.placing) {
      Object.assign(this.placing, { x: tile.x, y: tile.y, set: true });
      return this.updateGhost();
    }
    // Toucher une entrée (grotte, mine) ou la sortie : on passe sur la carte de l'autre côté
    if (c.entrances().some((e) => e.x === tile.x && e.y === tile.y)) {
      this.cameras.main.stopFollow();
      this.setView(1 - z);
      this.cameras.main.centerOn(tile.x * TILE + 16, tile.y * TILE + 16);
      return this.game.events.emit("toast", z === 0 ? "Sous-sol" : "Surface");
    }
    // Toucher un personnage : le sélectionner, ou parler à un inconnu
    const who = c.villagerAt(tile, z);
    if (who) {
      if (who.recruited) {
        if (who.id === this.sel.id) this.game.events.emit("sheet:open");
        this.select(who);
      } else if (c.isHostile(who)) {
        for (const v of this.selection) if (v.z === who.z) v.interrupt({ kind: "fight", target: who.id });
      } else this.game.events.emit("npc:open", who.id);
      return;
    }

    const sel = this.sel;
    if (sel.dead) return this.game.events.emit("toast", `${sel.name} est mort, il reviendra bientôt`);

    const wolf = c.wolfNear(tile, 1, z);
    if (wolf) {
      for (const v of this.selection) if (v.z === wolf.z) v.interrupt({ kind: "attack", wolf: wolf.id });
      return;
    }

    if (z === 1) {
      if (isHarvestable(L.objectAt(tile))) return this.queueHarvest(tile, 1);
      if (L.terrain[tile.y][tile.x] === "mountain") return this.queueDig(tile, 1);
      if (L.isWalkable(tile)) this.moveGroup(tile, 1);
      return;
    }

    const site = c.siteAt(tile);
    if (site && c.fog.isExplored(tile)) {
      this.selection.forEach((v, i) => i === 0 && v.enqueue({ kind: "visit", site: site.id }));
      return this.game.events.emit("toast", `${sel.name} va explorer : ${SITE_NAMES[site.kind]}`);
    }
    const den = c.denAt(tile);
    if (den && den.seen) {
      this.selection.forEach((v) => v.enqueue({ kind: "raid", den: den.id }));
      return this.game.events.emit("toast", `${sel.name} va détruire la tanière (niveau ${den.level})`);
    }

    const b = c.buildingAt(tile);
    const ham = b?.owner !== undefined ? c.hamlet(b.owner) : undefined;
    if (b && ham && !b.seen) return c.fog.isExplored(tile) ? this.moveGroup(tile, 0) : undefined; // caché par le brouillard
    if (ham) {
      const people = c.villagers.filter((v) => v.hamletId === ham.id).length;
      this.game.events.emit("toast", `${ham.city ? "Ville" : HAMLET_TIERS[ham.tier ?? 0]} de ${ham.name} · ${ham.pop} habitants (${people} visibles)`);
      return this.game.events.emit("trade:open", ham.id); // son marché
    }
    if (b) return this.game.events.emit("bld:open", b.id);
    if (isHarvestable(c.world.objectAt(tile))) return this.queueHarvest(tile);
    if (c.world.terrain[tile.y][tile.x] === "mountain") return this.queueDig(tile);
    if (c.world.isWalkable(tile)) this.moveGroup(tile, 0); // aller quelque part annule les files
  }

  private addMark(p: Point, z: number, color: number) {
    const k = `${z}:${key(p)}`;
    if (this.marks.has(k)) return false;
    const m = this.add.rectangle(p.x * TILE, p.y * TILE, TILE, TILE).setOrigin(0).setStrokeStyle(2, color, 1).setDepth(450).setData("z", z);
    m.setVisible(z === this.viewZ);
    this.marks.set(k, m);
    return true;
  }

  /** Une cible unique va au membre le plus proche (ou à celui désigné lors d'une répartition de zone). */
  private queueHarvest(p: Point, z = 0, who?: Villager) {
    if (this.addMark(p, z, 0xffe066)) (who ?? this.nearestMember(p, z)).enqueue({ kind: "harvest", at: p, z });
  }

  private queueDig(p: Point, z = 0, who?: Villager) {
    if (this.addMark(p, z, 0xff9f43)) (who ?? this.nearestMember(p, z)).enqueue({ kind: "dig", at: p, z });
  }

  /** Ramassage rapide : tout ce qui est récoltable dans la zone, dans un ordre de parcours efficace. */
  private applyZone(a: Point, b: Point) {
    const z = this.viewZ;
    const w = this.colony.layer(z);
    const todo: Point[] = [];
    for (let y = Math.min(a.y, b.y); y <= Math.max(a.y, b.y); y++) {
      for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x++) {
        if ((isHarvestable(w.objectAt({ x, y })) || w.terrain[y][x] === "mountain") && !this.marks.has(`${z}:${x},${y}`)) todo.push({ x, y });
      }
    }
    // Répartition entre les membres du groupe : chacun prend tour à tour la cible la plus proche de sa dernière
    const members = this.selection.filter((v) => !v.dead);
    const last = new Map(members.map((v) => [v.id, { ...v.tile }]));
    let turn = 0;
    while (todo.length) {
      const v = members[turn++ % members.length];
      const from = last.get(v.id)!;
      let bi = 0;
      let bd = Infinity;
      todo.forEach((p, i) => {
        const d = Math.abs(p.x - from.x) + Math.abs(p.y - from.y);
        if (d < bd) {
          bd = d;
          bi = i;
        }
      });
      const t = todo.splice(bi, 1)[0];
      last.set(v.id, t);
      if (w.terrain[t.y][t.x] === "mountain") this.queueDig(t, z, v);
      else this.queueHarvest(t, z, v);
    }
  }

  // ---------- Boucle ----------

  update(_time: number, delta: number) {
    const speed = this.registry.get("speed") as number; // 0 = pause
    const dt = Math.min(delta, 100) * speed;

    // Pincer à deux doigts : zoom (annule le toucher en cours)
    const p1 = this.input.pointer1;
    const p2 = this.input.pointer2;
    // Doigt fantôme : Phaser croit le 2e doigt encore posé alors qu'il a été levé → on le relâche
    const touches = (window as unknown as { __touches?: number }).__touches;
    if (touches !== undefined && touches < 2 && p2?.isDown) p2.reset();
    if (p1?.isDown && p2?.isDown && (touches === undefined || touches >= 2) && !this.overUI(p1)) {
      const d = Phaser.Math.Distance.Between(p1.x, p1.y, p2.x, p2.y);
      if (this.pinchDist > 0 && d > 0) this.setZoom(this.zoom * (d / this.pinchDist));
      this.pinchDist = d;
      this.press = null;
      this.zoneBox.setVisible(false);
    } else {
      this.pinchDist = 0;
    }

    if (this.press && (this.scene.get("ui") as UIScene | undefined)?.isModalOpen?.() && this.press.mode !== "ghost") this.press = null; // une fenêtre s'est ouverte
    const press = this.press;
    if (press) {
      const p = this.input.activePointer;
      const moved = Math.hypot(p.x - press.x, p.y - press.y);
      if (press.mode === "tap" && moved > TAP_MAX_MOVE) {
        press.mode = "pan";
        this.cameras.main.stopFollow();
      } else if (press.mode === "tap" && !this.placing && this.time.now - press.since > LONG_PRESS_MS) {
        const who = this.colony.villagerAt(press.start, this.viewZ);
        if (who?.recruited) {
          this.toggleGroup(who);
          press.mode = "done";
        } else {
          // Appui long sur une ressource : sa fiche (glisser ensuite trace quand même une zone)
          const obj = this.colony.layer(this.viewZ).objectAt(press.start);
          const beast = this.colony.wolves.find((w) => !w.dead && w.z === this.viewZ && Math.abs(w.tile.x - press.start.x) + Math.abs(w.tile.y - press.start.y) <= 1 && w.sprite?.visible);
          if (beast) {
            this.game.events.emit("toast", this.beastInfo(beast));
            press.info = true;
          } else if (obj && (this.viewZ === 1 || this.colony.fog.isExplored(press.start))) {
            this.game.events.emit("toast", this.resourceInfo(obj));
            press.info = true;
          }
          press.mode = "zone";
        }
      }
      if (press.mode === "ghost" && this.placing) {
        const cur = this.worldTile(p);
        const g = press.grab ?? { x: 0, y: 0 };
        const nx = cur.x - g.x;
        const ny = cur.y - g.y;
        if (nx !== this.placing.x || ny !== this.placing.y) {
          Object.assign(this.placing, { x: nx, y: ny, set: true });
          this.updateGhost();
        }
      } else if (press.mode === "pan") {
        const cam = this.cameras.main;
        cam.scrollX -= (p.x - press.lastX) / cam.zoom;
        cam.scrollY -= (p.y - press.lastY) / cam.zoom;
      } else if (press.mode === "zone") {
        const cur = this.worldTile(p);
        this.zoneBox
          .setPosition(Math.min(press.start.x, cur.x) * TILE, Math.min(press.start.y, cur.y) * TILE)
          .setSize((Math.abs(cur.x - press.start.x) + 1) * TILE, (Math.abs(cur.y - press.start.y) + 1) * TILE)
          .setVisible(true);
      }
      press.lastX = p.x;
      press.lastY = p.y;
    }

    this.colony.update(dt);

    // Le personnage sélectionné change de couche : la vue le suit
    if (this.sel.z !== this.lastSelZ) {
      this.lastSelZ = this.sel.z;
      this.setView(this.sel.z);
      if (this.sel.sprite) this.cameras.main.startFollow(this.sel.sprite, true, 0.1, 0.1);
    }
    const fog = this.colony.fog;
    for (const v of this.colony.villagers) {
      const show = this.viewZ === 0 && !v.recruited && !v.raider && v.met && !!v.lastSeen && !fog.isVisible(v.tile);
      let m = this.ghostMarks.get(v.id);
      if (!show) {
        m?.setVisible(false);
        continue;
      }
      if (!m) {
        m = this.add.text(0, 0, "", { fontFamily: "system-ui, sans-serif", fontSize: "11px", color: "#ffe08a", stroke: "#000", strokeThickness: 3, resolution: DPR }).setOrigin(0.5, 1).setDepth(120).setAlpha(0.85);
        this.ghostMarks.set(v.id, m);
      }
      const z = this.cameras.main.zoom / DPR;
      m.setText(`❔ ${v.name}`).setScale(1 / z).setPosition(v.lastSeen!.x * TILE + TILE / 2, v.lastSeen!.y * TILE + 4).setVisible(true);
    }
    for (const [id, m] of this.ghostMarks) if (!this.colony.villagers.some((v) => v.id === id && !v.recruited)) m.setVisible(false);
    for (const st of this.colony.sites) if (st.kind === "ruin" && st.looted) this.siteSprites.get(st.id)?.setAlpha(0.6);
    // Dernière version connue : un hameau qui grandit hors de vue n'apparaît qu'une fois revu
    if (this.viewZ === 0) {
      for (const [id, s] of this.bSprites) {
        const b = this.colony.building(id);
        if (b && b.owner !== undefined) {
          if (!b.seen) {
            s.img.setVisible(false);
            s.glow?.setVisible(false);
          } else if (!s.img.visible) {
            s.img.setVisible(true);
            s.glow?.setVisible(true);
          }
        }
      }
      for (const d of this.colony.dens) this.denSprites.get(d.id)?.setVisible(!!d.seen);
    }
    // Dans le brouillard, on ne voit ni bêtes ni étrangers (seulement ce que nos villageois voient)
    for (const w of this.colony.wolves) w.sprite?.setVisible(w.z === this.viewZ && (w.z !== 0 || fog.isVisible(w.tile)));
    for (const v of this.colony.villagers) {
      const sp = v.sprite;
      if (!sp) continue;
      sp.setVisible(v.z === this.viewZ && !v.sheltered && (v.recruited || v.z !== 0 || fog.isVisible(v.tile)));
      sp.setDepth(sp.y / TILE + 0.5);
      const label = this.labels.get(v.id);
      const zoom = this.cameras.main.zoom / DPR; // en pixels CSS : les noms gardent leur taille à l'écran
      label?.setPosition(sp.x, sp.y - 15).setVisible(sp.visible).setText(`${v.mainSymbol} ${v.name}`);
      label?.setColor(v.recruited ? "#ffffff" : this.colony.isHostile(v) ? "#ff6b5a" : "#ffe08a");
      // Les noms gardent la même taille à l'écran, quel que soit le zoom
      label?.setScale(1 / zoom).setY(sp.y - 15 - 2 / zoom);
      // Inconnu : petite jauge de confiance sous le nom (verte quand on peut le recruter)
      const bar = this.trustBars.get(v.id);
      if (bar) {
        bar.clear();
        if (!v.recruited && sp.visible && !this.colony.isHostile(v)) {
          const w = 24 / zoom;
          const h = 3 / zoom;
          const x = sp.x - w / 2;
          const y = sp.y - 15 + 1 / zoom;
          bar.fillStyle(0x000000, 0.7).fillRect(x - 1 / zoom, y - 1 / zoom, w + 2 / zoom, h + 2 / zoom);
          bar.fillStyle(v.canRecruit ? 0x7cc36b : 0xe9c46a, 1).fillRect(x, y, (w * v.trust) / 100, h);
        }
      }
    }
    const selSprite = this.sel.sprite;
    this.ring.setVisible(!!selSprite?.visible && this.colony.villagers.filter((v) => v.recruited).length > 1);
    if (selSprite) this.ring.setPosition(selSprite.x, selSprite.y + 12).setDepth(selSprite.depth - 0.01);
    // Autres membres du groupe : anneau plus discret
    const others = this.selection.filter((v) => v.id !== this.sel.id && v.sprite?.visible);
    while (this.rings.length < others.length) this.rings.push(this.add.ellipse(0, 0, 22, 8, 0xffe066, 0.3).setStrokeStyle(1, 0xffe066, 0.9));
    this.rings.forEach((r, i) => {
      const v = others[i];
      r.setVisible(!!v);
      if (v?.sprite) r.setPosition(v.sprite.x, v.sprite.y + 12).setDepth(v.sprite.depth - 0.01);
    });
    const cur = this.sel.current;
    this.moveMarker.setVisible(cur?.kind === "move");

    const season = this.colony.clock.season;
    if (season !== this.season) {
      this.season = season;
      this.layer.setTint(SEASON_TINT[season]);
      for (const [k, img] of this.objSprites) {
        const o = this.colony.world.objects.get(k);
        if (o?.type !== "tree") continue;
        img.setTexture(this.objTexture(o)).setTint(season === 3 ? 0xe4eefa : 0xffffff);
      }
    }

    this.saveTimer += delta;
    if (this.saveTimer > SAVE_EVERY_MS) {
      this.saveTimer = 0;
      this.save();
    }
  }
}
