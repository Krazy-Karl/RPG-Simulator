import Phaser from "phaser";
import { BLUEPRINTS, type Building, type BuildingType } from "./buildings";
import { GameClock } from "./clock";
import { type Bag, Stock } from "./items";
import type { Point } from "./pathfinding";
import { Villager, type VillagerSave } from "./Villager";
import { Wolf } from "./Wolf";
import { SKINS } from "./appearance";
import { NAMES, rollTraits, TRAITS, TRUST_TO_RECRUIT } from "./traits";
import { key, World, type WorldObject } from "./world";

const BUSH_REGROW_DAYS = 2;

export interface ColonySave {
  v: 1;
  seed: number;
  minutes: number;
  objects: WorldObject[];
  buildings: Building[];
  stock: Bag;
  villagers: VillagerSave[];
  nextStrangerDay?: number;
}

/**
 * L'état complet d'une partie : monde, horloge, stock, bâtiments, personnages.
 * Émet des événements pour que l'affichage suive :
 * object:removed, object:changed, building:added, building:changed, order:end, toast.
 */
export class Colony extends Phaser.Events.EventEmitter {
  world: World;
  clock = new GameClock();
  stock: Stock;
  buildings: Building[] = [];
  villagers: Villager[] = [];
  wolves: Wolf[] = [];
  private nextId = 1;
  private wolfTimer = 0;
  /** Jour auquel le prochain inconnu apparaîtra. */
  nextStrangerDay = 0;
  private emptyBushes = new Set<string>();

  constructor(readonly seed: number, save?: ColonySave) {
    super();
    this.world = new World(seed);
    this.stock = new Stock(() => this.buildings.reduce((s, b) => s + (b.built ? b.storage : 0), 0));

    if (save) {
      this.clock.minutes = save.minutes;
      this.world.objects = new Map(save.objects.map((o) => [key(o), o]));
      for (const o of save.objects) if (o.type === "bush" && !o.berries) this.emptyBushes.add(key(o));
      for (const b of save.buildings) {
        this.buildings.push(b);
        this.world.setBlocked(b.x, b.y, b.w, b.h, true);
        b.occupant = null;
        this.nextId = Math.max(this.nextId, b.id + 1);
      }
      Object.assign(this.stock.items, save.stock);
      for (const vs of save.villagers) this.villagers.push(Villager.load(this, this.nextId++, vs));
      if (!save.villagers[0]?.occupation) this.villagers[0].occupation = "wait";
      this.nextStrangerDay = save.nextStrangerDay ?? this.clock.day + 1;
      return;
    }

    const s = this.world.spawn;
    const starter = this.addBuilding("stock", s.x + 2, s.y - 1, true);
    starter.storage = 100;
    starter.starter = true;
    this.stock.items.food = 6;
    const hero = new Villager(this, this.nextId++, s, "Kael");
    hero.occupation = "wait"; // le héros attend tes ordres ; les recrues travaillent seules
    this.villagers.push(hero);
    this.spawnStranger(); // un premier inconnu dès le début, pas trop loin
    this.nextStrangerDay = 3;
  }

  toast(msg: string) {
    this.emit("toast", msg);
  }

  update(dt: number) {
    if (dt <= 0) return;
    this.clock.advance(dt);
    this.regrow();
    for (const v of this.villagers) v.update(dt);
    this.updateWolves(dt);
    // Un inconnu ignoré trop longtemps finit par repartir
    for (const v of [...this.villagers]) {
      if (!v.recruited && this.clock.day - v.arrivedDay >= 7) {
        this.villagers = this.villagers.filter((x) => x !== v);
        this.emit("villager:left", v);
        this.toast(`${v.name} est reparti, faute d'avoir trouvé sa place ici`);
      }
    }
    if (this.clock.day >= this.nextStrangerDay && this.clock.hour >= 7 && this.clock.hour < 17) {
      this.nextStrangerDay = this.clock.day + 3;
      if (this.villagers.filter((v) => !v.recruited).length < 3 && this.spawnStranger()) {
        this.toast("Quelqu'un a été aperçu près du camp…");
      }
    }
  }

  // ---------- Inconnus, confiance, recrutement ----------

  villagerById(id: number) {
    return this.villagers.find((v) => v.id === id);
  }

  villagerAt(p: Point) {
    return this.villagers.find((v) => !v.dead && v.tile.x === p.x && v.tile.y === p.y && v.sprite?.visible !== false);
  }

