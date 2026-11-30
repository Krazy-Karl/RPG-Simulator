import Phaser from "phaser";
import { TILE } from "../config";
import { BLUEPRINTS, buildingName, remaining } from "./buildings";
import { GAME_MIN_PER_REAL_SEC } from "./clock";
import type { Colony } from "./colony";
import { bagIsEmpty, bagToString, Inventory, ITEM_LIST, type Slot } from "./items";
import { adjacentTo, findPath, type Point } from "./pathfinding";
import { TRAITS, type TraitId, TRUST_TO_RECRUIT } from "./traits";
import { HARVEST, isHarvestable } from "./world";

/** Ordres possibles. Le joueur en donne certains ; le personnage s'en donne d'autres (manger, dormir, déposer). */
export type Order =
  | { kind: "move"; to: Point }
  | { kind: "harvest"; at: Point }
  | { kind: "deposit" }
  | { kind: "build"; site: number }
  | { kind: "eat"; auto?: boolean }
  | { kind: "sleep"; auto?: boolean }
  | { kind: "attack"; wolf: number }
  | { kind: "talk"; npc: number; what: "chat" | "gift" | "recruit" };

export interface VillagerSave {
  name: string;
  x: number;
  y: number;
  hunger: number;
  energy: number;
  health: number;
  slots: (Slot | null)[];
  dead: boolean;
  respawnLeft: number;
  recruited?: boolean;
  traits?: TraitId[];
  trust?: number;
  home?: Point;
  lastChatDay?: number;
  tint?: number;
}

interface Action {
  ms: number;
  left: number;
  wobble?: boolean;
  /** Renvoie true pour garder l'ordre en cours (ex. s'endormir). */
  run: () => boolean | void;
}

const SPEED = 90; // pixels par seconde (x1)
/** Une heure de jeu en millisecondes réelles (à x1) : 50 s. */
export const MS_PER_GAME_HOUR = (60 / GAME_MIN_PER_REAL_SEC) * 1000;
const H = MS_PER_GAME_HOUR;
const HUNGER_PER_MS = 100 / (36 * H); // rassasié → affamé en 36 h de jeu
const ENERGY_PER_MS = 100 / (18 * H); // reposé → épuisé en 18 h d'éveil
const SLEEP_BED_PER_MS = 100 / (8 * H);
const SLEEP_GROUND_PER_MS = 100 / (12 * H);
const HEALTH_DRAIN_PER_MS = 100 / (12 * H); // affamé : mort en 12 h
const HEALTH_REGEN_PER_MS = 100 / (24 * H);
const FOOD_VALUE = 20; // une baie = +20 de satiété
const RESPAWN_MS = 2 * H;

const PUNCH = 10;
const PUNCH_MS = 900;

export const HUNGRY = 35;
export const TIRED = 25;

const px = (t: number) => t * TILE + TILE / 2;
const clamp = (v: number) => Math.max(0, Math.min(100, v));

/**
 * Un personnage contrôlé indirectement : il exécute sa file d'ordres,
 * mais s'occupe seul de ses besoins (manger, dormir) et de déposer ce qu'il porte.
 */
export class Villager {
  sprite?: Phaser.GameObjects.Sprite;
  tile: Point;
  queue: Order[] = [];
  current: Order | null = null;
  phase = "";
  inv = new Inventory(8);
  hunger = 80;
  energy = 90;
  health = 100;
  sleeping = false;
  dead = false;
  respawnLeft = 0;
  private path: Point[] = [];
  private action: Action | null = null;
  private bed: number | null = null;
  private warnedNoFood = false;
  private fightCd = 0;
  fighting = false;
  /** false = inconnu rencontré dans le monde (pas encore contrôlable). */
  recruited = true;
  traits: TraitId[] = [];
  /** Confiance envers le joueur (0-100), pour les inconnus. */
  trust = 0;
  home: Point;
  lastChatDay = -1;
  tint = 0xffffff;
  private wanderCd = 0;

