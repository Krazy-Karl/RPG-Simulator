
import type { Colony } from "./colony";
import type { Point } from "./pathfinding";
import type { PeopleId } from "./peoples";
import type { Market } from "./economy";
import { MS_PER_GAME_HOUR } from "./Villager";

/** Hameau indépendant : il se fonde, coupe du bois, construit et grandit sans le joueur. */
export interface Hamlet {
  id: number;
  name: string;
  x: number;
  y: number;
  pop: number;
  wealth: number;
  built: number;
  /** 0 hameau, 1 village, 2 bourg. */
  tier?: number;
  /** Relation avec le joueur (-100 à 100) et souvenirs de ses actes. */
  rel?: number;
  memory?: { day: number; text: string; delta: number }[];
  /** Peuple majoritaire des habitants. */
  people?: PeopleId;
  /** Ville : plus grande dès le départ, marché mieux fourni. */
  city?: boolean;
  /** Marché (renouvelé chaque jour). */
  market?: Market;
  tradeVolume?: number;
}

export const HAMLET_TIERS = ["Hameau", "Village", "Bourg"];

/** Tanière de loups : plus elle est grosse, plus il y a de loups la nuit. Seul le joueur peut la détruire. */
export interface Den {
  defended?: boolean;
  seen?: boolean;
  id: number;
  x: number;
  y: number;
  level: number;
}

const CITY_NAMES = ["Hautemarche", "Port-Brume", "Lunevault", "Pierreclaire"];
const HAMLET_NAMES = ["Bellerive", "Hautval", "Mirefeuille", "Pierrebrune", "Valombre", "Combe-Grise", "Fondrille", "Ormeval"];
const HAMLET_PLAN = ["hut", "stock", "field", "hut", "campfire", "hut", "palisade", "hut", "tower", "hut"] as const;
/** Une « étape » d'évolution par heure de jeu (×vitesse choisie). */
const TICK = MS_PER_GAME_HOUR;