  /** Fait apparaître un inconnu à 10-20 cases du camp. */
  spawnStranger(): Villager | null {
    const used = new Set(this.villagers.map((v) => v.name));
    const free = NAMES.filter((n) => !used.has(n));
    if (!free.length) return null;
    const s = this.world.spawn;
    for (let tries = 0; tries < 200; tries++) {
      const a = Math.random() * Math.PI * 2;
      const r = 10 + Math.random() * 10;
      const p = { x: Math.round(s.x + Math.cos(a) * r), y: Math.round(s.y + Math.sin(a) * r) };
      if (!this.world.isWalkable(p)) continue;
      const v = new Villager(this, this.nextId++, p, free[Math.floor(Math.random() * free.length)]);
      v.recruited = false;
      v.arrivedDay = this.clock.day;
      v.traits = rollTraits();
      v.trust = 10 + Math.floor(Math.random() * 15);
      const usedSkins = new Set(this.villagers.map((x) => x.skin));
      const skins = SKINS.slice(1).filter((k) => !usedSkins.has(k));
      v.skin = skins.length ? skins[Math.floor(Math.random() * skins.length)] : SKINS[1];
      this.villagers.push(v);
      this.emit("villager:added", v);
      return v;
    }
    return null;
  }

  /** Discuter, offrir un cadeau ou proposer de rejoindre le village. */
  interact(by: Villager, npc: Villager, what: "chat" | "gift" | "recruit") {
    const day = this.clock.day;
    if (what === "chat") {
      if (npc.lastChatDay === day) return this.toast(`${npc.name} a déjà discuté avec toi aujourd'hui`);
      npc.lastChatDay = day;
      npc.trust = Math.min(100, npc.trust + 8);
      const t = npc.traits[Math.floor(Math.random() * npc.traits.length)];
      return this.toast(`${npc.name} : « ${TRAITS[t].line} » (+8 confiance)`);
    }
    if (what === "gift") {
      const fromInv = by.inv.remove("food", 3);
      const fromStock = this.stock.take({ food: 3 - fromInv }).food ?? 0;
      if (fromInv + fromStock < 3) {
        by.inv.add("food", fromInv);
        this.stock.add({ food: fromStock });
        return this.toast("Il faut 3 nourriture pour faire un cadeau");
      }
      const gain = Math.round(15 * npc.mul("gift"));
      npc.trust = Math.min(100, npc.trust + gain);
      return this.toast(`${npc.name} accepte ton cadeau (+${gain} confiance)`);
    }
    if (npc.trust < TRUST_TO_RECRUIT) return this.toast(`${npc.name} ne te fait pas encore assez confiance (${TRUST_TO_RECRUIT} % requis)`);
    npc.recruited = true;
    npc.occupation = "free";
    if (npc.sprite) npc.sprite.angle = 0;
    npc.hunger = 70;
    npc.energy = 80;
    npc.health = 100;
    this.emit("villager:recruited", npc);
    this.toast(`${npc.name} rejoint le village !`);
  }

  // ---------- Dangers de la nuit ----------

  /** Nombre maximal de loups : augmente avec les jours, plafonné. */
  private maxWolves() {
    return Math.min(5, 1 + Math.floor(this.clock.day / 2));
  }

  private updateWolves(dt: number) {
    const night = this.clock.isNight();
    if (!night) {
      // Au lever du jour, les loups repartent
      for (const w of [...this.wolves]) this.removeWolf(w);
      this.wolfTimer = 0;
      return;
    }
    for (const w of this.wolves) w.update(dt);
    this.wolfTimer -= dt;
    if (this.wolfTimer <= 0 && this.wolves.length < this.maxWolves()) {
      this.wolfTimer = 25000 + Math.random() * 20000;
      this.spawnWolf();
    }
  }

  private spawnWolf() {
    const w = this.world;
    for (let tries = 0; tries < 80; tries++) {
      const p = { x: Math.floor(Math.random() * w.terrain[0].length), y: Math.floor(Math.random() * w.terrain.length) };
      if (!w.isWalkable(p) || this.inLight(p)) continue;
      if (this.villagers.some((v) => Math.abs(v.tile.x - p.x) + Math.abs(v.tile.y - p.y) < 14)) continue;
      if (this.villagers.every((v) => Math.abs(v.tile.x - p.x) + Math.abs(v.tile.y - p.y) > 30)) continue;
      const wolf = new Wolf(this, this.nextId++, p);
      this.wolves.push(wolf);
      this.emit("wolf:added", wolf);
      return;
    }
  }

  removeWolf(w: Wolf) {
    w.dead = true;
    this.wolves = this.wolves.filter((x) => x !== w);
    this.emit("wolf:removed", w);
  }

  wolf(id: number) {
    return this.wolves.find((w) => w.id === id && !w.dead);
  }

  wolfNear(p: Point, r = 1) {
    return this.wolves.find((w) => !w.dead && Math.abs(w.tile.x - p.x) + Math.abs(w.tile.y - p.y) <= r);
  }