  constructor(
    readonly colony: Colony,
    readonly id: number,
    start: Point,
    readonly name: string,
  ) {
    this.tile = { ...start };
    this.home = { ...start };
  }

  /** Multiplicateur combiné des traits pour une caractéristique. */
  mul(k: "work" | "move" | "hunger" | "energy" | "damage" | "gift") {
    return this.traits.reduce((m, t) => m * (TRAITS[t][k] ?? 1), 1);
  }

  get canRecruit() {
    return !this.recruited && this.trust >= TRUST_TO_RECRUIT;
  }

  static load(colony: Colony, id: number, s: VillagerSave) {
    const v = new Villager(colony, id, { x: s.x, y: s.y }, s.name);
    Object.assign(v, { hunger: s.hunger, energy: s.energy, health: s.health, dead: s.dead, respawnLeft: s.respawnLeft });
    v.inv.slots = s.slots.map((sl) => (sl ? { ...sl } : null));
    v.recruited = s.recruited ?? true;
    v.traits = s.traits ?? [];
    v.trust = s.trust ?? 0;
    v.home = s.home ?? { x: s.x, y: s.y };
    v.lastChatDay = s.lastChatDay ?? -1;
    v.tint = s.tint ?? 0xffffff;
    return v;
  }

  toSave(): VillagerSave {
    return {
      name: this.name,
      x: this.tile.x,
      y: this.tile.y,
      hunger: this.hunger,
      energy: this.energy,
      health: this.health,
      slots: this.inv.slots.map((s) => (s ? { ...s } : null)),
      dead: this.dead,
      respawnLeft: this.respawnLeft,
      recruited: this.recruited,
      traits: this.traits,
      trust: this.trust,
      home: this.home,
      lastChatDay: this.lastChatDay,
      tint: this.tint,
    };
  }

  attach(scene: Phaser.Scene) {
    this.sprite = scene.add.sprite(px(this.tile.x), px(this.tile.y), this.dead ? "tomb" : "villager");
    if (this.tint !== 0xffffff) this.sprite.setTint(this.tint);
  }

  /** Malus : faim, fatigue et blessures ralentissent le personnage et son travail. */
  get efficiency() {
    let e = 1;
    if (this.hunger < 25) e -= 0.3;
    if (this.energy < 20) e -= 0.3;
    if (this.health < 30) e -= 0.2;
    return Math.max(0.3, e) * this.mul("work");
  }

  get maluses() {
    const m: string[] = [];
    if (this.hunger < 25) m.push("affamé");
    if (this.energy < 20) m.push("épuisé");
    if (this.health < 30) m.push("blessé");
    return m;
  }

  /** À l'abri dans une cabane (les loups ne l'atteignent pas). */
  get sheltered() {
    return this.sleeping && this.bed !== null;
  }

  get status() {
    if (!this.recruited) return "Inconnu";
    if (this.fighting) return "Se bat contre un loup !";
    if (this.dead) {
      const h = Math.ceil(this.respawnLeft / H);
      return `Mort · revient au camp dans ${h} h`;
    }
    if (this.sleeping) return this.bed !== null ? "Dort dans la cabane" : "Dort à la belle étoile";
    const o = this.current;
    if (!o) return "Attend des ordres";
    switch (o.kind) {
      case "move":
        return "Se déplace";
      case "harvest": {
        const obj = this.colony.world.objectAt(o.at);
        return obj ? HARVEST[obj.type].verb : "Récolte";
      }
      case "deposit":
        return "Dépose au stock";
      case "build":
        return this.phase === "fetch" ? "Va chercher des matériaux" : this.phase === "deliver" ? "Livre les matériaux" : "Construit";
      case "eat":
        return "Va manger";
      case "sleep":
        return "Va dormir";
      case "attack":
        return "Attaque un loup";
      case "talk":
        return o.what === "gift" ? "Va offrir un cadeau" : o.what === "recruit" ? "Va proposer de rejoindre le village" : "Va discuter";
    }
  }

