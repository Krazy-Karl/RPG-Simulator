import Phaser from "phaser";
import { TILE } from "../config";
import { BLUEPRINTS, buildingName, comfortOf, maxHp, remaining, repairCost } from "./buildings";
import { FACTION_EVENTS } from "./factions";
import { GAME_MIN_PER_REAL_SEC } from "./clock";
import type { Colony } from "./colony";
import { type Bag, bagIsEmpty, bagToString, Inventory, type Item, ITEM_LIST, type Slot } from "./items";
import { adjacentTo, findPath, type Point } from "./pathfinding";
import { type ClassId, CLASSES } from "./classes";
import { type Mods, nodeById } from "./classtree";
import { weaponAffinity, ARMORS, type ArmorId, type BagId, BAGS, type Enchant, type TrinketId, TRINKETS, craftCost, craftMs, craftName, isGear, UNARMED, type WeaponId, WEAPONS } from "./gear";
import { CLASS_GEAR, hasAffinity, jobPair, JOB_SKILL, jobNode, type JobId, JOBS, PROGRESSION, SYNERGY, TOOLS as TOOLS_DATA } from "./jobs";
import { BONUS_PER_LEVEL, levelOf, type Occupation, occupationName, type PerkId, PERKS, type SkillId, SKILL_LIST, SKILLS, xpFactor } from "./skills";
import { TRAITS, type TraitId } from "./traits";
import { byproducts } from "./lore";
import { type PeopleId, PEOPLES } from "./peoples";
import { NOCTURNAL } from "./Wolf";
import { HARVEST, isHarvestable, key, type ObjType, skillOfItem } from "./world";

/** Ordres possibles. Le joueur en donne certains ; le personnage s'en donne d'autres (manger, dormir, déposer). */
export type Order =
  | { kind: "move"; to: Point; auto?: boolean; z?: number }
  | { kind: "harvest"; at: Point; auto?: boolean; z?: number; deposited?: boolean }
  | { kind: "deposit" }
  | { kind: "build"; site: number; auto?: boolean; deliverOnly?: boolean }
  | { kind: "eat"; auto?: boolean }
  | { kind: "sleep"; auto?: boolean; emptied?: boolean }
  | { kind: "attack"; wolf: number; auto?: boolean }
  | { kind: "talk"; npc: number; what: "chat" | "gift" | "recruit" }
  | { kind: "visit"; site: number }
  /** Détruire une tanière : réservé aux ordres du joueur. */
  | { kind: "raid"; den: number }
  /** Creuser une case de montagne (pierre). */
  | { kind: "dig"; at: Point; auto?: boolean; z?: number }
  /** Attaquer un PNJ (le joueur le déclare ennemi). */
  | { kind: "fight"; target: number }
  /** Réparer un rempart abîmé. */
  | { kind: "repair"; site: number; auto?: boolean }
  /** Travail d'atelier : entretenir un champ, cuisiner, forger, étudier, planter. */
  | { kind: "work"; what: "tend" | "cook" | "smith" | "study" | "plant" | "saw" | "cut" | "mend" | "brew"; site: number; at?: Point; auto?: boolean; who?: number };