  /** La case est-elle éclairée par un feu de camp ? Les loups n'y entrent pas. */
  inLight(p: Point) {
    return this.lights().some((b) => {
      const r = (BLUEPRINTS[b.type].light ?? 0) * 0.8;
      return Math.hypot(b.x - p.x, b.y - p.y) <= r;
    });
  }

  /** Les baies repoussent (sauf en hiver). */
  private regrow() {
    if (this.clock.season === 3) return;
    for (const k of this.emptyBushes) {
      const o = this.world.objects.get(k);
      if (!o) {
        this.emptyBushes.delete(k);
      } else if (this.clock.minutes >= (o.regrowAt ?? 0)) {
        o.berries = true;
        this.emptyBushes.delete(k);
        this.emit("object:changed", o);
      }
    }
  }

  /** Récolte : un arbre ou un rocher disparaît, un buisson perd ses baies. */
  harvest(p: Point) {
    const o = this.world.objectAt(p);
    if (!o) return;
    if (o.type === "bush") {
      o.berries = false;
      o.regrowAt = this.clock.minutes + BUSH_REGROW_DAYS * 1440;
      this.emptyBushes.add(key(o));
      this.emit("object:changed", o);
    } else {
      this.world.objects.delete(key(o));
      this.emit("object:removed", key(o));
    }
  }

  // ---------- Bâtiments ----------

  addBuilding(type: BuildingType, x: number, y: number, built = false): Building {
    const bp = BLUEPRINTS[type];
    const b: Building = { id: this.nextId++, type, x, y, w: bp.w, h: bp.h, built, delivered: {}, storage: bp.storage ?? 0, occupant: null };
    this.buildings.push(b);
    this.world.setBlocked(x, y, b.w, b.h, true);
    this.emit("building:added", b);
    return b;
  }

  canPlace(type: BuildingType, x: number, y: number) {
    const { w, h } = BLUEPRINTS[type];
    for (let j = y; j < y + h; j++) {
      for (let i = x; i < x + w; i++) {
        const p = { x: i, y: j };
        if (!this.world.inBounds(p) || this.world.terrain[j][i] === "water") return false;
        if (this.world.objects.has(key(p)) || this.world.isBlocked(p)) return false;
        if (this.villagers.some((v) => !v.dead && v.tile.x === i && v.tile.y === j)) return false;
      }
    }
    return true;
  }

  completeBuilding(b: Building, thrifty = false) {
    b.built = true;
    b.delivered = {};
    this.emit("building:changed", b);
    let refund = "";
    if (thrifty) {
      const back: Bag = {};
      for (const [i, n] of Object.entries(BLUEPRINTS[b.type].cost)) back[i as keyof Bag] = Math.floor((n ?? 0) * 0.2);
      this.stock.add(back);
      refund = " (matériaux en partie récupérés)";
    }
    this.toast(`${BLUEPRINTS[b.type].name} terminé !${refund}`);
  }

  /** Éléments déjà visés par un ordre de récolte (pour que deux personnages ne se disputent pas le même arbre). */
  claimedTargets() {
    const out = new Set<string>();
    for (const v of this.villagers) {
      for (const o of [v.current, ...v.queue]) if (o?.kind === "harvest") out.add(key(o.at));
    }
    return out;
  }

  building(id: number) {
    return this.buildings.find((b) => b.id === id);
  }

  buildingAt(p: Point) {
    return this.buildings.find((b) => p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h);
  }

  private nearest(list: Building[], from: Point) {
    let best: Building | null = null;
    let bd = Infinity;
    for (const b of list) {
      const d = Math.abs(b.x - from.x) + Math.abs(b.y - from.y);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    return best;
  }

  nearestStorage(from: Point) {
    return this.nearest(this.buildings.filter((b) => b.built && b.storage > 0), from);
  }

  freeBed(from: Point) {
    return this.nearest(this.buildings.filter((b) => b.built && b.type === "hut" && b.occupant === null), from);
  }

  lights() {
    return this.buildings.filter((b) => b.built && BLUEPRINTS[b.type].light);
  }

  foodAvailable(v: Villager) {
    return v.inv.count("food") > 0 || (this.stock.items.food > 0 && !!this.nearestStorage(v.tile));
  }

  // ---------- Sauvegarde ----------

  toSave(): ColonySave {
    return {
      v: 1,
      seed: this.seed,
      minutes: this.clock.minutes,
      objects: [...this.world.objects.values()],
      buildings: this.buildings.map((b) => ({ ...b, delivered: { ...b.delivered } })),
      stock: { ...this.stock.items },
      villagers: this.villagers.map((v) => v.toSave()),
      nextStrangerDay: this.nextStrangerDay,
    };
  }
}