  get orderCount() {
    return this.queue.length + (this.current ? 1 : 0);
  }

  enqueue(order: Order) {
    if (this.dead) return;
    this.queue.push(order);
  }

  /** Interrompt l'ordre en cours (remis en tête de file) pour faire passer `order` avant. */
  interrupt(order: Order) {
    if (this.dead) return;
    if (this.sleeping) this.wake();
    if (this.current) {
      if (this.current.kind !== "eat" && this.current.kind !== "sleep") this.queue.unshift(this.current);
      this.releaseBed();
      this.current = null;
    }
    this.resetMotion();
    this.queue.unshift(order);
  }

  /** Annule tout (ordre en cours et file) et réveille le personnage. */
  clear() {
    const dropped = [...(this.current ? [this.current] : []), ...this.queue];
    this.current = null;
    this.queue = [];
    if (this.sleeping) this.wake();
    this.releaseBed();
    this.resetMotion();
    for (const o of dropped) this.colony.emit("order:end", this, o);
  }

  private resetMotion() {
    this.path = [];
    this.action = null;
    this.phase = "";
    if (this.sprite) this.sprite.angle = 0;
  }

  private releaseBed() {
    if (this.bed !== null && !this.sleeping) {
      const b = this.colony.building(this.bed);
      if (b && b.occupant === this.id) b.occupant = null;
      this.bed = null;
    }
  }

  // ---------- Boucle ----------

  update(dt: number) {
    if (dt <= 0) return;
    if (!this.recruited) return this.wander(dt);
    if (this.dead) {
      this.respawnLeft -= dt;
      if (this.respawnLeft <= 0) this.respawn();
      return;
    }
    this.tickNeeds(dt);
    if (this.dead) return;

    if (this.sleeping) {
      const restored = this.energy >= 100 || (this.energy >= 70 && !this.colony.clock.isNight());
      if (restored || this.hunger < 10) this.wake();
      return;
    }

    // Un loup au contact : il se défend (combat automatique, l'ordre en cours attend)
    const foe = this.colony.wolfNear(this.tile, 1);
    this.fighting = !!foe;
    if (foe) {
      this.fightCd -= dt * this.efficiency;
      if (this.sprite) {
        this.sprite.angle = Math.sin(this.fightCd / 60) * 10;
        this.sprite.setFlipX(foe.tile.x < this.tile.x);
      }
      if (this.fightCd <= 0) {
        this.fightCd = PUNCH_MS;
        foe.hurt(Math.round(PUNCH * this.mul("damage")), this);
      }
      return;
    }

    this.checkNeeds();

    while (!this.current && this.queue.length > 0) {
      const next = this.queue.shift()!;
      if (!this.begin(next)) this.colony.emit("order:end", this, next);
    }
    // Rien à faire mais des affaires sur soi : on va les déposer
    if (!this.current && !this.inv.isEmpty() && this.colony.stock.free() > 0 && this.colony.nearestStorage(this.tile)) {
      this.begin({ kind: "deposit" });
    }
    if (!this.current) return;

    if (this.path.length > 0) return this.walk(dt);

    if (this.action) {
      this.action.left -= dt * this.efficiency;
      if (this.sprite) this.sprite.angle = this.action.wobble ? Math.sin(this.action.left / 70) * 6 : 0;
      if (this.action.left <= 0) {
        const keep = this.action.run();
        this.action = null;
        if (!keep) this.finish();
      }
    } else {
      this.finish();
    }
  }