export interface VillagerSave {
  id?: number;
  /** Ordres en attente (l'ordre en cours est remis en tête). */
  queue?: Order[];
  weapon?: WeaponId | null;
  armor?: ArmorId | null;
  bag?: BagId | null;
  gearLock?: boolean;
  race?: PeopleId;
  gender?: "h" | "f";
  met?: boolean;
  lastSeen?: Point | null;
  trinket?: TrinketId | null;
  weaponWear?: number;
  armorWear?: number;
  enchant?: Enchant | null;
  ward?: boolean;
  name: string;
  x: number;
  y: number;
  hunger: number;
  energy: number;
  health: number;
  slots: (Slot | null)[];
  dead: boolean;
  respawnLeft: number;
  z?: number;
  recruited?: boolean;
  traits?: TraitId[];
  trust?: number;
  home?: Point;
  lastChatDay?: number;
  gifts?: [number, number];
  tint?: number;
  skin?: number;
  cls?: ClassId;
  hamletId?: number;
  aggro?: boolean;
  raider?: boolean;
  fleeing?: boolean;
  xp?: Partial<Record<SkillId, number>>;
  perks?: PerkId[];
  classPerks?: string[];
  jobPerks?: string[];
  job?: JobId | null;
  mainKind?: "class" | "job";
  jobXp?: number;
  job2?: JobId | null;
  job2Xp?: number;
  occupation?: Occupation;
  arrivedDay?: number;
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
const MEAL_VALUE = 45; // un repas cuisiné = +45

const PUNCH = 10;
const PUNCH_MS = 900;

export const HUNGRY = 35;
export const TIRED = 25;

const px = (t: number) => t * TILE + TILE / 2;
const TOOL_NAME = (t: string) => TOOLS_DATA[t as keyof typeof TOOLS_DATA]?.name ?? t;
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
  /** Couche où se trouve le personnage : 0 surface, 1 sous-sol. */
  z = 0;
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
  /** [jour, cadeaux reçus ce jour-là] : les cadeaux suivants comptent de moins en moins. */
  gifts: [number, number] = [-1, 0];
  tint = 0xffffff;
  /** Apparence (numéro de personnage dans Tiny Dungeon) ; 0 = héros. */
  skin = 0;
  cls: ClassId = "warrior";
  /** Habitant d'un hameau indépendant (null = voyageur). */
  hamletId: number | null = null;
  /** PNJ attaqué par le joueur : il se défend et attaque à vue. */
  aggro = false;
  /** Pillard : vient voler le stock, puis repart. */
  raider = false;
  fleeing = false;
  private huntCd = 0;
  private fleeCd = 0;
  private potionAt = -1e9;
  /** Juste revenu au camp : les bêtes l'ignorent un moment (pas de mort en boucle). */
  graceLeft = 0;
  private breachId: number | null = null;
  private abilityCd = 3000;
  /** Expérience par compétence. */
  xp: Record<SkillId, number> = { wood: 0, stone: 0, food: 0, build: 0, combat: 0 };
  perks: PerkId[] = [];
  /** Talents de l'arbre de classe (ex. « warrior:0:1 »). */
  classPerks: string[] = [];
  /** Métier (spécialité non combattante) et ses talents. */
  job: JobId | null = null;
  jobPerks: string[] = [];
  jobXp = 0;
  /** Second métier (civils : deux métiers au lieu d'un métier + une classe). */
  job2: JobId | null = null;
  job2Xp = 0;
  /** Équipement porté (distribué par le village). */
  weapon: WeaponId | null = null;
  armor: ArmorId | null = null;
  bag: BagId | null = null;
  /** Équipement choisi à la main (la distribution automatique ne le change plus). */
  gearLock = false;
  /** Peuple (humain, nain, elfe…) et genre. */
  race: PeopleId = "human";
  /** Pièces volées par un pillard (rendues si on l'abat). */
  loot = 0;
  gender: "h" | "f" = "h";
  /** À terre (inconscient) : se relève au bout d'un moment… s'il n'est pas achevé ou mort de faim. */
  down = false;
  downLeft = 0;
  /** Inconnu déjà rencontré (reste listé et marqué sur la carte à sa dernière position connue). */
  met = false;
  lastSeen: Point | null = null;
  /** Visiteur curieux : vient voir le village jusqu'à cette minute de jeu. */
  visitUntil = 0;
  homeBeforeVisit: Point | null = null;
  trinket: TrinketId | null = null;
  /** Usure de l'arme et de l'armure (100 = neuve, 0 = cassée). */
  weaponWear = 100;
  armorWear = 100;
  /** Enchantements de l'arme et de l'armure. */
  enchant: Enchant | null = null;
  ward = false;
  /** Spécialité principale : la classe ou le métier (l'autre, s'il existe, est secondaire). */
  mainKind: "class" | "job" = "class";
  occupation: Occupation = "free";
  /** Jour d'arrivée (inconnus : ils repartent s'ils sont ignorés). */
  arrivedDay = 0;
  private wanderCd = 0;
  private autoCd = 0;
  private restLeft = 0;
  private elapsed = 0;
  private badTargets = new Map<string, number>();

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
    const race = k === "move" ? PEOPLES[this.race].move ?? 1 : 1;
    return race * this.traits.reduce((m, t) => m * (TRAITS[t][k] ?? 1), 1);
  }

  has(p: PerkId) {
    return this.perks.includes(p);
  }

  level(s: SkillId) {
    return levelOf(this.xp[s]);
  }

  /** Bonus de vitesse/efficacité dû au niveau d'une compétence. */
  skillMul(s: SkillId) {
    return 1 + BONUS_PER_LEVEL * this.level(s);
  }

  get skillPoints() {
    const earned = 1 + Math.floor(SKILL_LIST.reduce((n, s) => n + this.level(s), 0) / 3);
    return earned - this.perks.reduce((n, p) => n + PERKS[p].cost, 0);
  }

  // ---------- Spécialités : classe et métier ----------

  get hasClass() {
    return this.cls !== "commoner";
  }

  /** La classe est-elle la spécialité secondaire ? */
  isSub(kind: "class" | "job") {
    return this.mainKind !== kind;
  }

  /** Vitesse de progression d'une spécialité (principale, secondaire, avec affinité). */
  rate(kind: "class" | "job") {
    if (!this.isSub(kind)) return PROGRESSION.main;
    return this.affinity ? PROGRESSION.subAffinity : PROGRESSION.sub;
  }

  /** Classe et métier liés (ou deux métiers complémentaires) : progression secondaire plus rapide et synergie. */
  get affinity() {
    return (this.hasClass && hasAffinity(this.job, this.cls)) || jobPair(this.job, this.job2);
  }

  job2Level() {
    return levelOf(this.job2Xp);
  }

  /** Niveau dans un métier donné (principal ou second), -1 s'il ne l'a pas. */
  levelInJob(id: string) {
    return this.job === id ? this.jobLevel() : this.job2 === id ? this.job2Level() : -1;
  }

  gainJob2Xp(n: number, rank = 1) {
    if (!this.job2 || !this.recruited) return;
    const before = this.job2Level();
    this.job2Xp += n * (this.affinity ? PROGRESSION.subAffinity : PROGRESSION.sub) * xpFactor(before, rank);
    if (this.job2Level() > before) this.colony.toast(`${this.name} : ${JOBS[this.job2].name} niveau ${this.job2Level()}`);
  }

  /** XP dans le métier concerné, qu'il soit le principal ou le second. */
  gainXpInJob(job: JobId, n: number, rank = 1) {
    if (this.job === job) this.gainJobXp(n, rank);
    else if (this.job2 === job) this.gainJob2Xp(n, rank);
  }

  /** Libellé de la spécialité secondaire (classe, ou second métier). */
  subLabel() {
    if (this.job2) return `${JOBS[this.job2].symbol} ${JOBS[this.job2].name} niv. ${this.job2Level()}`;
    return this.specLabel(this.mainKind === "class" ? "job" : "class");
  }

  classLevel() {
    return levelOf(this.xp.combat);
  }

  jobLevel() {
    return levelOf(this.jobXp);
  }

  gainJobXp(n: number, rank = 1) {
    if (!this.job || !this.recruited) return;
    const before = this.jobLevel();
    this.jobXp += n * this.rate("job") * xpFactor(before, rank) * this.mentorBonus("job");
    if (this.jobLevel() > before) this.colony.toast(`${this.name} : ${JOBS[this.job].name} niveau ${this.jobLevel()}`);
  }

  /** Points de l'arbre d'une spécialité : principale 1 par niveau (+1 au départ), secondaire 1 tous les 2 niveaux. */
  specPoints(kind: "class" | "job" | "job2") {
    if (kind === "job2") {
      if (!this.job2) return 0;
      const spent2 = this.jobPerks.filter((id) => id.startsWith(`job:${this.job2}:`)).reduce((n, id) => n + (this.specNode(id)?.cost ?? 0), 0);
      return Math.floor(this.job2Level() / 2) - spent2;
    }
    const lvl = kind === "class" ? this.classLevel() : this.jobLevel();
    const earned = this.isSub(kind) ? Math.floor(lvl / 2) : lvl + 1;
    const mine = kind === "class" ? this.classPerks : this.jobPerks.filter((id) => !this.job2 || !id.startsWith(`job:${this.job2}:`));
    const spent = mine.reduce((n, id) => n + (this.specNode(id)?.cost ?? 0), 0);
    return earned - spent;
  }

  specNode(id: string) {
    return id.startsWith("job:") ? jobNode(id) : nodeById(id);
  }

  /** Atelier et outil requis pour une spécialité. */
  gear(kind: "class" | "job" | "job2") {
    if (kind === "job2") return this.job2 ? { workshop: JOBS[this.job2].workshop, tool: JOBS[this.job2].tool } : null;
    if (kind === "job") return this.job ? { workshop: JOBS[this.job].workshop, tool: JOBS[this.job].tool } : null;
    return this.hasClass ? CLASS_GEAR[this.cls as Exclude<ClassId, "commoner">] : null;
  }

  /** Pourquoi un talent est verrouillé (null s'il est accessible). */
  lockReason(id: string): string | null {
    const kind: "class" | "job" | "job2" = id.startsWith("job:") ? (this.job2 && id.startsWith(`job:${this.job2}:`) ? "job2" : "job") : "class";
    const n = this.specNode(id);
    if (!n) return "Talent inconnu";
    const own = kind === "job2" || (kind === "job" ? !!this.job && id.startsWith(`job:${this.job}:`) : id.startsWith(`${this.cls}:`));
    if (!own) return "Autre spécialité";
    const parts = id.split(":");
    const t = Number(parts[parts.length - 1]);
    if (t > 0 && !(kind === "class" ? this.classPerks : this.jobPerks).includes([...parts.slice(0, -1), t - 1].join(":"))) return "Il faut le talent précédent de la branche";
    if ((kind === "job2" || this.isSub(kind)) && n.tier > PROGRESSION.subMaxTier) return `Spécialité secondaire : rangs 1-${PROGRESSION.subMaxTier} seulement`;
    const g = this.gear(kind);
    const c = this.colony;
    if (g && n.tier >= 2 && !c.buildings.some((b) => b.type === g.workshop && b.built && b.owner === undefined)) return `Atelier requis : ${BLUEPRINTS[g.workshop].name}`;
    if (g && n.tier >= 3 && !(c.tools[g.tool] > 0)) return `Outil requis : ${TOOL_NAME(g.tool)}`;
    if (this.specPoints(kind) < n.cost) return `Pas assez de points (${n.cost} requis)`;
    return null;
  }

  /** Effets cumulés des talents de classe et de métier (et de la synergie). */
  get cm(): Mods {
    const out: Mods = {};
    const add = (m: Mods, f = 1) => {
      for (const [k, v] of Object.entries(m)) out[k as keyof Mods] = (out[k as keyof Mods] ?? 0) + (v as number) * f;
    };
    for (const id of this.classPerks) {
      const n = nodeById(id);
      if (n) add(n.mods);
    }
    for (const id of this.jobPerks) {
      const n = jobNode(id);
      if (n) add(n.mods);
    }
    if (this.affinity) add(SYNERGY);
    if (this.trinket) add(TRINKETS[this.trinket].mods);
    add(PEOPLES[this.race].mods);
    // Bâton, grimoire, sceptre, masse bénie : renforcent la boule de feu ou les soins
    if (this.weapon && WEAPONS[this.weapon].power) add({ abilityPower: WEAPONS[this.weapon].power! });
    // Outil de son métier au village : +20 % dans son activité
    if ((this.job && this.colony.tools[JOBS[this.job].tool] > 0) || (this.job2 && this.colony.tools[JOBS[this.job2].tool] > 0)) add({ wood: 0.2, stone: 0.2, food: 0.2, build: 0.2, farm: 0.2, hunt: 0.2, cook: 0.2, smith: 0.2, research: 0.2, grow: 0.2 }, 0.5);
    return out;
  }

  classNodeState(id: string): "owned" | "available" | "locked" {
    if (this.classPerks.includes(id) || this.jobPerks.includes(id)) return "owned";
    return this.lockReason(id) ? "locked" : "available";
  }

  buyClassPerk(id: string): string {
    const n = this.specNode(id);
    if (!n) return "Talent inconnu";
    if (this.classPerks.includes(id) || this.jobPerks.includes(id)) return `${this.name} a déjà ${n.name}`;
    const why = this.lockReason(id);
    if (why) return why;
    (id.startsWith("job:") ? this.jobPerks : this.classPerks).push(id);
    return `${this.name} apprend ${n.name} !`;
  }

  /** Nom et niveau des spécialités, pour l'affichage. */
  specLabel(kind: "class" | "job") {
    if (kind === "class") return this.hasClass ? `${this.klass.symbol} ${this.klass.name} niv. ${this.classLevel()}` : "";
    return this.job ? `${JOBS[this.job].symbol} ${JOBS[this.job].name} niv. ${this.jobLevel()}` : "";
  }

  get mainSymbol() {
    return this.mainKind === "job" && this.job ? JOBS[this.job].symbol : this.klass.symbol;
  }





  perkState(p: PerkId): "owned" | "available" | "locked" {
    if (this.has(p)) return "owned";
    const perk = PERKS[p];
    if (perk.requires && !this.has(perk.requires)) return "locked";
    return this.skillPoints >= perk.cost ? "available" : "locked";
  }

  /** Acheter un talent. Renvoie un message pour le joueur. */
  buyPerk(p: PerkId): string {
    const perk = PERKS[p];
    if (this.has(p)) return `${this.name} a déjà ${perk.name}`;
    if (perk.requires && !this.has(perk.requires)) return `Il faut d'abord ${PERKS[perk.requires].name}`;
    if (this.skillPoints < perk.cost) return `Pas assez de points (${perk.cost} requis)`;
    this.perks.push(p);
    this.applyPerks();
    return `${this.name} apprend ${perk.name} !`;
  }

  /** Effets permanents des talents sur l'inventaire. */
  applyPerks() {
    // Taille du sac : 8 places, +3 (talent Sac à dos), + le sac porté
    const size = 8 + (this.has("backpack") ? 3 : 0) + (this.bag ? BAGS[this.bag].slots : 0);
    this.inv.stackMul = this.has("carrier") ? 1.5 : 1;
    this.inv.itemMul = this.bag === "minerbag" ? { stone: 2, iron: 2, gold: 2, gem: 2, mana: 2, block: 2 } : {};
    while (this.inv.slots.length < size) this.inv.slots.push(null);
    // Sac plus petit ou piles plus courtes : on range tout à nouveau ; le surplus part au stock,
    // et ce qui ne tient nulle part reste dans des places en plus (rien n'est jamais perdu)
    const tooBig = this.inv.slots.some((sl) => sl && sl.n > this.inv.stack(sl.item));
    if (this.inv.slots.length > size || tooBig) {
      const all = this.inv.takeAll();
      this.inv.slots = Array.from({ length: size }, () => null);
      for (const [it, n] of Object.entries(all)) {
        let left = this.inv.add(it as Item, n!);
        if (left > 0) left = this.colony.stock.add({ [it]: left })[it as Item] ?? 0;
        while (left > 0) {
          const k = Math.min(left, this.inv.stack(it as Item));
          this.inv.slots.push({ item: it as Item, n: k });
          left -= k;
        }
      }
    }
  }

  gainXp(s: SkillId, n: number, rank = 1) {
    if (!this.recruited) return;
    if (this.job && JOB_SKILL[this.job] === s) this.gainJobXp(n, rank);
    if (this.job2 && JOB_SKILL[this.job2] === s) this.gainJob2Xp(n, rank);
    if (s === "combat" && this.hasClass) n *= this.rate("class");
    const before = this.level(s);
    n *= xpFactor(before, rank) * this.mentorBonus(s) * (this.colony.clock.minutes < this.colony.blessUntil ? 1.5 : 1);
    const ptsBefore = this.skillPoints;
    this.xp[s] += n;
    const after = this.level(s);
    if (after > before) {
      const pts = this.skillPoints > ptsBefore ? " · +1 point de talent" : "";
      this.colony.toast(`${this.name} : ${SKILLS[s].name} niveau ${after}${pts}`);
    }
  }

  /** Réparer une pièce : le quart de son coût (au moins 1 de chaque). */
  static mendCost(v: Villager, part: "weapon" | "armor"): Bag {
    const id = part === "weapon" ? v.weapon : v.armor;
    if (!id) return {};
    const cost = part === "weapon" ? WEAPONS[id as WeaponId].cost : ARMORS[id as ArmorId].cost;
    return Object.fromEntries(Object.entries(cost).map(([k, n]) => [k, Math.max(1, Math.ceil((n ?? 0) / 4))]));
  }

  /** L'arme s'use à chaque coup ; cassée, elle disparaît (le village en redistribue une). */
  private wearWeapon() {
    if (!this.recruited || !this.weapon) return;
    this.weaponWear -= 0.6;
    if (this.weaponWear > 0) return;
    this.colony.toast(`${this.name} : ${WEAPONS[this.weapon].name} brisé(e) !`);
    this.weapon = null;
    this.enchant = null;
    this.weaponWear = 100;
    this.colony.distributeGear();
  }

  /** Apprentissage : +25 % d'XP si un villageois plus expérimenté pratique la même chose à moins de 6 cases. */
  private mentorBonus(s: SkillId | "job") {
    const mine = s === "job" ? this.jobLevel() : this.level(s);
    const near = this.colony.villagers.some((v) => v !== this && v.recruited && !v.dead && v.z === this.z && Math.abs(v.tile.x - this.tile.x) + Math.abs(v.tile.y - this.tile.y) <= 6 &&
      (s === "job" ? v.job === this.job && v.jobLevel() >= mine + 2 : v.level(s) >= mine + 2));
    return near ? 1.25 : 1;
  }

  get canRecruit() {
    return !this.recruited && this.trust >= this.colony.recruitThreshold(this);
  }

  static load(colony: Colony, id: number, s: VillagerSave) {
    const v = new Villager(colony, id, { x: s.x, y: s.y }, s.name);
    Object.assign(v, { hunger: s.hunger, energy: s.energy, health: s.health, dead: s.dead, respawnLeft: s.respawnLeft });
    v.inv.slots = s.slots.map((sl) => (sl ? { ...sl } : null));
    v.z = s.z ?? 0;
    v.recruited = s.recruited ?? true;
    v.traits = s.traits ?? [];
    v.trust = s.trust ?? 0;
    v.home = s.home ?? { x: s.x, y: s.y };
    v.lastChatDay = s.lastChatDay ?? -1;
    v.gifts = s.gifts ?? [-1, 0];
    v.tint = s.tint ?? 0xffffff;
    v.skin = s.skin ?? 0;
    v.cls = s.cls ?? "warrior";
    v.hamletId = s.hamletId ?? null;
    v.aggro = s.aggro ?? false;
    v.raider = s.raider ?? false;
    v.fleeing = s.fleeing ?? false;
    if (v.skin) v.tint = 0xffffff;
    Object.assign(v.xp, s.xp ?? {});
    v.perks = s.perks ?? [];
    v.classPerks = s.classPerks ?? [];
    v.jobPerks = s.jobPerks ?? [];
    v.job = s.job ?? null;
    v.jobXp = s.jobXp ?? 0;
    v.job2 = s.job2 ?? null;
    v.job2Xp = s.job2Xp ?? 0;
    v.weapon = s.weapon ?? null;
    v.queue = (s.queue ?? []).filter((o) => o.kind !== "eat" && o.kind !== "sleep");
    v.armor = s.armor ?? null;
    v.bag = s.bag ?? null;
    v.gearLock = s.gearLock ?? false;
    v.race = s.race ?? "human";
    v.gender = s.gender ?? "h";
    v.met = s.met ?? false;
    v.lastSeen = s.lastSeen ?? null;
    v.trinket = s.trinket ?? null;
    v.weaponWear = s.weaponWear ?? 100;
    v.armorWear = s.armorWear ?? 100;
    v.enchant = s.enchant ?? null;
    v.ward = s.ward ?? false;
    v.mainKind = s.mainKind ?? "class";
    // Anciennes classes devenues métiers
    const old = s.cls as string | undefined;
    if (old === "druid" || old === "artisan") {
      v.job = old === "druid" ? "druid" : "builder";
      v.mainKind = "job";
      v.cls = "commoner";
      v.classPerks = [];
    }
    v.occupation = s.occupation ?? "free";
    v.arrivedDay = s.arrivedDay ?? 0;
    v.applyPerks();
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
      id: this.id,
      queue: [...(this.current && !("auto" in this.current && this.current.auto) ? [this.current] : []), ...this.queue].map((o) => ({ ...o })),
      weapon: this.weapon,
      armor: this.armor,
      bag: this.bag,
      gearLock: this.gearLock,
      race: this.race,
      gender: this.gender,
      met: this.met,
      lastSeen: this.lastSeen,
      trinket: this.trinket,
      weaponWear: this.weaponWear,
      armorWear: this.armorWear,
      enchant: this.enchant,
      ward: this.ward,
      dead: this.dead,
      respawnLeft: this.respawnLeft,
      z: this.z,
      recruited: this.recruited,
      traits: this.traits,
      trust: this.trust,
      home: this.home,
      lastChatDay: this.lastChatDay,
      gifts: this.gifts,
      tint: this.tint,
      skin: this.skin,
      cls: this.cls,
      hamletId: this.hamletId ?? undefined,
      aggro: this.aggro || undefined,
      raider: this.raider || undefined,
      fleeing: this.fleeing || undefined,
      xp: { ...this.xp },
      perks: [...this.perks],
      classPerks: [...this.classPerks],
      jobPerks: [...this.jobPerks],
      job: this.job,
      jobXp: this.jobXp,
      job2: this.job2,
      job2Xp: this.job2Xp,
      mainKind: this.mainKind,
      occupation: this.occupation,
      arrivedDay: this.arrivedDay,
    };
  }

  attach(scene: Phaser.Scene) {
    this.sprite = scene.add.sprite(px(this.tile.x), px(this.tile.y), this.dead ? "tomb" : this.texture);
    if (this.tint !== 0xffffff) this.sprite.setTint(this.tint);
  }

  get klass() {
    return CLASSES[this.cls];
  }

  get maxHealth() {
    return Math.round((this.klass.maxHealth ?? 100) * (1 + (this.cm.hp ?? 0)));
  }

  get texture() {
    return this.skin ? `char-${this.skin}` : "villager";
  }

  /** Malus : faim, fatigue et blessures ralentissent le personnage et son travail. */
  get efficiency() {
    let e = 1;
    if (this.hunger < 25) e -= 0.3;
    if (this.energy < 20) e -= 0.3;
    if (this.health < this.maxHealth * 0.3) e -= 0.2;
    return Math.max(0.3, e) * this.mul("work");
  }

  get maluses() {
    const m: string[] = [];
    if (this.hunger < 25) m.push("affamé");
    if (this.energy < 20) m.push("épuisé");
    if (this.health < this.maxHealth * 0.3) m.push("blessé");
    return m;
  }

  /** À l'abri dans une cabane (les loups ne l'atteignent pas). */
  get sheltered() {
    return this.sleeping && this.bed !== null;
  }

  get status() {
    if (!this.recruited) return "Inconnu";
    if (this.fighting) return "Se bat !";
    if (this.dead) return "Mort";
    if (this.down) return `À terre (inconscient) · ${Math.round((this.health / this.maxHealth) * 100)} %`;
    if (this.sleeping) return this.bed !== null ? "Dort dans la cabane" : "Dort à la belle étoile";
    const o = this.current;
    if (!o) {
      if (this.restLeft > 0) return "Fait une pause (paresseux)";
      return this.occupation === "wait" ? "Attend des ordres" : `${occupationName(this.occupation)} · cherche du travail`;
    }
    if (this.phase === "travel") return this.orderZ(o) === 1 ? "Descend sous terre" : "Remonte à la surface";
    const auto = "auto" in o && o.auto;
    if (o.kind === "move" && auto && this.fleeCd > 0 && !this.weapon && this.fleeCd > 3000) return "Fuit vers le feu !";
    if (o.kind === "move" && auto && this.occupation === "explore" && !this.colony.clock.isNight()) return "Explore";
    if (o.kind === "move" && auto) return this.colony.clock.isNight() ? "Reste près du feu" : "Flâne au camp";
    return this.orderLabel(o) + (auto ? " (de lui-même)" : "");
  }

  private orderLabel(o: Order): string {
    switch (o.kind) {
      case "move":
        return "Se déplace";
      case "harvest": {
        const obj = this.colony.layer(o.z ?? 0).objectAt(o.at);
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
      case "attack": {
        const kind = this.colony.wolves.find((w) => w.id === o.wolf)?.kind;
        return ({ deer: "Chasse un cerf", spider: "Attaque une araignée", werewolf: "Affronte un loup-garou", troll: "Affronte le troll", wisp: "Chasse un feu follet" } as Record<string, string>)[kind ?? ""] ?? "Attaque un loup";
      }
      case "raid":
        return "Détruit une tanière";
      case "dig":
        return (o.z ?? 0) === 1 ? "Creuse une galerie" : "Creuse la montagne";
      case "fight":
        return "Attaque";
      case "repair":
        return "Répare un rempart";
      case "work":
        return { tend: "Entretient un champ", cook: "Cuisine", smith: "Forge", study: "Étudie", plant: "Plante un arbre", saw: "Scie des planches", cut: "Taille la pierre", mend: "Répare l'équipement", brew: "Prépare des potions" }[o.what];
      case "visit":
        return "Va explorer un lieu";
      case "talk":
        return o.what === "gift" ? "Va offrir un cadeau" : o.what === "recruit" ? "Va proposer de rejoindre le village" : "Va discuter";
    }
  }

  get orderCount() {
    return this.queue.length + (this.current ? 1 : 0);
  }

  enqueue(order: Order) {
    if (this.dead) return;
    // Un ordre du joueur passe avant le travail que le personnage s'était donné
    if (this.current && "auto" in this.current && this.current.auto) {
      const o = this.current;
      this.current = null;
      this.resetMotion();
      this.colony.emit("order:end", this, o);
    }
    this.queue = this.queue.filter((q) => !("auto" in q && q.auto));
    this.restLeft = 0;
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
      if (b) b.sleepers = (b.sleepers ?? []).filter((id) => id !== this.id);
      this.bed = null;
    }
  }

  // ---------- Boucle ----------

  update(dt: number) {
    if (dt <= 0) return;
    this.elapsed += dt;
    if (!this.recruited) {
      if (this.colony.isHostile(this)) return this.hunt(dt);
      this.heal(dt * 0.002);
      return this.wander(dt);
    }
    if (this.dead) return;
    if (this.down) {
      // Inconscient : il ne fait rien ; la faim continue ; soigné ou au bout d'1 h, il se relève
      this.tickNeeds(dt);
      if (this.dead) return;
      this.downLeft -= dt;
      if (this.health >= this.maxHealth * 0.15 || (this.downLeft <= 0 && this.health >= 0)) this.getUp();
      return;
    }
    this.tickNeeds(dt);
    if (this.dead) return;
    if (this.graceLeft > 0) this.graceLeft -= dt;

    if (this.sleeping) {
      const restored = this.energy >= 100 || (this.energy >= 70 && !this.colony.clock.isNight());
      if (restored || this.hunger < 10) this.wake();
      return;
    }

    // Un loup au contact : il se défend (combat automatique, l'ordre en cours attend)
    this.useAbility(dt);
    // Sur un plateau, les tireurs voient et tirent plus loin
    const wpn = this.weapon ? WEAPONS[this.weapon] : UNARMED;
    const baseRange = wpn.range + (wpn.range > 1 ? (this.cls === "ranger" ? 1 : 0) + (this.cm.range ?? 0) : 0);
    const range = baseRange + (baseRange > 1 ? this.colony.layer(this.z).heightAt(this.tile) : 0);
    const foe = this.colony.wolfNear(this.tile, range, this.z) ?? this.colony.hostileNear(this.tile, range, this.z);
    // Sans arme face à une bête : on fuit vers le feu (on ne tue pas un loup à mains nues)
    this.fleeCd -= dt;
    const hurt = this.health < this.maxHealth * 0.3;
    if (foe && !(foe instanceof Villager) && (!this.weapon || hurt) && this.recruited && foe.kind !== "deer") {
      if (this.fleeCd <= 0) {
        this.fleeCd = 4000;
        // Refuge : près d'un feu du village, sinon près du camp (une case praticable, pas le bâtiment lui-même)
        const fire = this.z === 0 ? this.colony.ownLights(this.tile)[0] : undefined;
        const center = fire ? { x: fire.x, y: fire.y } : this.campCenter();
        const w = this.colony.layer(this.z);
        const far = Math.abs(center.x - this.tile.x) + Math.abs(center.y - this.tile.y) > 2;
        const path = far ? findPath(this.tile, (p) => Math.abs(p.x - center.x) + Math.abs(p.y - center.y) <= 2, (q) => w.isWalkable(q), w.canStep) : null;
        if (path && path.length) {
          // l'ordre en cours (même un déplacement donné par le joueur) attend la fin de la fuite
          if (this.current && !("auto" in this.current && this.current.auto)) this.queue.unshift(this.current);
          this.action = null;
          this.current = { kind: "move", to: path[path.length - 1], auto: true };
          this.path = path;
          this.fighting = false;
          if (Math.random() < 0.3) this.colony.toast(hurt && this.weapon ? `${this.name}, blessé, se replie vers le feu` : `${this.name} fuit : il lui faut une arme !`);
        }
      }
      if (this.path.length > 0) return this.walk(dt);
    }
    this.fighting = !!foe;
    if (foe) {
      this.fightCd -= dt * this.efficiency;
      if (this.sprite) {
        this.sprite.angle = Math.sin(this.fightCd / 60) * 10;
        this.sprite.setFlipX(foe.tile.x < this.tile.x);
      }
      if (this.fightCd <= 0) {
        this.fightCd = wpn.ms / (1 + (this.cm.atkSpeed ?? 0));
        const night = !(foe instanceof Villager) && NOCTURNAL.has(foe.kind);
        const ench = (this.enchant === "flame" ? 1.3 : this.enchant === "light" ? (night ? 2 : 1.1) : 1) * (wpn !== UNARMED && (wpn as { magic?: boolean }).magic && night ? 1.5 : 1) * (this.weapon && weaponAffinity(this.cls, this.job, this.weapon) ? 1.15 : 1);
        if (this.weapon) this.wearWeapon();
        const dmg = ench * wpn.dmg * this.mul("damage") * this.skillMul("combat") * (this.has("brawler") ? 1.3 : 1) * (this.klass.damage ?? 1) * (1 + (this.cm.dmg ?? 0));
        if (baseRange > 1) this.colony.emit("fx", { kind: this.weapon && WEAPONS[this.weapon].magic ? "fireball" : "arrow", from: this.tile, to: foe.tile, z: this.z });
        else this.colony.emit("sfx", Math.random() < 0.5 ? "swing" : "swing2", this.tile, this.z);
        this.gainXp("combat", 2, foe instanceof Villager ? 3 : foe.kind === "deer" ? 1 : 2);
        if (foe instanceof Villager) foe.hurtBy(Math.round(dmg), this);
        else foe.hurt(Math.round(dmg), this);
      }
      return;
    }

    this.checkNeeds();

    while (!this.current && this.queue.length > 0) {
      const next = this.queue.shift()!;
      if (!this.begin(next)) this.colony.emit("order:end", this, next);
    }
    // On garde ses récoltes sur soi : dépôt seulement sac plein, ou le soir en rentrant au camp
    const bagFull = !this.inv.slots.includes(null);
    if (!this.current && !this.inv.isEmpty() && (bagFull || this.colony.clock.isNight()) && this.colony.stock.acceptsAny(this.inv.slots.filter((x) => x).map((x) => x!.item)) && this.colony.nearestStorage(this.tile)) {
      this.begin({ kind: "deposit" });
    }
    if (!this.current) this.think(dt);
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

  heal(n: number) {
    this.health = Math.min(this.maxHealth, this.health + n * (1 + (this.cm.regen ?? 0)));
  }

  /** Capacités de classe (automatiques). */
  private growCd = 20000;

  private useAbility(dt: number) {
    // Métier Druide : fait pousser la nature autour de lui
    if (this.job === "druid" || this.job2 === "druid") {
      this.growCd -= dt;
      if (this.growCd <= 0) {
        this.growCd = 30000 * (1 - Math.min(0.6, this.cm.grow ?? 0)) / (this.isSub("job") ? PROGRESSION.subAbility : 1);
        if (this.colony.druidGrowth(this.tile)) this.colony.emit("fx", { kind: "grow", to: this.tile, z: this.z });
        this.gainXpInJob("druid", 15);
      }
    }
    this.abilityCd -= dt;
    if (this.abilityCd > 0) return;
    const c = this.colony;
    switch (this.cls) {
      case "mage": {
        const wolf = c.wolfNear(this.tile, 4, this.z);
        if (!wolf) return void (this.abilityCd = 500);
        this.abilityCd = 5000 * (1 - Math.min(0.6, this.cm.abilityCd ?? 0));
        c.emit("fx", { kind: "fireball", from: this.tile, to: wolf.tile, z: this.z });
        wolf.hurt(Math.round(22 * this.skillMul("combat") * (1 + (this.cm.abilityPower ?? 0)) * (this.isSub("class") ? PROGRESSION.subAbility : 1)), this);
        this.gainXp("combat", 4, 2);
        return;
      }
      case "cleric": {
        this.abilityCd = 4000 * (1 - Math.min(0.6, this.cm.abilityCd ?? 0));
        const hurt = c.villagers.filter((v) => v.recruited && !v.dead && v.z === this.z && v.health < v.maxHealth && Math.abs(v.tile.x - this.tile.x) + Math.abs(v.tile.y - this.tile.y) <= 4);
        for (const v of hurt) {
          v.heal(6 * (1 + (this.cm.abilityPower ?? 0)) * (this.isSub("class") ? PROGRESSION.subAbility : 1));
          c.emit("fx", { kind: "heal", to: v.tile, z: v.z });
        }
        return;
      }

      default:
        this.abilityCd = 5000; // capacités passives : rien à déclencher
    }
  }

  // ---------- Vie autonome (sans ordre) ----------

  /** Sans ordre, le personnage se trouve du travail selon son métier, ou flâne au camp. */
  private think(dt: number) {
    if (this.restLeft > 0) {
      this.restLeft -= dt;
      return;
    }
    this.autoCd -= dt;
    if (this.autoCd > 0 || this.occupation === "wait") return;
    this.autoCd = 1500;
    const job = this.pickJob();
    if (job) {
      if (this.begin(job)) return;
      if (job.kind === "harvest" || job.kind === "dig") this.badTargets.set(`${job.z ?? 0}:${key(job.at)}`, this.elapsed + 60000);
      if (job.kind === "build") this.badTargets.set(`b${job.site}`, this.elapsed + 30000);
    }
    this.idle();
  }

  /** Point de travail : l'entrepôt le plus proche (là où l'on dépose ses récoltes). */
  private campCenter(): Point {
    const s = this.colony.nearestStorage(this.tile);
    return s ? { x: s.x, y: s.y } : this.colony.villageCenter();
  }

  private pickJob(): Order | null {
    const c = this.colony;
    const camp = this.campCenter();
    const night = c.clock.isNight();
    const occ = this.occupation;

    if (occ === "guard") {
 const wolf = this.weapon && this.health >= this.maxHealth * 0.5 && c.wolves.find((w) => !w.dead && w.kind !== "deer" && w.z === this.z && Math.abs(w.tile.x - camp.x) + Math.abs(w.tile.y - camp.y) <= 12);
      if (wolf) return { kind: "attack", wolf: wolf.id, auto: true };
    }
    if (occ === "guard") {
      const foe = c.hostileNear(camp, 12, 0);
      if (foe) return { kind: "fight", target: foe.id }; // les pillards d'abord
    }
    if (occ === "build" || occ === "free" || occ === "guard") {
      const site = this.pickSite();
      if (site) return { kind: "build", site: site.id, auto: true };
      const broken = c.buildings.find((b) => b.owner === undefined && b.built && b.hp !== undefined && b.hp < maxHp(b) && c.canAfford(repairCost(b)));
      if (broken && (occ === "build" || !night)) return { kind: "repair", site: broken.id, auto: true };
    }
    if (occ === "guard") {
      const foe = c.hostileNear(camp, 12, 0);
      if (foe) return { kind: "fight", target: foe.id };
    }
    const mine = (t: string) => c.buildings.find((b) => b.type === t && b.built && b.owner === undefined);
    if (occ === "farm") {
      const fields = c.buildings.filter((b) => b.type === "field" && b.built && b.owner === undefined && c.clock.minutes - (b.tendedAt ?? -1e9) > 60);
      const f = fields.sort((a, b) => Math.abs(a.x - this.tile.x) + Math.abs(a.y - this.tile.y) - (Math.abs(b.x - this.tile.x) + Math.abs(b.y - this.tile.y)))[0];
      if (c.stock.crowded("food")) return null; // assez de réserves : on laisse de la place
      return f && c.season() !== 3 ? { kind: "work", what: "tend", site: f.id, auto: true } : null;
    }
    if (occ === "cook") {
      const k = mine("kitchen");
      return k && c.stock.items.food >= 2 && c.stock.items.meal < 30 ? { kind: "work", what: "cook", site: k.id, auto: true } : null;
    }
    if (occ === "smith") {
      const f = mine("forge");
      const t = c.craftQueue[0];
      if (f && t && c.canAfford(craftCost(t))) return { kind: "work", what: "smith", site: f.id, auto: true };
      // Rien à forger : on répare l'équipement usé des autres
      const worn = f && c.villagers.find((x) => x.recruited && !x.dead && ((x.weapon && x.weaponWear < 60 && c.canAfford(Villager.mendCost(x, "weapon"))) || (x.armor && x.armorWear < 60 && c.canAfford(Villager.mendCost(x, "armor")))));
      return f && worn ? { kind: "work", what: "mend", site: f.id, auto: true, who: worn.id } : null;
    }
    if (occ === "research") {
      const place = mine("library") ?? mine("hall");
      return place && c.research ? { kind: "work", what: "study", site: place.id, auto: true } : null;
    }
    if (occ === "grow") {
      const trees = [...c.world.objects.values()].filter((o) => o.type === "tree" && Math.abs(o.x - camp.x) + Math.abs(o.y - camp.y) <= 14).length;
      if (night || trees >= 30) return null;
      for (let i = 0; i < 20; i++) {
        const p = { x: camp.x + Math.round((Math.random() - 0.5) * 24), y: camp.y + Math.round((Math.random() - 0.5) * 24) };
        if (!c.world.isWalkable(p) || c.world.terrain[p.y]?.[p.x] !== "grass" || c.occupied(p)) continue;
        if (c.buildings.some((b) => Math.abs(b.x - p.x) + Math.abs(b.y - p.y) < 5)) continue;
        return { kind: "work", what: "plant", site: -1, at: p, auto: true };
      }
      return null;
    }
    if (occ === "explore") {
      if (night || this.z !== 0) return null; // la nuit, l'éclaireur rentre au feu
      const fog = c.fog;
      const w = c.world;
      // Case praticable la plus proche qui borde l'inconnu (à moins de 2 cases)
      const frontier = (p: Point) => {
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (w.inBounds({ x: p.x + dx, y: p.y + dy }) && !fog.isExplored({ x: p.x + dx, y: p.y + dy })) return true;
        return false;
      };
      if ((this.badTargets.get("explore") ?? 0) > this.elapsed) return null;
      const path = findPath(this.tile, frontier, (q) => w.isWalkable(q), w.canStep);
      if (!path || !path.length) {
        this.badTargets.set("explore", this.elapsed + 120000); // plus rien d'accessible : on réessaiera plus tard
        return null;
      }
      const to = path[path.length - 1];
      return { kind: "move", to, auto: true };
    }
    if (occ === "hunt") {
      if (night || !this.weapon) return null; // pas de chasse sans arme
      const deer = c.wolves.filter((w) => w.kind === "deer" && !w.dead && Math.abs(w.tile.x - camp.x) + Math.abs(w.tile.y - camp.y) <= 30);
      const d = deer.sort((a, b) => Math.abs(a.tile.x - this.tile.x) + Math.abs(a.tile.y - this.tile.y) - (Math.abs(b.tile.x - this.tile.x) + Math.abs(b.tile.y - this.tile.y)))[0];
      return d ? { kind: "attack", wolf: d.id, auto: true } : null;
    }
    // Bûcheron à la scierie, mineur à la taillerie : 3 bruts → 1 concentré (prend 3 fois moins de place)
    if ((occ === "wood" || occ === "stone") && !night) {
      const raw = occ === "wood" ? "wood" : "stone";
      const ws = mine(occ === "wood" ? "sawmill" : "quarry");
      if (ws && c.stock.items[raw] >= 30 && (c.stock.crowded(raw) || c.stock.items[raw === "wood" ? "plank" : "block"] < 20)) {
        return { kind: "work", what: raw === "wood" ? "saw" : "cut", site: ws.id, auto: true };
      }
    }
    if (c.stock.free() <= 0 && !night) {
      c.notice("full", "Entrepôts pleins : les récolteurs s'arrêtent (construis un entrepôt)");
      return null; // entrepôts pleins : rien à récolter
    }

    // Cueilleur à l'herboristerie : 2 herbes → 1 potion de soin
    if (occ === "food" && !night) {
      const herb = mine("herbalist");
      if (herb && c.canAfford({ herb: 2 }) && c.stock.items.potion < 10) return { kind: "work", what: "brew", site: herb.id, auto: true };
    }
    let type: ObjType | null = null;
    // Une catégorie ne déborde pas sur plus de 40 % des entrepôts ordinaires : il reste de la place pour le reste
    if (occ === "wood") type = c.stock.crowded("wood") ? null : "tree";
    else if (occ === "stone") type = c.stock.crowded("stone") ? null : "rock";
    else if (occ === "food") type = c.stock.crowded("food") ? null : "bush";
    else if (occ === "free" || occ === "guard") {
      const s = c.stock.items;
      type = s.food < 10 ? "bush" : s.wood < 30 ? "tree" : s.stone < 15 ? "rock" : null;
      // Besoins de base couverts : on complète la ressource la plus basse, tant qu'il reste de la place
      if (!type && occ === "free") {
        const opts = (["wood", "stone"] as const).filter((i) => !c.stock.crowded(i)).sort((a, b) => s[a] - s[b]);
        type = opts[0] === "wood" ? "tree" : opts[0] === "stone" ? "rock" : null;
      }
    }
    if (!type) return null;
    // Rien à moins de 18 cases : le jour, on pousse jusqu'à 32 avant de se rabattre ailleurs.
    const target = this.findTarget(type, camp, night) ?? (night ? null : this.findTarget(type, camp, night, 0, 32));
    if (!target && type === "rock" && !night) {
      // Plus de rochers : le mineur descend à la mine (filons, puis galeries), sinon il creuse la montagne
      for (const e of c.entrances()) {
        const ore = this.findTarget("iron", e, false, 1) ?? this.findTarget("gold", e, false, 1);
        if (ore) return { kind: "harvest", at: ore, auto: true, z: 1 };
        const wall = this.findMountain(e, 1);
        if (wall) return { kind: "dig", at: wall, auto: true, z: 1 };
      }
      const m = night ? null : this.findMountain(camp);
      return m ? { kind: "dig", at: m, auto: true } : null;
    }
    if (!target && type === "bush" && (occ === "free" || occ === "guard")) {
      // Plus de baies : on se rabat sur le bois
      const t2 = this.findTarget("tree", camp, night);
      return t2 ? { kind: "harvest", at: t2, auto: true } : null;
    }
    if (!target && !night) c.notice(`none:${type}`, `Plus de ${type === "tree" ? "arbres" : type === "rock" ? "rochers" : "baies"} à portée du camp : pose un entrepôt plus loin, ou une zone de récolte`);
    return target ? { kind: "harvest", at: target, auto: true } : null;
  }

  /** Case de montagne à creuser près du camp, accessible depuis un sol praticable. */
  private findMountain(camp: Point, z = 0): Point | null {
    const c = this.colony;
    const w = c.layer(z);
    const claimed = c.claimedTargets();
    let best: Point | null = null;
    let bd = Infinity;
    for (let y = Math.max(0, camp.y - 18); y <= Math.min(w.terrain.length - 1, camp.y + 18); y++) {
      for (let x = Math.max(0, camp.x - 18); x <= Math.min(w.terrain[0].length - 1, camp.x + 18); x++) {
        if (w.terrain[y][x] !== "mountain" || claimed.has(`${w.z}:${x},${y}`) || (this.badTargets.get(`${w.z}:${x},${y}`) ?? 0) > this.elapsed) continue;
        const open = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => w.isWalkable({ x: x + dx, y: y + dy }));
        if (!open) continue;
        const d = Math.abs(x - this.tile.x) + Math.abs(y - this.tile.y);
        if (d < bd) {
          bd = d;
          best = { x, y };
        }
      }
    }
    return best;
  }

  /** Un chantier qu'on peut faire avancer (matériaux au stock ou déjà livrés), que personne d'autre ne fait. */
  private pickSite() {
    const c = this.colony;
    const taken = new Set(c.villagers.filter((v) => v !== this && v.current?.kind === "build").map((v) => (v.current as { site: number }).site));
    return c.buildings.find((b) => {
      if ((b.built && !b.upgrading) || b.owner !== undefined || taken.has(b.id) || (this.badTargets.get(`b${b.id}`) ?? 0) > this.elapsed) return false;
      const need = remaining(b);
      return bagIsEmpty(need) || !bagIsEmpty(c.stock.subset(need)) || !bagIsEmpty(this.inv.subset(need));
    });
  }

  /** Élément récoltable le plus proche (≤ 18 cases du camp), pas déjà visé ; la nuit, seulement à la lumière. */
  private findTarget(type: ObjType, camp: Point, night: boolean, z = 0, r = 18): Point | null {
    const c = this.colony;
    const claimed = c.claimedTargets();
    let best: Point | null = null;
    let bd = Infinity;
    for (const o of c.layer(z).objects.values()) {
      if (o.type !== type || !isHarvestable(o)) continue;
      if (Math.abs(o.x - camp.x) + Math.abs(o.y - camp.y) > r) continue;
      const k = `${z}:${key(o)}`;
      if (claimed.has(k) || (this.badTargets.get(k) ?? 0) > this.elapsed) continue;
      if (z === 0 && night && !c.inLight(o)) continue; // sous terre, il fait toujours noir : on travaille à la torche
      const d = Math.abs(o.x - this.tile.x) + Math.abs(o.y - this.tile.y);
      if (d < bd) {
        bd = d;
        best = { x: o.x, y: o.y };
      }
    }
    return best;
  }

  /** Rien à faire : flâner près du camp le jour, rester près du feu la nuit. */
  private idle() {
    const c = this.colony;
    if (this.z !== 0) return void this.begin({ kind: "move", to: this.campCenter(), auto: true, z: 0 }); // remonter
    // Rien à faire : autant déposer ce qu'on porte (le village en a peut-être besoin)
    if (!this.inv.isEmpty() && c.stock.acceptsAny(this.inv.slots.filter((x) => x).map((x) => x!.item)) && c.nearestStorage(this.tile) && this.begin({ kind: "deposit" })) return;
    const w = c.world;
    const fire = c.clock.isNight() ? c.ownLights(this.campCenter())[0] : undefined;
    const center = fire ? { x: fire.x, y: fire.y } : this.campCenter();
    const dist = Math.abs(center.x - this.tile.x) + Math.abs(center.y - this.tile.y);
    if (fire && dist <= 2) return;
    if (!fire && dist <= 4 && Math.random() < 0.7) return;
    for (let i = 0; i < 10; i++) {
      const goal = { x: center.x + Math.round((Math.random() - 0.5) * (fire ? 4 : 6)), y: center.y + Math.round((Math.random() - 0.5) * (fire ? 4 : 6)) };
      if (c.villagers.some((v) => v !== this && v.tile.x === goal.x && v.tile.y === goal.y)) continue;
      if (w.isWalkable(goal) && this.begin({ kind: "move", to: goal, auto: true })) {
        this.autoCd = 4000 + Math.random() * 4000;
        return;
      }
    }
  }

  /** Un inconnu flâne autour de son campement. */
  private wander(dt: number) {
    const night = this.colony.clock.isNight();
    if (night && this.tile.x === this.home.x && this.tile.y === this.home.y && this.path.length === 0) {
      if (this.sprite) this.sprite.angle = 90; // il dort à son campement
      return;
    }
    if (this.sprite) this.sprite.angle = 0;
    if (this.path.length > 0) return this.walk(dt);
    if (night) {
      const w = this.colony.world;
      this.path = findPath(this.tile, (p) => p.x === this.home.x && p.y === this.home.y, (q) => w.isWalkable(q), w.canStep) ?? [];
      return;
    }
    this.wanderCd -= dt;
    if (this.wanderCd > 0) return;
    this.wanderCd = 4000 + Math.random() * 5000;
    const w = this.colony.world;
    const goal = { x: this.home.x + Math.round((Math.random() - 0.5) * 6), y: this.home.y + Math.round((Math.random() - 0.5) * 6) };
    if (w.isWalkable(goal)) this.path = findPath(this.tile, (p) => p.x === goal.x && p.y === goal.y, (q) => w.isWalkable(q), w.canStep)?.slice(0, 6) ?? [];
  }

  private walk(dt: number) {
    const next = this.path[0];
    const w = this.colony.layer(this.z);
    if (!w.isWalkable(next) || !w.canStep(this.tile, next)) {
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
    const eff = this.recruited ? this.efficiency / this.mul("work") : this.colony.isHostile(this) ? 0.9 : 0.6;
    const step = (SPEED * eff * this.mul("move") * (this.klass.move ?? 1) * (1 + (this.cm.move ?? 0)) * dt) / 1000;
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
    this.hunger = clamp(this.hunger - dt * HUNGER_PER_MS * sleepFactor * this.mul("hunger") * (this.has("stomach") ? 0.8 : 1) * (this.bag === "provisions" ? 0.7 : 1));
    if (this.sleeping) {
      const bedB = this.bed !== null ? this.colony.building(this.bed) : undefined;
      const comfort = bedB ? 1 + comfortOf(bedB) : 1;
      this.energy = clamp(this.energy + dt * (this.bed !== null ? SLEEP_BED_PER_MS : SLEEP_GROUND_PER_MS) * (this.has("sleeper") ? 1.3 : 1) * comfort);
    } else {
      this.energy = clamp(this.energy - dt * ENERGY_PER_MS * this.mul("energy") * (this.has("tireless") ? 0.75 : 1) * (1 - Math.min(0.5, this.cm.energy ?? 0)));
    }
    if (this.hunger <= 0) this.health = Math.max(this.down ? -this.maxHealth * 0.5 : 0, this.health - dt * HEALTH_DRAIN_PER_MS);
    else if (this.hunger > 50) this.heal(dt * HEALTH_REGEN_PER_MS * (this.has("tireless") ? 2 : 1) * (this.colony.has("medicine") ? 1.5 : 1));

    if (this.down && this.health <= -this.maxHealth * 0.5) return this.die("faim");
    if (this.health <= 0 && !this.down) return this.fall("faim");
    if (this.energy <= 0 && !this.sleeping) {
      // Effondrement : il s'endort sur place
      if (this.current && this.current.kind !== "eat" && this.current.kind !== "sleep") this.queue.unshift(this.current);
      this.current = { kind: "sleep", auto: true };
      this.releaseBed();
      this.resetMotion();
      this.startSleep();
      this.colony.notice(`collapse-${this.id}`, `${this.name} s'effondre de fatigue`);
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
  /** Couche où se déroule un ordre : récolter, creuser, aller quelque part peuvent viser le sous-sol ; le reste se fait en surface. */
  private orderZ(o: Order) {
    if (o.kind === "attack") return this.colony.wolf(o.wolf)?.z ?? this.z; // la bête peut être sous terre
    return o.kind === "move" || o.kind === "harvest" || o.kind === "dig" ? o.z ?? 0 : 0;
  }

  private begin(o: Order): boolean {
    const c = this.colony;
    const w = c.layer(this.z);
    this.current = o;
    this.resetMotion();
    const fail = () => {
      this.current = null;
      return false;
    };
    const go = (goal: (p: Point) => boolean) => {
      const p = findPath(this.tile, goal, (q) => w.isWalkable(q), w.canStep);
      if (!p) return false;
      this.path = p;
      return true;
    };

    // L'ordre est sur l'autre couche : on rejoint une entrée (mine ou grotte), on la franchit, puis on reprend
    const targetZ = this.orderZ(o);
    if (targetZ !== this.z) {
      let exits = c.entrances();
      if (!exits.length) {
        if (!("auto" in o && o.auto)) c.toast("Il faut une entrée de mine ou de grotte pour descendre");
        return fail();
      }
      // Seulement les entrées d'où la cible est atteignable de l'autre côté (les grottes ne sont pas toutes reliées)
      const dest = c.layer(targetZ);
      const goal = o.kind === "move" ? (p: Point) => p.x === o.to.x && p.y === o.to.y : o.kind === "harvest" || o.kind === "dig" ? adjacentTo(o.at.x, o.at.y) : null;
      if (goal) exits = exits.filter((e) => findPath(e, goal, (q) => dest.isWalkable(q), dest.canStep) !== null);
      if (!exits.length) {
        if (!("auto" in o && o.auto)) c.toast("Inaccessible depuis les entrées : creuse une galerie");
        return fail();
      }
      if (!go((p) => exits.some((e) => e.x === p.x && e.y === p.y))) {
        if (!("auto" in o && o.auto)) c.toast("Chemin bloqué jusqu'à l'entrée : dégage un passage (arbres, rochers)");
        return fail();
      }
      this.phase = "travel";
      this.action = {
        ms: 600,
        left: 600,
        run: () => {
          this.z = targetZ;
          this.queue.unshift(o);
          c.emit("villager:layer", this);
        },
      };
      return true;
    }

    switch (o.kind) {
      case "move":
        if (go((p) => p.x === o.to.x && p.y === o.to.y)) return true;
        if (!o.auto && this.recruited) c.toast(`${this.name} ne peut pas aller là (eau, falaise, hors de portée…)`);
        return fail();

      case "harvest": {
        const obj = w.objectAt(o.at);
        if (!isHarvestable(obj)) return fail();
        const base = HARVEST[obj!.type];
        const skill = skillOfItem(base.item) as SkillId;
        const m = this.cm;
        const classBonus = Math.random() < (m.yield ?? 0) ? 1 : 0; // chance de +1 (talents de métier)
        const classSpeed = 1 + ((m[skill as "wood" | "stone" | "food"] ?? 0) as number);
        const techSpeed = c.has("iron_tools") ? 1.2 : 1;
        const h = { ...base, n: base.n + (this.has("abundance") ? 1 : 0) + classBonus, ms: base.ms / (this.skillMul(skill) * (this.has("quick") ? 1.15 : 1) * classSpeed * techSpeed * (1 + (this.cm.harvest ?? 0))) };
        // La nuit, avec un sac bien rempli, on passe d'abord au stock (moins de pertes si un loup frappe)
        const used = this.inv.slots.filter((x) => x).length;
        if (c.clock.isNight() && used >= 4 && c.stock.acceptsAny([h.item]) && c.nearestStorage(this.tile) && !o.deposited) {
          this.queue.unshift({ ...o, deposited: true });
          return this.begin({ kind: "deposit" });
        }
        if (!this.inv.canAdd(h.item, h.n)) {
          // Inventaire plein : d'abord déposer, puis revenir
          if (!c.nearestStorage(this.tile) || c.stock.freeFor(h.item) <= 0) {
            c.notice(`full-inv-${this.id}`, `${this.name} : inventaire plein et entrepôts pleins`);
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
              c.emit("sfx", h.item === "wood" ? "chop" : h.item === "food" ? "pickup" : "stone", o.at, this.z);
              // Savoir-faire : sous-produits (résine, gemmes, mana, herbes) ; ce qui ne rentre pas va au stock
              for (const [it, n] of Object.entries(byproducts(this, obj!.type, this.z))) {
                const left = this.inv.add(it as Item, n!);
                if (left) c.stock.add({ [it]: left });
              }
              c.harvest(o.at, this.z);
              this.gainXp(skill, 10, h.item === "gold" ? 3 : h.item === "iron" ? 2 : 1);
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
        const found = c.building(o.site);
        const open = (x: typeof found) => !!x && (!x.built || !!x.upgrading); // chantier ou étage en cours
        if (!found || !open(found)) return fail();
        const b = found;
        const need = remaining(b);
        const name = buildingName(b);
        const unreachable = () => {
          if (!("auto" in o && o.auto)) c.toast(`${name} : chantier inaccessible (falaise, forêt…)`);
          this.badTargets.set(`b${b.id}`, this.elapsed + 30000);
          return fail();
        };
        if (o.deliverOnly && bagIsEmpty(this.inv.subset(need))) return fail(); // porteur : rien (plus) à livrer
        if (bagIsEmpty(need)) {
          this.phase = "work";
          if (!go(adjacentTo(b.x, b.y, b.w, b.h))) return unreachable();
          const ms = (BLUEPRINTS[b.type].workMs * (b.upgrading ? 0.7 : 1)) / (this.skillMul("build") * (this.has("handy") ? 1.3 : 1) * (this.klass.build ?? 1) * (1 + (this.cm.build ?? 0)));
          this.action = {
            ms,
            left: ms,
            wobble: true,
            run: () => {
              if (!open(b) || c.building(b.id) !== b) return; // chantier terminé ou annulé entre-temps
              if (!adjacentTo(b.x, b.y, b.w, b.h)(this.tile)) return void this.queue.unshift(o); // déplacé : on y retourne
              if (!bagIsEmpty(remaining(b))) return void this.queue.unshift(o); // annulé puis relancé : il manque de nouveau des matériaux
              c.completeBuilding(b, this.has("thrifty"));
              this.gainXp("build", 30);
            },
          };
          return true;
        }
        const carried = this.inv.subset(need);
        if (!bagIsEmpty(carried)) {
          this.phase = "deliver";
          if (!go(adjacentTo(b.x, b.y, b.w, b.h))) return unreachable();
          this.action = {
            ms: 400,
            left: 400,
            run: () => {
              // Chantier annulé : on garde les matériaux (ils retourneront au stock)
              if (c.building(b.id) !== b || !open(b)) return;
              // Chantier déplacé pendant le trajet : on y retourne
              if (!adjacentTo(b.x, b.y, b.w, b.h)(this.tile)) return void this.queue.unshift(o);
              for (const i of ITEM_LIST) {
                const n = this.inv.remove(i, Math.min(carried[i] ?? 0, remaining(b)[i] ?? 0));
                if (n > 0) b.delivered[i] = (b.delivered[i] ?? 0) + n;
              }
              c.emit("building:changed", b);
              if (!o.deliverOnly) this.queue.unshift(o); // on continue le chantier (un porteur, lui, retourne à son travail)
            },
          };
          return true;
        }
        if (findPath(this.tile, adjacentTo(b.x, b.y, b.w, b.h), (q) => w.isWalkable(q), w.canStep) === null) return unreachable();
        const s = c.nearestStorage(this.tile);
        const toFetch = c.stillNeeded(b, this);
        if (bagIsEmpty(toFetch)) {
          // Les autres apportent déjà tout : on attend qu'ils livrent, puis on aidera à construire
          this.action = { ms: 1500, left: 1500, run: () => void this.queue.unshift(o) };
          return true;
        }
        if (!s || bagIsEmpty(c.stock.subset(toFetch))) {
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
            if (c.building(b.id) !== b || !open(b)) return; // chantier annulé pendant le trajet
            const taken = c.stock.take(c.stock.subset(c.stillNeeded(b, this)));
            c.stock.add(this.inv.addBag(taken));
            this.queue.unshift(o);
          },
        };
        return true;
      }

      case "eat": {
        if (this.inv.count("food") + this.inv.count("meal") > 0) {
          this.action = { ms: 1200, left: 1200, run: () => this.eat("inv") };
          return true;
        }
        const s = c.nearestStorage(this.tile);
        if (c.stock.items.food + c.stock.items.meal > 0 && s) {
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
        if (!this.weapon && wf.kind !== "deer") {
          if (!o.auto) c.toast(`${this.name} n'a pas d'arme : impossible d'affronter cette bête`);
          return fail();
        }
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

      case "dig": {
        if (w.terrain[o.at.y]?.[o.at.x] !== "mountain") return fail();
        if (!this.inv.canAdd("stone", 3)) {
          if (!c.nearestStorage(this.tile) || c.stock.freeFor("stone") <= 0) {
            c.notice(`full-inv-${this.id}`, `${this.name} : sac plein et plus de place pour la pierre au stock`);
            return fail();
          }
          this.queue.unshift(o);
          return this.begin({ kind: "deposit" });
        }
        if (!go(adjacentTo(o.at.x, o.at.y))) return fail();
        const ms = 3200 / (this.skillMul("stone") * (1 + (this.cm.stone ?? 0)) * (c.has("iron_tools") ? 1.2 : 1));
        this.action = {
          ms,
          left: ms,
          wobble: true,
          run: () => {
            if (c.dig(o.at, w.heightAt(this.tile), this.z)) {
              c.emit("sfx", "stone", o.at, this.z);
              this.inv.add("stone", 3);
              // Sous terre, une galerie révèle parfois du fer
              if (this.z === 1 && Math.random() < 0.2) this.inv.add("iron", 1);
              // Savoir-faire du mineur : gemmes (et mana sous terre) aussi en creusant
              for (const [it, n] of Object.entries(byproducts(this, this.z === 1 ? "iron" : "rock", this.z))) {
                const left = this.inv.add(it as Item, n!);
                if (left) c.stock.add({ [it]: left });
              }
              this.gainXp("stone", 12);
            }
          },
        };
        return true;
      }

      case "fight": {
        const npc = c.villagerById(o.target);
        if (!npc || npc.recruited || npc.dead || npc.z !== this.z) return fail();
        if (!c.isHostile(npc)) {
          npc.aggro = true;
          c.factionEvent(npc.hamletId, FACTION_EVENTS.attack, `Tu as attaqué ${npc.name}`);
        }
        if (!go(adjacentTo(npc.tile.x, npc.tile.y))) return fail();
        this.path = this.path.slice(0, 3);
        this.action = { ms: 100, left: 100, run: () => void (c.villagerById(o.target) && this.queue.unshift(o)) };
        return true;
      }

      case "work": {
        const xpJob = (job: JobId, n: number) => (this.job === job || this.job2 === job ? this.gainXpInJob(job, n) : this.gainXp("build", Math.round(n / 3)));
        const bonus = () => (Math.random() < (this.cm.yield ?? 0) ? 1 : 0);
        if (o.what === "plant") {
          const at = o.at!;
          if (!w.isWalkable(at)) return fail();
          if (!go(adjacentTo(at.x, at.y))) return fail();
          const ms = 4000 / (1 + (this.cm.grow ?? 0));
          this.action = { ms, left: ms, wobble: true, run: () => {
            if (!w.isWalkable(at) || c.occupied(at)) return;
            c.plantTree(at);
            xpJob("druid", 10);
          } };
          return true;
        }
        const b = c.building(o.site);
        if (!b || !b.built) return fail();
        if (!go(adjacentTo(b.x, b.y, b.w, b.h))) return fail();
        let ms = 3000;
        let run: () => void = () => {};
        if (o.what === "tend") {
          ms = 2500 / (1 + (this.cm.farm ?? 0));
          run = () => {
            c.stock.add({ food: Math.round(2 * (1 + (this.cm.farm ?? 0))) + bonus() });
            b.tendedAt = c.clock.minutes;
            xpJob("farmer", 12);
          };
        } else if (o.what === "cook") {
          ms = 3000 / (1 + (this.cm.cook ?? 0));
          run = () => {
            if (c.stock.items.food < 2) return;
            c.stock.take({ food: 2 });
            c.stock.add({ meal: 1 + bonus() });
            xpJob("cook", 8);
          };
        } else if (o.what === "smith") {
          const t = c.craftQueue[0];
          if (!t) return fail();
          ms = craftMs(t) / (1 + (this.cm.smith ?? 0));
          run = () => {
            const cost = craftCost(t);
            if (c.craftQueue[0] !== t || !c.spend(cost)) return;
            if (cost.iron && bonus()) c.stock.add({ iron: 1 }); // talent : économise du fer
            c.craftQueue.shift();
            if (isGear(t)) c.addGear(t);
            else c.tools[t]++;
            c.toast(`Forgé : ${craftName(t)}`);
            xpJob("smith", 20);
          };
        } else if (o.what === "mend") {
          ms = 3000 / (1 + (this.cm.smith ?? 0));
          run = () => {
            const x = c.villagerById(o.who ?? -1);
            if (!x) return;
            for (const part of ["weapon", "armor"] as const) {
              const wear = part === "weapon" ? x.weaponWear : x.armorWear;
              if (!(part === "weapon" ? x.weapon : x.armor) || wear >= 60 || !c.spend(Villager.mendCost(x, part))) continue;
              if (part === "weapon") x.weaponWear = 100;
              else x.armorWear = 100;
            }
            xpJob("smith", 8);
          };
        } else if (o.what === "brew") {
          ms = 4000;
          run = () => {
            if (!c.spend({ herb: 2 })) return;
            c.stock.add({ potion: 1 + bonus() });
            xpJob("gatherer", 8);
          };
        } else if (o.what === "saw" || o.what === "cut") {
          const raw = o.what === "saw" ? "wood" : "stone";
          const out = o.what === "saw" ? "plank" : "block";
          ms = 3500 / (1 + (this.cm[raw] ?? 0));
          run = () => {
            if (c.stock.items[raw] < 3) return;
            c.stock.take({ [raw]: 3 });
            c.stock.add({ [out]: 1 + bonus() });
            this.gainXp(raw, 6);
          };
        } else if (o.what === "study") {
          if (!c.research) return fail();
          ms = 3000;
          run = () => {
            if (c.research) c.research.left -= 3000 * 1.5 * (1 + (this.cm.research ?? 0));
            xpJob("scholar", 6);
          };
        }
        this.phase = "work";
        this.action = { ms, left: ms, wobble: true, run };
        return true;
      }

      case "repair": {
        const b = c.building(o.site);
        if (!b || !b.built || b.hp === undefined || b.hp >= maxHp(b)) return fail();
        const cost = repairCost(b);
        if (!c.canAfford(cost)) {
          if (!o.auto) c.toast(`Réparation : il manque ${bagToString(c.missingAll(cost))}`);
          return fail();
        }
        if (!go(adjacentTo(b.x, b.y, b.w, b.h))) return fail();
        this.phase = "work";
        this.action = {
          ms: 2500,
          left: 2500,
          wobble: true,
          run: () => {
            if (c.building(b.id) !== b || !c.spend(cost)) return;
            b.hp = maxHp(b);
            c.emit("building:changed", b);
            this.gainXp("build", 8);
          },
        };
        return true;
      }

      case "raid": {
        const den = c.den(o.den);
        if (!this.weapon) {
          c.toast(`${this.name} n'a pas d'arme : une tanière ne se détruit pas à mains nues`);
          return fail();
        }
        if (!den) return fail();
        if (!go(adjacentTo(den.x, den.y))) {
          c.toast(`${this.name} ne trouve pas de chemin jusqu'à la tanière`);
          return fail();
        }
        this.action = {
          ms: 6000,
          left: 6000,
          wobble: true,
          run: () => {
            // Tant que ses gardiens vivent, la tanière tient : on combat d'abord
            if (c.wolves.some((w) => w.guard && !w.dead && Math.abs(w.tile.x - den.x) + Math.abs(w.tile.y - den.y) <= 8)) return void this.queue.unshift(o);
            if (c.den(o.den)) {
              c.destroyDen(o.den);
              this.gainXp("combat", 40, 2);
            }
          },
        };
        return true;
      }

      case "visit": {
        const st = c.sites.find((x) => x.id === o.site);
        if (!st) return fail();
        if (!go(adjacentTo(st.x, st.y))) {
          c.toast(`${this.name} ne trouve pas de chemin jusque-là`);
          return fail();
        }
        this.action = { ms: 2000, left: 2000, wobble: true, run: () => c.useSite(st, this) };
        return true;
      }

      case "talk": {
        const npc = c.villagerById(o.npc);
        if (!npc || npc.recruited) return fail();
        if (!go(adjacentTo(npc.tile.x, npc.tile.y))) {
          {
            const dropped = this.queue.filter((q) => q.kind === "talk" && q.npc === o.npc).length;
            this.queue = this.queue.filter((q) => !(q.kind === "talk" && q.npc === o.npc));
            c.toast(`${this.name} ne trouve pas de chemin jusqu'à ${npc.name}${dropped ? ` (${dropped + 1} ordres annulés)` : ""}`);
          }
          return fail();
        }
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
        // On vide son sac au stock avant d'aller dormir
        if (!o.emptied && !this.inv.isEmpty() && c.stock.acceptsAny(this.inv.slots.filter((x) => x).map((x) => x!.item)) && c.nearestStorage(this.tile)) {
          this.queue.unshift({ ...o, emptied: true });
          if (this.begin({ kind: "deposit" })) return true;
          this.queue.shift();
        }
        const hut = c.freeBed(this.tile);
        if (hut && go(adjacentTo(hut.x, hut.y, hut.w, hut.h))) {
          hut.sleepers = [...(hut.sleepers ?? []), this.id];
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

  /** Mange : les repas d'abord (plus nourrissants), puis la nourriture brute. */
  private eat(from: "inv" | "stock") {
    let need = 95 - this.hunger;
    const meals = from === "inv" ? this.inv.remove("meal", Math.max(1, Math.ceil(need / MEAL_VALUE))) : this.colony.stock.take({ meal: Math.max(1, Math.ceil(need / MEAL_VALUE)) }).meal ?? 0;
    this.hunger = clamp(this.hunger + meals * MEAL_VALUE);
    need = 95 - this.hunger;
    if (need > 5) {
      const want = Math.max(1, Math.ceil(need / FOOD_VALUE));
      const n = from === "inv" ? this.inv.remove("food", want) : this.colony.stock.take({ food: want }).food ?? 0;
      this.hunger = clamp(this.hunger + n * FOOD_VALUE);
    }
  }

  private startSleep() {
    this.sleeping = true;
    if (!this.sprite) return;
    if (this.bed !== null) this.sprite.setVisible(false);
    else this.sprite.angle = 90;
  }

  wake() {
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
    if (done && "auto" in done && done.auto && done.kind !== "move" && this.traits.includes("lazy") && Math.random() < 0.35) {
      this.restLeft = 15000;
    }
    this.current = null;
    this.releaseBed();
    this.resetMotion();
    if (done) this.colony.emit("order:end", this, done);
  }

  /** Dégâts (morsure…). Réveille un dormeur à la belle étoile. */
  /** Coup porté par un personnage. Un PNJ frappé devient hostile ; sa faction s'en souvient. */
  hurtBy(n: number, by: Villager) {
    if (this.dead) return;
    if (this.recruited) return this.hurt(n, "combat", by.name);
    if (!this.colony.isHostile(this) && by.recruited) {
      this.aggro = true;
      this.colony.factionEvent(this.hamletId, FACTION_EVENTS.attack, `Tu as attaqué ${this.name}`);
    }
    this.health = Math.max(0, this.health - n);
    if (this.sprite) {
      this.sprite.setTint(0xff7070);
      this.sprite.scene.time.delayedCall(150, () => this.sprite?.clearTint());
    }
    if (this.health <= 0) this.colony.killNpc(this, by.recruited ? by : undefined);
  }

  /** PNJ hostile : attaque les personnages du joueur à vue ; un pillard vient voler le stock. */
  private hunt(dt: number) {
    const c = this.colony;
    const sight = this.raider ? 6 : 8;
    let target: Villager | null = null;
    let bd = sight + 1;
    for (const v of c.villagers) {
      if (!v.recruited || v.dead || v.sheltered || v.z !== this.z) continue;
      const d = Math.abs(v.tile.x - this.tile.x) + Math.abs(v.tile.y - this.tile.y);
      if (d < bd) {
        bd = d;
        target = v;
      }
    }
    const range = this.weapon ? WEAPONS[this.weapon].range : 1;
    if (target && bd <= range) {
      this.path = [];
      this.fightCd -= dt;
      if (this.sprite) this.sprite.setFlipX(target.tile.x < this.tile.x);
      if (this.fightCd <= 0) {
        this.fightCd = PUNCH_MS * 1.2;
        if (range > 1) c.emit("fx", { kind: "arrow", from: this.tile, to: target.tile, z: this.z });
        target.hurt(Math.round((this.weapon ? WEAPONS[this.weapon].dmg : PUNCH * 0.5) * 0.9 * (this.klass.damage ?? 1)), "combat", this.name);
      }
      return;
    }
    if (this.raider && !this.fleeing) {
      const s = c.nearestStorage(this.tile);
      if (s && adjacentTo(s.x, s.y, s.w, s.h)(this.tile)) {
        c.raidSteal(this);
        this.fleeing = true;
        this.path = [];
      }
    }
    // Pillard en fuite : atteint le bord de la carte et disparaît avec son butin
    const W = c.world.terrain[0].length;
    const H = c.world.terrain.length;
    if (this.fleeing && (this.tile.x <= 0 || this.tile.y <= 0 || this.tile.x >= W - 1 || this.tile.y >= H - 1)) {
      c.villagers = c.villagers.filter((x) => x !== this);
      c.emit("villager:left", this);
      return;
    }
    // Un rempart à abattre ?
    const wall = this.breachId !== null ? c.building(this.breachId) : undefined;
    if (wall && adjacentTo(wall.x, wall.y, wall.w, wall.h)(this.tile)) {
      this.path = [];
      this.fightCd -= dt;
      if (this.sprite) this.sprite.angle = Math.sin(this.fightCd / 60) * 10;
      if (this.fightCd <= 0) {
        this.fightCd = PUNCH_MS * 1.2;
        c.damageBuilding(wall, 8);
      }
      return;
    }
    if (this.sprite) this.sprite.angle = 0;
    this.huntCd -= dt;
    if (this.huntCd <= 0 || this.path.length === 0) {
      this.huntCd = 700;
      this.breachId = null;
      const walk = (q: Point) => c.enemyWalkable(q);
      let goal: ((p: Point) => boolean) | null = null;
      if (target) goal = adjacentTo(target.tile.x, target.tile.y);
      else if (this.fleeing) goal = (p) => p.x <= 0 || p.y <= 0 || p.x >= W - 1 || p.y >= H - 1;
      else if (this.raider) {
        const s = c.nearestStorage(this.tile);
        if (s) goal = adjacentTo(s.x, s.y, s.w, s.h);
      }
      if (goal) {
        const p = findPath(this.tile, goal, walk, c.world.canStep);
        if (p) this.path = p.slice(0, 12);
        else if (this.raider) {
          // Bloqué par les remparts : on abat le premier qui barre le chemin
          const through = findPath(this.tile, goal, c.raidPassable, c.world.canStep);
          const block = through?.map((q) => c.wallAt(q)).find((b) => !!b);
          if (block) {
            this.breachId = block.id;
            this.path = findPath(this.tile, adjacentTo(block.x, block.y, block.w, block.h), walk, c.world.canStep)?.slice(0, 12) ?? [];
          }
        }
      } else if (!this.raider) {
        this.wander(dt);
        return;
      }
    }
    if (this.path.length > 0) this.walk(dt);
  }

  hurt(n: number, cause: "faim" | "loup" | "araignée" | "combat" | "bête", by?: string) {
    if (this.dead) return;
    const armor = (this.has("thickskin") ? 0.7 : 1) * (this.cls === "warrior" ? 0.85 : 1) * (1 - (this.armor ? ARMORS[this.armor].armor : 0)) * (this.ward ? 0.85 : 1) * (1 - Math.min(0.6, this.cm.armor ?? 0));
    if (this.armor && this.recruited && cause !== "faim") {
      this.armorWear -= 0.8;
      if (this.armorWear <= 0) {
        this.colony.toast(`${this.name} : ${ARMORS[this.armor].name} hors d'usage !`);
        this.armor = null;
        this.ward = false;
        this.armorWear = 100;
        this.colony.distributeGear();
      }
    }
    // À terre, on peut encore être achevé : en dessous de −50 %, c'est la mort (définitive)
    this.health = Math.max(this.down ? -this.maxHealth * 0.5 : 0, this.health - n * armor);
    if (this.sleeping && this.bed === null) {
      this.wake();
      this.energy = Math.max(this.energy, 10); // sursaut d'adrénaline : de quoi se défendre sans se rendormir aussitôt
    }
    if (this.sprite) {
      this.sprite.setTint(0xff7070);
      this.sprite.scene.time.delayedCall(150, () => this.sprite?.clearTint());
    }
    // Gravement blessé : une potion de soin du village (une toutes les 30 s de jeu)
    if (this.recruited && this.health < this.maxHealth * 0.35 && this.elapsed - this.potionAt > 30000 && this.colony.spend({ potion: 1 })) {
      this.potionAt = this.elapsed;
      this.heal(this.maxHealth * 0.5);
      this.colony.toast(`${this.name} boit une potion de soin`);
      this.colony.emit("sfx", "potion", this.tile, this.z);
    }
    if (!this.recruited) {
      if (this.health <= 0) this.die(cause, by);
    } else if (this.down && this.health <= -this.maxHealth * 0.5) this.die(cause, by);
    else if (!this.down && this.health <= 0) this.fall(cause, by);
  }

  /** Tomber inconscient (comme dans Kenshi) : ses compagnons ont un peu de temps pour le sauver. */
  private fall(cause: "faim" | "loup" | "araignée" | "combat" | "bête", by?: string) {
    this.down = true;
    this.downLeft = MS_PER_GAME_HOUR;
    this.fighting = false;
    this.clear();
    this.releaseBed();
    if (this.sprite) this.sprite.angle = 90;
    const how = cause === "faim" ? "s'effondre, affamé" : `est à terre${by ? `, frappé par ${by}` : cause === "loup" ? ", mordu par un loup" : ""}`;
    this.colony.toast(`⚠ ${this.name} ${how} ! Soignez-le ou éloignez les ennemis, sinon il mourra`);
  }

  private getUp() {
    this.down = false;
    this.health = Math.max(this.health, this.maxHealth * 0.1);
    this.graceLeft = MS_PER_GAME_HOUR / 2;
    if (this.sprite) this.sprite.angle = 0;
    this.colony.toast(`${this.name} reprend connaissance`);
  }

  private die(cause: "faim" | "loup" | "araignée" | "combat" | "bête" = "faim", by?: string) {
    this.fighting = false;
    this.clear();
    if (!this.recruited) {
      // (inconnus : géré par la colonie)
      this.dead = true;
      return;
    }
    // Mort définitive : son sac tombe (les compagnons en récupèrent la moitié), son équipement retourne à la réserve
    const bag = this.inv.takeAll();
    const half: Bag = {};
    for (const [i, n] of Object.entries(bag)) if (n) half[i as Item] = Math.floor(n / 2);
    this.colony.stock.add(half);
    this.inv.clear();
    for (const part of ["weapon", "armor", "bag", "trinket"] as const) this.colony.stow(this, part);
    this.down = false;
    this.dead = true;
    const how = cause === "loup" ? "tué par un loup" : cause === "araignée" ? "tué par une araignée géante" : cause === "bête" ? `tué par ${by ?? "une bête"}` : cause === "combat" ? `tué par ${by ?? "un ennemi"}` : "mort de faim";
    this.colony.buryVillager(this, how);
  }


}