const dist = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export class Evolution {
  timer = 0;

  constructor(private c: Colony) {}

  update(dt: number) {
    if (this.c.evolution <= 0) return;
    this.timer += dt * this.c.evolution;
    while (this.timer >= TICK) {
      this.timer -= TICK;
      this.tick();
    }
  }

  tick() {
    this.regrow();
    this.hamlets();
    this.dens();
  }

  /** Direction depuis le camp du joueur, en toutes lettres. */
  direction(p: Point) {
    const s = this.c.world.spawn;
    const names = ["à l'est", "au sud-est", "au sud", "au sud-ouest", "à l'ouest", "au nord-ouest", "au nord", "au nord-est"];
    const i = Math.round(Math.atan2(p.y - s.y, p.x - s.x) / (Math.PI / 4));
    return names[(i + 8) % 8];
  }

  /** Une case libre (herbe) pour planter ou bâtir. */
  private freeGrass(p: Point) {
    const w = this.c.world;
    return w.inBounds(p) && w.terrain[p.y][p.x] === "grass" && w.isWalkable(p) && !this.c.occupied(p);
  }

  /** La forêt repousse : de jeunes arbres près des arbres existants (pas en hiver, pas collés aux bâtiments). */
  private regrow() {
    const c = this.c;
    if (c.clock.season === 3) return;
    const trees = [...c.world.objects.values()].filter((o) => o.type === "tree");
    if (trees.length >= c.treeCap) return;
    for (let i = 0; i < 2 && trees.length; i++) {
      const t = trees[Math.floor(Math.random() * trees.length)];
      const p = { x: t.x + Math.round((Math.random() - 0.5) * 4), y: t.y + Math.round((Math.random() - 0.5) * 4) };
      if (!this.freeGrass(p)) continue;
      if (c.buildings.some((b) => dist(b, p) < 5)) continue;
      c.plantTree(p);
    }
  }

  private hamlets() {
    const c = this.c;
    const big = c.world.terrain.length * c.world.terrain[0].length > 6000;
    const max = Math.min(big ? 7 : 4, 1 + Math.floor(c.clock.day / (big ? 3 : 5)));
    if (c.hamlets.filter((h) => !h.city).length < max && Math.random() < 0.12) this.foundHamlet();
    for (const h of c.hamlets) this.growHamlet(h);
    // Les habitants des hameaux progressent aussi sans toi
    for (const v of c.villagers) {
      if (v.hamletId === null || v.recruited) continue;
      const skills = ["wood", "stone", "food", "build", "combat"] as const;
      if (Math.random() < 0.25) v.xp[skills[Math.floor(Math.random() * skills.length)]] += 4 + Math.floor(Math.random() * 7);
      if (v.job && Math.random() < 0.2) v.jobXp += 6; // ils pratiquent aussi leur métier
    }
  }

  /** Les villes existent dès le début : plus loin, plus grandes, d'un peuple donné. */
  foundCity() {
    const h = this.foundHamlet(true);
    if (!h) return;
    h.city = true;
    h.tier = 2;
    // Elle s'est construite bien avant ton arrivée
    for (let i = 0; i < 9; i++) {
      h.wealth = 999;
      this.growHamlet(h, true);
    }
    h.pop = Math.max(h.pop, 8);
    for (let i = 0; i < 3; i++) this.c.spawnResident(h);
  }

  foundHamlet(city = false): Hamlet | null {
    const c = this.c;
    const w = c.world;
    const used = new Set(c.hamlets.map((h) => h.name));
    const name = (city ? CITY_NAMES : HAMLET_NAMES).find((n) => !used.has(n));
    if (!name) return null;
    const minDist = city ? Math.max(28, Math.round(w.terrain[0].length / 3)) : 22;
    for (let tries = 0; tries < (city ? 400 : 150); tries++) {
      const p = { x: 3 + Math.floor(Math.random() * (w.terrain[0].length - 6)), y: 3 + Math.floor(Math.random() * (w.terrain.length - 6)) };
      if (!this.freeGrass(p) || dist(p, w.spawn) < minDist) continue;
      if (c.hamlets.some((h) => dist(h, p) < 18) || c.dens.some((d) => dist(d, p) < 8)) continue;
      let water = 0;
      for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (w.terrain[p.y + j]?.[p.x + i] === "water") water++;
      if (water > 6 || !c.reachableFromCamp(p)) continue; // pas de hameau dans une poche inaccessible
      const peoples: PeopleId[] = ["human", "human", "dwarf", "elf", "beastkin"];
      const h: Hamlet = { id: c.newId(), name, x: p.x, y: p.y, pop: 1, wealth: 0, built: 0, rel: Math.round((Math.random() - 0.5) * 20), memory: [], people: peoples[Math.floor(Math.random() * peoples.length)] };
      c.hamlets.push(h);
      const fire = c.addBuilding("campfire", p.x, p.y, true);
      fire.owner = h.id;
      c.emit("building:changed", fire);
      c.spawnResident(h);
      // Dans le brouillard, on ne le saura qu'en le découvrant
      if (!city && c.fog.isExplored(p)) c.toast(`Un hameau, ${name}, s'est installé ${this.direction(p)}`);
      return h;
    }
    return null;
  }

  private growHamlet(h: Hamlet, quiet = false) {
    const c = this.c;
    // Hameau vidé de ses habitants : abandonné, il ne grandit plus
    if (h.pop <= 0 && !c.villagers.some((v) => v.hamletId === h.id)) return;
    const w = c.world;
    // Les habitants coupent un arbre ou cassent un rocher près du hameau (jamais près de ton camp)
    const claimed = c.claimedTargets();
    let target: Point | null = null;
    let bd = Infinity;
    for (const o of w.objects.values()) {
      if (o.type === "bush") continue;
      const d = dist(o, h);
      if (d > 10 || d >= bd || dist(o, w.spawn) < 14 || claimed.has(`0:${o.x},${o.y}`)) continue;
      bd = d;
      target = { x: o.x, y: o.y };
    }
    if (target) {
      c.harvest(target);
      h.wealth++;
    } else {
      h.wealth += 0.5; // plus rien autour : chasse, cueillette, commerce
    }
    if (h.wealth < 3 + h.built * 2) return;
    // Assez de ressources : une nouvelle construction
    const type = HAMLET_PLAN[h.built % HAMLET_PLAN.length];
    for (let tries = 0; tries < 60; tries++) {
      const x = h.x + Math.round((Math.random() - 0.5) * 10);
      const y = h.y + Math.round((Math.random() - 0.5) * 10);
      if (dist({ x, y }, h) < 2 || !c.canPlace(type, x, y)) continue;
      const b = c.addBuilding(type, x, y, true);
      b.owner = h.id;
      b.storage = 0;
      c.emit("building:changed", b);
      h.wealth = 0;
      h.built++;
      if (type === "hut") {
        h.pop++;
        if (c.villagers.filter((v) => v.hamletId === h.id).length < 4) c.spawnResident(h);
        const tier = h.pop >= 9 ? 2 : h.pop >= 5 ? 1 : 0;
        if (tier > (h.tier ?? 0)) {
          h.tier = tier;
          if (!quiet && c.fog.isExplored(h)) c.toast(`${h.name} devient un ${HAMLET_TIERS[tier].toLowerCase()} (${h.pop} habitants)`);
        } else if (!quiet && c.fog.isVisible(h)) c.toast(`${h.name} grandit : ${h.pop} habitants`);
      }
      return;
    }
  }

  private dens() {
    const c = this.c;
    const w = c.world;
    const max = Math.min(5, 1 + Math.floor(c.clock.day / 4));
    if (c.dens.length < max && c.clock.day >= c.denCooldownDay && Math.random() < 0.1) {
      for (let tries = 0; tries < 120; tries++) {
        const p = { x: Math.floor(Math.random() * w.terrain[0].length), y: Math.floor(Math.random() * w.terrain.length) };
        if (!w.isWalkable(p) || w.terrain[p.y][p.x] === "sand" || c.inLight(p) || c.occupied(p)) continue;
        if (dist(p, w.spawn) < 20 || c.hamlets.some((h) => dist(h, p) < 10) || c.dens.some((d) => dist(d, p) < 8)) continue;
        if (!c.reachableFromCamp(p)) continue; // une tanière doit pouvoir être attaquée
        c.addDen(p);
        c.toast(`Une tanière de loups est apparue ${this.direction(p)}`);
        break;
      }
    }
    for (const d of c.dens) {
      if (d.level < 3 && Math.random() < 0.012) {
        d.level++;
        c.emit("den:changed", d);
      }
    }
  }
}