  /** Un inconnu flâne autour de son campement. */
  private wander(dt: number) {
    if (this.path.length > 0) return this.walk(dt);
    this.wanderCd -= dt;
    if (this.wanderCd > 0) return;
    this.wanderCd = 4000 + Math.random() * 5000;
    const w = this.colony.world;
    const goal = { x: this.home.x + Math.round((Math.random() - 0.5) * 6), y: this.home.y + Math.round((Math.random() - 0.5) * 6) };
    if (w.isWalkable(goal)) this.path = findPath(this.tile, (p) => p.x === goal.x && p.y === goal.y, (q) => w.isWalkable(q))?.slice(0, 6) ?? [];
  }

  private walk(dt: number) {
    const next = this.path[0];
    if (!this.colony.world.isWalkable(next)) {
      // Le chemin est coupé (bâtiment posé…) : on recalcule
      const o = this.current!;
      this.current = null;
      this.resetMotion();
      this.queue.unshift(o);
      return;
    }
    const s = this.sprite;
    const tx = px(next.x);
    const ty = px(next.y);
    const cx = s ? s.x : tx;
    const cy = s ? s.y : ty;
    const dx = tx - cx;
    const dy = ty - cy;
    const dist = Math.hypot(dx, dy);
    const eff = this.recruited ? this.efficiency / this.mul("work") : 0.6;
    const step = (SPEED * eff * this.mul("move") * dt) / 1000;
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

  private tickNeeds(dt: number) {
    const sleepFactor = this.sleeping ? 0.5 : 1;
    this.hunger = clamp(this.hunger - dt * HUNGER_PER_MS * sleepFactor * this.mul("hunger"));
    if (this.sleeping) {
      this.energy = clamp(this.energy + dt * (this.bed !== null ? SLEEP_BED_PER_MS : SLEEP_GROUND_PER_MS));
    } else {
      this.energy = clamp(this.energy - dt * ENERGY_PER_MS * this.mul("energy"));
    }
    if (this.hunger <= 0) this.health = clamp(this.health - dt * HEALTH_DRAIN_PER_MS);
    else if (this.hunger > 50) this.health = clamp(this.health + dt * HEALTH_REGEN_PER_MS);

    if (this.health <= 0) return this.die();
    if (this.energy <= 0 && !this.sleeping) {
      // Effondrement : il s'endort sur place
      if (this.current && this.current.kind !== "eat" && this.current.kind !== "sleep") this.queue.unshift(this.current);
      this.current = { kind: "sleep", auto: true };
      this.releaseBed();
      this.resetMotion();
      this.startSleep();
      this.colony.toast(`${this.name} s'effondre de fatigue`);
    }
  }

  /** Besoins urgents : ils passent avant les ordres du joueur. */
  private checkNeeds() {
    const has = (k: Order["kind"]) => this.current?.kind === k || this.queue[0]?.kind === k;
    if (this.hunger < HUNGRY && !has("eat")) {
      if (this.colony.foodAvailable(this)) {
        this.warnedNoFood = false;
        this.interrupt({ kind: "eat", auto: true });
        return;
      }
      if (!this.warnedNoFood) {
        this.warnedNoFood = true;
        this.colony.toast(`${this.name} a faim et il n'y a plus de nourriture !`);
      }
    }
    const tired = this.energy < 10 || (this.energy < TIRED && this.colony.clock.isNight());
    if (tired && !has("sleep") && !has("eat")) this.interrupt({ kind: "sleep", auto: true });
  }

  /** Prépare un ordre (chemin + action). Renvoie false s'il est impossible. */
  private begin(o: Order): boolean {
    const c = this.colony;
    const w = c.world;
    this.current = o;
    this.resetMotion();
    const fail = () => {
      this.current = null;
      return false;
    };
    const go = (goal: (p: Point) => boolean) => {
      const p = findPath(this.tile, goal, (q) => w.isWalkable(q));
      if (!p) return false;
      this.path = p;
      return true;
    };

    switch (o.kind) {
      case "move":
        return go((p) => p.x === o.to.x && p.y === o.to.y) || fail();

      case "harvest": {
        const obj = w.objectAt(o.at);
        if (!isHarvestable(obj)) return fail();
        const h = HARVEST[obj!.type];
        if (!this.inv.canAdd(h.item, h.n)) {
          // Inventaire plein : d'abord déposer, puis revenir
          if (!c.nearestStorage(this.tile) || c.stock.free() <= 0) {
            c.toast(`${this.name} : inventaire plein et entrepôts pleins`);
            return fail();
          }
          this.queue.unshift(o);
          return this.begin({ kind: "deposit" });
        }
        if (!go(adjacentTo(o.at.x, o.at.y))) return fail();
        this.action = {
          ms: h.ms,
          left: h.ms,
          wobble: true,
          run: () => {
            if (isHarvestable(w.objectAt(o.at)) && this.inv.canAdd(h.item, h.n)) {
              this.inv.add(h.item, h.n);
              c.harvest(o.at);
            }
          },
        };
        return true;
      }

      case "deposit": {
        const s = c.nearestStorage(this.tile);
        if (this.inv.isEmpty() || !s) return fail();
        if (!go(adjacentTo(s.x, s.y, s.w, s.h))) return fail();
        this.action = {
          ms: 500,
          left: 500,
          run: () => {
            const left = this.inv.addBag(c.stock.add(this.inv.takeAll()));
            if (!bagIsEmpty(left)) c.toast("Entrepôts pleins : construis un entrepôt");
          },
        };
        return true;
      }

      case "build": {
        const b = c.building(o.site);
        if (!b || b.built) return fail();
        const need = remaining(b);
        const name = buildingName(b);
        if (bagIsEmpty(need)) {
          this.phase = "work";
          if (!go(adjacentTo(b.x, b.y, b.w, b.h))) return fail();
          const ms = BLUEPRINTS[b.type].workMs;
          this.action = { ms, left: ms, wobble: true, run: () => c.completeBuilding(b) };
          return true;
        }
        const carried = this.inv.subset(need);
        if (!bagIsEmpty(carried)) {
          this.phase = "deliver";
          if (!go(adjacentTo(b.x, b.y, b.w, b.h))) return fail();
          this.action = {
            ms: 400,
            left: 400,
            run: () => {
              for (const i of ITEM_LIST) {
                const n = this.inv.remove(i, Math.min(carried[i] ?? 0, remaining(b)[i] ?? 0));
                if (n > 0) b.delivered[i] = (b.delivered[i] ?? 0) + n;
              }
              c.emit("building:changed", b);
              this.queue.unshift(o); // on continue le chantier
            },
          };
          return true;
        }
        const s = c.nearestStorage(this.tile);
        if (!s || bagIsEmpty(c.stock.subset(need))) {
          c.toast(`Il manque ${bagToString(need)} pour : ${name}`);
          return fail();
        }
        this.phase = "fetch";
        if (!go(adjacentTo(s.x, s.y, s.w, s.h))) return fail();
        this.action = {
          ms: 400,
          left: 400,
          run: () => {
            // On profite d'être au stock pour vider ses poches, puis on prend les matériaux
            this.inv.addBag(c.stock.add(this.inv.takeAll()));
            const taken = c.stock.take(c.stock.subset(remaining(b)));
            c.stock.add(this.inv.addBag(taken));
            this.queue.unshift(o);
          },
        };
        return true;
      }

      case "eat": {
        if (this.inv.count("food") > 0) {
          this.action = { ms: 1200, left: 1200, run: () => this.eat("inv") };
          return true;
        }
        const s = c.nearestStorage(this.tile);
        if (c.stock.items.food > 0 && s) {
          if (!go(adjacentTo(s.x, s.y, s.w, s.h))) return fail();
          this.action = { ms: 1200, left: 1200, run: () => this.eat("stock") };
          return true;
        }
        if (!o.auto) c.toast("Plus de nourriture ! Cueille des baies.");
        return fail();
      }

      case "attack": {
        const wf = c.wolf(o.wolf);
        if (!wf) return fail();
        if (!go(adjacentTo(wf.tile.x, wf.tile.y))) return fail();
        // On recalcule régulièrement le chemin : le loup bouge
        this.path = this.path.slice(0, 3);
        this.action = {
          ms: 100,
          left: 100,
          run: () => {
            if (c.wolf(o.wolf)) this.queue.unshift(o);
          },
        };
        return true;
      }

      case "talk": {
        const npc = c.villagerById(o.npc);
        if (!npc || npc.recruited) return fail();
        if (!go(adjacentTo(npc.tile.x, npc.tile.y))) return fail();
        this.action = {
          ms: 1500,
          left: 1500,
          run: () => {
            // L'inconnu a pu bouger : on se rapproche encore
            if (Math.abs(npc.tile.x - this.tile.x) + Math.abs(npc.tile.y - this.tile.y) > 1) this.queue.unshift(o);
            else c.interact(this, npc, o.what);
          },
        };
        return true;
      }

      case "sleep": {
        const hut = c.freeBed(this.tile);
        if (hut && go(adjacentTo(hut.x, hut.y, hut.w, hut.h))) {
          hut.occupant = this.id;
          this.bed = hut.id;
        }
        this.action = {
          ms: 300,
          left: 300,
          run: () => {
            this.startSleep();
            return true;
          },
        };
        return true;
      }
    }
  }

  private eat(from: "inv" | "stock") {
    const want = Math.max(1, Math.ceil((95 - this.hunger) / FOOD_VALUE));
    const n = from === "inv" ? this.inv.remove("food", want) : this.colony.stock.take({ food: want }).food ?? 0;
    this.hunger = clamp(this.hunger + n * FOOD_VALUE);
  }

  private startSleep() {
    this.sleeping = true;
    if (!this.sprite) return;
    if (this.bed !== null) this.sprite.setVisible(false);
    else this.sprite.angle = 90;
  }

  private wake() {
    this.sleeping = false;
    this.releaseBed();
    if (this.sprite) {
      this.sprite.setVisible(true);
      this.sprite.angle = 0;
    }
    if (this.current?.kind === "sleep") this.finish();
  }

  private finish() {
    const done = this.current;
    this.current = null;
    this.releaseBed();
    this.resetMotion();
    if (done) this.colony.emit("order:end", this, done);
  }

  /** Dégâts (morsure…). Réveille un dormeur à la belle étoile. */
  hurt(n: number, cause: "faim" | "loup") {
    if (this.dead) return;
    this.health = clamp(this.health - n);
    if (this.sleeping && this.bed === null) this.wake();
    if (this.sprite) {
      this.sprite.setTint(0xff7070);
      this.sprite.scene.time.delayedCall(150, () => this.sprite?.clearTint());
    }
    if (this.health <= 0) this.die(cause);
  }

  private die(cause: "faim" | "loup" = "faim") {
    this.fighting = false;
    this.clear();
    this.inv.clear();
    this.dead = true;
    this.respawnLeft = RESPAWN_MS;
    this.sprite?.setTexture("tomb").setVisible(true);
    if (this.sprite) this.sprite.angle = 0;
    const how = cause === "loup" ? "tué par un loup" : "mort de faim";
    this.colony.toast(`${this.name} est ${how}. Il reviendra au camp dans 2 h (inventaire perdu).`);
  }

  private respawn() {
    const c = this.colony;
    const s = c.nearestStorage(this.tile);
    const target = s ? { x: s.x, y: s.y + s.h } : c.world.spawn;
    this.tile = c.world.nearestWalkable(target);
    this.dead = false;
    this.hunger = 50;
    this.energy = 70;
    this.health = 60;
    this.warnedNoFood = false;
    this.sprite?.setTexture("villager").setPosition(px(this.tile.x), px(this.tile.y));
    c.toast(`${this.name} est de retour au camp`);
  }
}

