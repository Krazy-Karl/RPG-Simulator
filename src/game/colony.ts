import Phaser from "phaser";
import { MAP_H, MAP_W, type MapSize } from "../config";
import { BLUEPRINTS, UPGRADES, bedsOf, type Building, type BuildingType, canAddFloor, comfortOf, countFurniture, floorCost, floorsOf, FURNITURE, type FurnitureId, furnitureOf, isHouse, remaining } from "./buildings";
import { GameClock } from "./clock";
import { type Bag, bagIsEmpty, bagToString, type Caps, type Item, ITEM_LIST, ITEMS, Stock } from "./items";
import { findPath, type Point } from "./pathfinding";
import { MS_PER_GAME_HOUR, Villager, type VillagerSave } from "./Villager";
import { type Beast, Wolf } from "./Wolf";
import { SKINS } from "./appearance";
import type { ClassId } from "./classes";
import { type Den, Evolution, type Hamlet } from "./evolution";
import { type TechId, TECHS, TIERS } from "./tech";
import { BANDITS, FACTION_EVENTS, RELATION, relationLabel } from "./factions";
import { CLASS_GEAR, JOB_LIST, JOB_PAIRS, type JobId, JOBS, type ToolId, TOOL_LIST, TOOLS } from "./jobs";
import { Council, type LeaderRole } from "./leaders";
import { Fog } from "./fog";
import { LORE, type LoreId } from "./lore";
import { type PeopleId, PEOPLES, type ScenarioId, SCENARIOS, unlockPeople } from "./peoples";
import { buyPrice, freshMarket, GEAR_VALUE, sellPrice, VALUE } from "./economy";
import { isWeapon, weaponAffinity, BAGS, type BagId, type Enchant, type TrinketId, TRINKETS, ARMORS, craftName, emptyArmory, type GearId, gearInfo, isGear, WEAPONS, type ArmorId, type WeaponId } from "./gear";
import { CLASS_LIST, CLASSES } from "./classes";
const CLASSES_NAME: Record<string, string> = Object.fromEntries(Object.entries(CLASSES).map(([k, v]) => [k, v.name]));
import { NAMES, rollTraits, TRAITS } from "./traits";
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
  evolution?: number;
  evoTimer?: number;
  treeCap?: number;
  hamlets?: Hamlet[];
  dens?: Den[];
  techs?: TechId[];
  research?: { id: TechId; left: number } | null;
  tier?: number;
  dug?: { x: number; y: number; h: number; z?: number }[];
  underObjects?: WorldObject[];
  nextRaidDay?: number;
  tools?: Partial<Record<ToolId, number>>;
  craftQueue?: (ToolId | GearId)[];
  armory?: Partial<Record<GearId, number>>;
  spareState?: Partial<Record<GearId, { wear: number; enchant?: Enchant | null; ward?: boolean }>>;
  leaders?: Partial<Record<LeaderRole, number>>;
  explored?: string;
  sites?: Site[];
  coins?: number;
  graves?: { name: string; x: number; y: number; day: number; how: string }[];
  blessUntil?: number;
  werewolfNight?: number;
  trollTimer?: number;
  mapW?: number;
  mapH?: number;
  beasts?: { id: number; kind: Beast; x: number; y: number; z: number; hp: number }[];
}

/** Lieux mi-fantastiques à explorer : ruines (butin), autels (bénédiction), cercles de pierres (pleine lune). */
export interface Site {
  id: number;
  x: number;
  y: number;
  kind: "ruin" | "shrine" | "stones";
  looted?: boolean;
  lastUse?: number;
  seen?: boolean;
}
export const SITE_NAMES: Record<Site["kind"], string> = { ruin: "Ruines anciennes", shrine: "Autel oublié", stones: "Cercle de pierres" };

export interface NewGameOptions {
  evolution: number;
  heroName?: string;
  heroJob2?: JobId | null;
  heroRace?: PeopleId;
  heroGender?: "h" | "f";
  heroSkin?: number;
  scenario?: ScenarioId;
  companions?: PeopleId[];
  mapSize?: MapSize;
  /** Classe du héros (« commoner » = aucune). */
  heroClass: ClassId;
  /** Métier du héros (ou aucun). */
  heroJob?: JobId | null;
  /** Spécialité principale du héros. */
  heroMain?: "class" | "job";
}

/**
 * L'état complet d'une partie : monde, horloge, stock, bâtiments, personnages.
 * Émet des événements pour que l'affichage suive :
 * object:removed, object:changed, building:added, building:changed, order:end, toast.
 */
export class Colony extends Phaser.Events.EventEmitter {
  world: World;
  /** Sous-sol (accessible par les entrées de mine). */
  under: World;
  clock = new GameClock();
  stock: Stock;
  buildings: Building[] = [];
  villagers: Villager[] = [];
  wolves: Wolf[] = [];
  private nextId = 1;
  /** Pas de nouvelle tanière avant ce jour (après en avoir détruit une). */
  denCooldownDay = 0;
  /** Messages « une fois par jour » déjà affichés. */
  private notices = new Map<string, number>();
  /** Nombre de pillards du dernier raid (le butin total est partagé entre eux). */
  raidSize = 3;
  private wolfTimer = 0;
  /** Vitesse d'évolution du monde sans le joueur (0 = figé). */
  evolution = 1;
  evo = new Evolution(this);
  hamlets: Hamlet[] = [];
  dens: Den[] = [];
  /** Nombre d'arbres maximal que la repousse naturelle peut atteindre. */
  treeCap = 0;
  /** Rang du village (0 Campement, 1 Village, 2 Bourg, 3 Ville). */
  tier = 0;
  techs: TechId[] = [];
  research: { id: TechId; left: number } | null = null;
  private fieldTimer = 0;
  /** Cases de montagne creusées (le terrain est régénéré depuis la graine au chargement). */
  dug: { x: number; y: number; h: number; z?: number }[] = [];
  private spiderTimer = 0;
  /** Outils fabriqués (au village) et commandes en attente à la forge. */
  tools: Record<ToolId, number> = Object.fromEntries(TOOL_LIST.map((t) => [t, 0])) as Record<ToolId, number>;
  craftQueue: (ToolId | GearId)[] = [];
  /** Équipement en réserve (non porté). */
  armory: Record<GearId, number> = emptyArmory();
  /** Leaders nommés à l'hôtel de ville. */
  council = new Council(this);
  /** Pièces d'or du village (ne prennent pas de place au stock). */
  coins = 0;
  /** Tombes des villageois morts. */
  graves: { name: string; x: number; y: number; day: number; how: string }[] = [];
  /** Lieux à explorer. */
  sites: Site[] = [];
  /** Bénédiction de l'autel : XP ×1,5 jusqu'à cette minute de jeu. */
  blessUntil = 0;
  /** Brouillard de guerre (surface). */
  fog = new Fog(this);
  /** Jour du prochain raid de pillards. */
  nextRaidDay = 5;
  private raidHour = 14;
  private lastDay = 0;
  private towerCd = new Map<number, number>();
  /** Jour auquel le prochain inconnu apparaîtra. */
  nextStrangerDay = 0;
  private emptyBushes = new Set<string>();

  constructor(readonly seed: number, save?: ColonySave, opts: NewGameOptions = { evolution: 1, heroClass: "warrior" }) {
    super();
    this.world = new World(seed);
    this.under = new World(seed + 31, "under");
    for (const cv of this.world.caves) this.under.carve(cv, 2);
    this.stock = new Stock(() => {
      const caps: Caps = { general: 0, wood: 0, stone: 0, food: 0, goods: 0 };
      for (const b of this.buildings) {
        if (!b.built || b.owner !== undefined) continue;
        caps[BLUEPRINTS[b.type].storeKind ?? "general"] += b.storage;
        caps.general += countFurniture(b, "chest") * 40;
      }
      return caps;
    });

    if (save) {
      this.clock.minutes = save.minutes;
      this.world.objects = new Map(save.objects.map((o) => [key(o), o]));
      for (const o of save.objects) if (o.type === "bush" && !o.berries) this.emptyBushes.add(key(o));
      for (const b of save.buildings) {
        if (b.hp === undefined && BLUEPRINTS[b.type].hp) b.hp = BLUEPRINTS[b.type].hp;
        this.buildings.push(b);
        if (!BLUEPRINTS[b.type].walkable) this.world.setBlocked(b.x, b.y, b.w, b.h, true);
        if (b.type === "stairs" && b.built) this.world.setRamp(b);
        b.occupant = null;
        b.sleepers = [];
        this.nextId = Math.max(this.nextId, b.id + 1);
      }
      Object.assign(this.stock.items, save.stock);
      // Les identifiants sont conservés (anciennes sauvegardes : on en attribue de nouveaux)
      for (const vs of save.villagers) if (vs.id !== undefined) this.nextId = Math.max(this.nextId, vs.id + 1);
      for (const vs of save.villagers) this.villagers.push(Villager.load(this, vs.id ?? this.nextId++, vs));
      if (!save.villagers[0]?.occupation) this.villagers[0].occupation = "wait";
      this.nextStrangerDay = save.nextStrangerDay ?? this.clock.day + 1;
      this.evolution = save.evolution ?? 1;
      this.evo.timer = save.evoTimer ?? 0;
      this.treeCap = save.treeCap ?? this.countTrees();
      this.hamlets = save.hamlets ?? [];
      this.dens = save.dens ?? [];
      this.techs = save.techs ?? [];
      this.research = save.research ?? null;
      this.tier = save.tier ?? 0;
      this.nextRaidDay = save.nextRaidDay ?? this.clock.day + 3;
      Object.assign(this.tools, save.tools ?? {});
      this.craftQueue = save.craftQueue ?? [];
      Object.assign(this.armory, save.armory ?? {});
      this.spareState = { ...(save.spareState ?? {}) };
      this.council.leaders = { ...(save.leaders ?? {}) };
      this.blessUntil = save.blessUntil ?? 0;
      this.graves = save.graves ?? [];
      this.coins = save.coins ?? 0;
      // Anciennes parties : les morts « en attente de retour » se relèvent
      for (const v of this.villagers) if (v.recruited && v.dead) {
        v.dead = false;
        v.health = v.maxHealth * 0.3;
      }
      this.werewolfNight = save.werewolfNight ?? -1;
      this.trollTimer = save.trollTimer ?? 0;
      if (save.sites) this.sites = save.sites;
      else this.placeSites();
      for (const st of this.sites) this.world.setBlocked(st.x, st.y, 1, 1, true);
      if (save.explored) this.fog.load(save.explored);
      else this.fog.reveal(this.world.spawn.x, this.world.spawn.y, 30); // anciennes parties : presque tout est connu
      // Parties d'avant la « mémoire » du brouillard : ce qui est dans la zone connue est considéré comme déjà vu
      for (const b of this.buildings) if (b.owner !== undefined && b.seen === undefined && this.fog.isExplored(b)) b.seen = true;
      for (const d of this.dens) if (d.seen === undefined && this.fog.isExplored(d)) d.seen = true;
      // Les bêtes restent où elles étaient (recharger ne vide plus la nuit de ses loups)
      for (const b of save.beasts ?? []) {
        const wolf = new Wolf(this, b.id, { x: b.x, y: b.y }, b.kind);
        wolf.z = b.z;
        wolf.hp = b.hp;
        this.wolves.push(wolf);
        this.nextId = Math.max(this.nextId, b.id + 1);
      }
      this.lastDay = this.clock.day; // pas de « jour qui passe » au chargement
      this.dug = save.dug ?? [];
      for (const b of this.buildings) if (b.type === "mine" && b.built) this.under.carve(b);
      for (const d of this.dug) this.layer(d.z ?? 0).dig(d, d.h);
      if (save.underObjects) this.under.objects = new Map(save.underObjects.map((o) => [key(o), o]));
      for (const d of this.dens) {
        this.world.setBlocked(d.x, d.y, 1, 1, true);
        this.nextId = Math.max(this.nextId, d.id + 1);
      }
      for (const h of this.hamlets) this.nextId = Math.max(this.nextId, h.id + 1);
      return;
    }

    const s = this.world.spawn;
    const starter = this.addBuilding("stock", s.x + 2, s.y - 1, true);
    starter.storage = 100;
    starter.starter = true;
    const sc = SCENARIOS[opts.scenario ?? "pioneers"];
    this.stock.add(sc.stock);
    this.coins = sc.coins;
    this.evolution = opts.evolution;
    this.treeCap = Math.round(this.countTrees() * 1.15);
    const hero = new Villager(this, this.nextId++, s, opts.heroName?.trim() || "Kael");
    hero.race = opts.heroRace ?? "human";
    hero.gender = opts.heroGender ?? "h";
    if (opts.heroSkin !== undefined) hero.skin = opts.heroSkin;
    hero.weapon = "club"; // on part avec un simple gourdin
    hero.cls = opts.heroClass;
    hero.job = opts.heroJob ?? null;
    hero.mainKind = opts.heroMain ?? (hero.cls === "commoner" && hero.job ? "job" : "class");
    if (hero.mainKind === "job" && !hero.hasClass && opts.heroJob2 && opts.heroJob2 !== hero.job) hero.job2 = opts.heroJob2;
    hero.health = hero.maxHealth;
    hero.occupation = "wait"; // le héros attend tes ordres ; les recrues travaillent seules
    this.villagers.push(hero);
    // Compagnons du scénario de départ
    const comps = opts.companions ?? [];
    for (let i = 0; i < sc.companions; i++) {
      const used = new Set(this.villagers.map((x) => x.name));
      const free = NAMES.filter((n) => !used.has(n));
      const v = new Villager(this, this.nextId++, this.world.nearestWalkable({ x: s.x + (i ? 1 : -1), y: s.y + 1 }), free[Math.floor(Math.random() * free.length)] ?? `Compagnon ${i + 1}`);
      v.recruited = true;
      v.race = comps[i] ?? "human";
      this.rollSpec(v);
      v.traits = rollTraits();
      v.skin = SKINS[1 + ((i * 5 + 2) % (SKINS.length - 1))];
      v.occupation = v.mainKind === "job" && v.job ? JOBS[v.job].occupation : "free";
      v.health = v.maxHealth * (sc.hurt ?? 1);
      this.villagers.push(v);
    }
    hero.health = hero.maxHealth * (sc.hurt ?? 1);
    if (sc.campfire) this.addBuilding("campfire", s.x - 2, s.y + 2, true);
    if (sc.raidDay) this.nextRaidDay = sc.raidDay;
    this.distributeGear();
    // Les villes existent déjà (1 sur une carte normale, 2 sur une grande)
    const big = this.world.terrain.length * this.world.terrain[0].length > 6000;
    for (let i = 0; i < (big ? 2 : 1); i++) this.evo.foundCity();
    for (const h of this.hamlets) h.rel = (h.rel ?? 0) + (sc.rel ?? 0);
    this.fog.reveal(s.x, s.y, 10); // on ne connaît que les environs du camp
    this.placeSites();
    for (const st of this.sites) this.world.setBlocked(st.x, st.y, 1, 1, true);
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
    for (const v of [...this.villagers]) v.update(dt);
    this.updateWolves(dt);
    this.updateFactions();
    this.evo.update(dt);
    this.updateVillage(dt);
    this.council.update(dt);
    this.fog.update(dt);
    this.updateVisitors();
    // Un inconnu ignoré trop longtemps finit par repartir
    for (const v of [...this.villagers]) {
      if (!v.recruited && v.hamletId === null && this.clock.day - v.arrivedDay >= 7) {
        this.villagers = this.villagers.filter((x) => x !== v);
        this.emit("villager:left", v);
        this.toast(`${v.name} est reparti, faute d'avoir trouvé sa place ici`);
      }
    }
    if (this.clock.day >= this.nextStrangerDay && this.clock.hour >= 7 && this.clock.hour < 17) {
      this.nextStrangerDay = this.clock.day + 3;
      if (this.villagers.filter((v) => !v.recruited && v.hamletId === null).length < 3 && this.spawnStranger()) {
        this.toast("Quelqu'un a été aperçu près du camp…");
      }
    }
  }

  // ---------- Inconnus, confiance, recrutement ----------

  villagerById(id: number) {
    return this.villagers.find((v) => v.id === id);
  }

  villagerAt(p: Point, z = 0) {
    return this.villagers.find((v) => !v.dead && v.z === z && v.tile.x === p.x && v.tile.y === p.y && !v.sheltered);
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
      this.rollSpec(v);
      v.arrivedDay = this.clock.day;
      v.traits = rollTraits();
      v.trust = 10 + Math.floor(Math.random() * 15);
      v.race = (["human", "human", "human", "dwarf", "elf", "beastkin"] as PeopleId[])[Math.floor(Math.random() * 6)];
      v.gender = Math.random() < 0.5 ? "h" : "f";
      const usedSkins = new Set(this.villagers.map((x) => x.skin));
      const skins = SKINS.slice(1).filter((k) => !usedSkins.has(k));
      v.skin = skins.length ? skins[Math.floor(Math.random() * skins.length)] : SKINS[1];
      this.villagers.push(v);
      this.emit("villager:added", v);
      return v;
    }
    return null;
  }

  newId() {
    return this.nextId++;
  }

  /** Spécialité d'un PNJ : une classe ou un métier en principal, parfois l'autre en secondaire (souvent lié). */
  /**
   * Spécialités d'un PNJ : la plupart sont des civils (un métier, sans rien de guerrier) ;
   * quelques artisans savent aussi se battre ; une minorité sont des combattants de métier.
   * ≈ 55 % civils purs · 20 % métier + classe secondaire · 25 % combattants (dont la moitié avec un métier).
   */
  rollSpec(v: Villager) {
    const pickClass = () => CLASS_LIST[Math.floor(Math.random() * CLASS_LIST.length)];
    const pickJob = () => JOB_LIST[Math.floor(Math.random() * JOB_LIST.length)];
    const r = Math.random();
    v.job2 = null;
    if (r < 0.25) {
      v.mainKind = "class";
      v.cls = pickClass();
      v.job = null;
      if (Math.random() < 0.5) {
        const linked = JOB_LIST.filter((j) => JOBS[j].affinity.includes(v.cls));
        v.job = linked.length && Math.random() < 0.6 ? linked[Math.floor(Math.random() * linked.length)] : pickJob();
      }
    } else {
      v.mainKind = "job";
      v.job = pickJob();
      v.cls = "commoner";
      if (r < 0.45) {
        const aff = JOBS[v.job as JobId].affinity;
        v.cls = Math.random() < 0.6 ? aff[Math.floor(Math.random() * aff.length)] : pickClass();
      } else if (Math.random() < 0.45) {
        // Civil à deux métiers, souvent complémentaires (fermier-cuisinier, mineur-forgeron…)
        const pairs = JOB_PAIRS.filter(([a, b]) => a === v.job || b === v.job).map(([a, b]) => (a === v.job ? b : a));
        const others = JOB_LIST.filter((j) => j !== v.job);
        v.job2 = pairs.length && Math.random() < 0.6 ? pairs[Math.floor(Math.random() * pairs.length)] : others[Math.floor(Math.random() * others.length)];
      }
    }
    v.health = v.maxHealth;
  }

  season() {
    return this.clock.season;
  }

  /** Commander un outil (ou une pièce d'équipement en fer) à la forge. */
  orderTool(t: ToolId | GearId): string {
    if (isGear(t) && !gearInfo(t).forge) return this.craftGear(t);
    if (isGear(t) && !this.has("forge")) return "Technologie : Forge (armes et armures en fer)";
    if (!this.buildings.some((b) => b.type === "forge" && b.built && b.owner === undefined)) return "Il faut une Forge (atelier du Forgeron)";
    this.craftQueue.push(t);
    return `Commande : ${craftName(t)} (${this.craftQueue.length} en attente)`;
  }

  /** Équipement simple (gourdin, lance, arc, peau) : fabriqué tout de suite avec le stock. */
  craftGear(g: GearId): string {
    const info = gearInfo(g);
    if (isWeapon(g) && WEAPONS[g].where && !this.buildings.some((b) => b.type === WEAPONS[g].where && b.built && b.owner === undefined)) return `${WEAPONS[g].name} : il faut ${WEAPONS[g].where === "arcane" ? "une Tour arcanique" : "une Chapelle"}`;
    if (g === "voidbag" && !(this.villagers.some((v) => v.recruited && v.cls === "mage") && this.buildings.some((b) => b.type === "arcane" && b.built && b.owner === undefined))) return "Sac sans fond : il faut un mage et une Tour arcanique pour l'enchanter";
    if (info.forge) return this.orderTool(g);
    if (!this.spend(info.cost)) return `Il manque ${bagToString(this.missingAll(info.cost))}`;
    this.armory[g]++;
    this.distributeGear();
    return `Fabriqué : ${info.name}`;
  }

  /** Ajoute une pièce forgée et redistribue. */
  addGear(g: GearId) {
    this.armory[g]++;
    this.distributeGear();
  }

  /** État d'une pièce rangée en réserve après usage (usure, enchantement) : elle le garde quand on la reprend. */
  spareState: Partial<Record<GearId, { wear: number; enchant?: Enchant | null; ward?: boolean }>> = {};

  /** Range la pièce portée par un villageois (avec son usure et son enchantement). */
  stow(v: Villager, part: "weapon" | "armor" | "bag" | "trinket") {
    const id = v[part];
    if (!id) return;
    this.armory[id]++;
    if (part === "weapon" && (v.weaponWear < 100 || v.enchant)) this.spareState[id] = { wear: v.weaponWear, enchant: v.enchant };
    if (part === "armor" && (v.armorWear < 100 || v.ward)) this.spareState[id] = { wear: v.armorWear, ward: v.ward };
    if (part === "weapon") {
      v.weaponWear = 100;
      v.enchant = null;
    }
    if (part === "armor") {
      v.armorWear = 100;
      v.ward = false;
    }
    (v as unknown as Record<string, string | null>)[part] = null;
  }

  /** Donne une pièce de la réserve (si une pièce usée de ce type y attend, c'est elle). */
  equip(v: Villager, part: "weapon" | "armor" | "bag" | "trinket", id: GearId) {
    this.armory[id]--;
    (v as unknown as Record<string, string | null>)[part] = id;
    const st = this.spareState[id];
    if (st && (part === "weapon" || part === "armor")) {
      if (part === "weapon") {
        v.weaponWear = st.wear;
        v.enchant = st.enchant ?? null;
      } else {
        v.armorWear = st.wear;
        v.ward = st.ward ?? false;
      }
      delete this.spareState[id];
    }
  }

  /**
   * Répartit l'équipement de la réserve, sans rien retirer à personne (sauf pour une arme ou une armure
   * nettement meilleure) : combattants et gardes d'abord ; les rôdeurs préfèrent l'arc.
   * Les sacs et bijoux déjà portés restent à leur porteur.
   */
  distributeGear() {
    const team = this.villagers.filter((v) => v.recruited);
    const locked = (v: Villager) => v.gearLock;
    const fighter = (v: Villager) => v.hasClass && v.cls !== "mage" && v.cls !== "cleric";
    const prio = (v: Villager) => (v.occupation === "guard" ? 0 : fighter(v) && v.mainKind === "class" ? 1 : fighter(v) ? 1.5 : v.occupation === "hunt" ? 2 : 3);
    const order = [...team].filter((v) => !locked(v)).sort((a, b) => Number(a.dead) - Number(b.dead) || prio(a) - prio(b));
    // Bijoux : les travailleurs avant les gardes pour le charme ; sinon par priorité de combat
    // Chacun préfère les armes liées à sa classe ou à son métier ; l'arc reste réservé aux tireurs
    const wScore = (v: Villager, x: WeaponId) => {
      const aff = weaponAffinity(v.cls, v.job, x);
      const wantsBow = v.cls === "ranger" || v.job === "hunter" || v.occupation === "hunt";
      const w = WEAPONS[x];
      if (w.only && !w.only.includes(v.cls)) return -1000; // arme de classe : pas pour les autres
      return w.dmg * (aff ? 1.15 : 1) + (aff ? 6 : 0) + (w.power ?? 0) * 30 + (x === "shortbow" ? (wantsBow ? 100 : -100) : 0);
    };
    for (const v of order) {
      const best = (Object.keys(WEAPONS) as WeaponId[]).filter((w) => this.armory[w] > 0).sort((a, b) => wScore(v, b) - wScore(v, a))[0];
      if (best && wScore(v, best) > -500 && (!v.weapon || wScore(v, best) > wScore(v, v.weapon) + 2)) {
        this.stow(v, "weapon");
        this.equip(v, "weapon", best);
      }
      const a = (Object.keys(ARMORS) as ArmorId[]).filter((x) => this.armory[x] > 0).sort((x, y) => ARMORS[y].armor - ARMORS[x].armor)[0];
      if (a && (!v.armor || ARMORS[a].armor > ARMORS[v.armor].armor)) {
        this.stow(v, "armor");
        this.equip(v, "armor", a);
      }
    }
    // Sacs (seulement à ceux qui n'en ont pas) : récolteurs d'abord ; besace de mineur aux mineurs, provisions aux éclaireurs/chasseurs
    const carrier = (v: Villager) => (["wood", "stone", "food", "hunt", "explore", "free"].includes(v.occupation) ? 0 : 1);
    const fit = (v: Villager, b: BagId) => (b === "minerbag" ? (v.occupation === "stone" ? 3 : -1) : b === "provisions" ? (["explore", "hunt", "guard"].includes(v.occupation) ? 2 : 0) : 0) + BAGS[b].slots;
    for (const v of [...order].sort((a, b) => carrier(a) - carrier(b))) {
      if (v.bag) continue;
      const best = (Object.keys(BAGS) as BagId[]).filter((b) => this.armory[b] > 0).sort((a, b) => fit(v, b) - fit(v, a))[0];
      if (best) this.equip(v, "bag", best);
    }
    // Bijoux (seulement à ceux qui n'en ont pas) : amulette aux combattants, anneau aux gardes, charme aux travailleurs
    const want = (v: Villager, t: TrinketId) => (t === "fangamulet" ? (fighter(v) ? 3 : 0) : t === "gemring" ? (v.occupation === "guard" ? 3 : 1) : !fighter(v) ? 2 : 0);
    for (const v of order) {
      if (v.trinket) continue;
      const best = (Object.keys(TRINKETS) as TrinketId[]).filter((t) => this.armory[t] > 0 && want(v, t) > 0).sort((a, b) => want(v, b) - want(v, a))[0];
      if (best) this.equip(v, "trinket", best);
    }
    for (const v of team) v.applyPerks();
  }

  /** Un habitant pour un hameau (on peut aussi le rencontrer et le recruter). */
  spawnResident(h: Hamlet) {
    const w = this.world;
    const used = new Set(this.villagers.map((v) => v.name));
    const free = NAMES.filter((n) => !used.has(n));
    const name = free.length ? free[Math.floor(Math.random() * free.length)] : `Habitant de ${h.name}`;
    const p = w.nearestWalkable({ x: h.x + 1, y: h.y + 1 });
    const v = new Villager(this, this.nextId++, p, name);
    v.recruited = false;
    v.hamletId = h.id;
    this.rollSpec(v);
    v.traits = rollTraits();
    v.trust = Math.floor(Math.random() * 12);
    v.race = h.people && Math.random() < 0.8 ? h.people : "human";
    v.arrivedDay = this.clock.day;
    v.home = { x: h.x, y: h.y + 2 };
    v.skin = SKINS[1 + Math.floor(Math.random() * (SKINS.length - 1))];
    this.villagers.push(v);
    this.emit("villager:added", v);
  }

  hamlet(id: number | null) {
    return this.hamlets.find((h) => h.id === id);
  }

  countTrees() {
    let n = 0;
    for (const o of this.world.objects.values()) if (o.type === "tree") n++;
    return n;
  }

  plantTree(p: Point) {
    const o = { type: "tree" as const, x: p.x, y: p.y };
    this.world.objects.set(key(o), o);
    this.emit("object:added", o);
  }

  /** Capacité du druide : fait mûrir des baies et planter un arbre près de lui. */
  druidGrowth(at: Point) {
    let did = false;
    let ripe = 0;
    for (const k of [...this.emptyBushes]) {
      const o = this.world.objects.get(k);
      if (!o || ripe >= 2 || Math.abs(o.x - at.x) + Math.abs(o.y - at.y) > 6) continue;
      o.berries = true;
      this.emptyBushes.delete(k);
      this.emit("object:changed", o);
      ripe++;
      did = true;
    }
    const trees = [...this.world.objects.values()].filter((o) => o.type === "tree" && Math.abs(o.x - at.x) + Math.abs(o.y - at.y) <= 10).length;
    if (trees < 20) {
      for (let i = 0; i < 20; i++) {
        const p = { x: at.x + Math.round((Math.random() - 0.5) * 12), y: at.y + Math.round((Math.random() - 0.5) * 12) };
        if (Math.abs(p.x - at.x) + Math.abs(p.y - at.y) < 3) continue;
        if (!this.world.isWalkable(p) || this.world.terrain[p.y][p.x] !== "grass" || this.occupied(p)) continue;
        if (this.buildings.some((b) => Math.abs(b.x - p.x) + Math.abs(b.y - p.y) < 4)) continue;
        this.plantTree(p);
        did = true;
        break;
      }
    }
    return did;
  }

  // ---------- Tanières ----------

  addDen(p: Point) {
    const d: Den = { id: this.nextId++, x: p.x, y: p.y, level: 1 };
    this.dens.push(d);
    this.world.setBlocked(p.x, p.y, 1, 1, true);
    this.emit("den:added", d);
    return d;
  }

  den(id: number) {
    return this.dens.find((d) => d.id === id);
  }

  denAt(p: Point) {
    return this.dens.find((d) => d.x === p.x && d.y === p.y);
  }

  /** Ressources du village : le stock plus ce que les villageois portent sur eux. */
  available(): Bag {
    const out: Bag = { ...this.stock.items };
    for (const v of this.villagers) if (v.recruited && !v.dead) for (const sl of v.inv.slots) if (sl) out[sl.item] = (out[sl.item] ?? 0) + sl.n;
    return out;
  }

  canAfford(cost: Bag) {
    const a = this.available();
    return ITEM_LIST.every((i) => (a[i] ?? 0) >= (cost[i] ?? 0));
  }

  /** Ce qui manque, stock + sacs compris. */
  missingAll(cost: Bag): Bag {
    const a = this.available();
    const out: Bag = {};
    for (const i of ITEM_LIST) {
      const m = (cost[i] ?? 0) - (a[i] ?? 0);
      if (m > 0) out[i] = m;
    }
    return out;
  }

  /** Paie un coût : d'abord le stock, puis ce que portent les villageois. */
  spend(cost: Bag): boolean {
    if (!this.canAfford(cost)) return false;
    const rest = { ...cost };
    const fromStock = this.stock.take(rest);
    for (const i of ITEM_LIST) rest[i] = (rest[i] ?? 0) - (fromStock[i] ?? 0);
    for (const v of this.villagers) {
      if (!v.recruited || v.dead) continue;
      for (const i of ITEM_LIST) if ((rest[i] ?? 0) > 0) rest[i]! -= v.inv.remove(i, rest[i]!);
    }
    return true;
  }

  /** Une case est-elle atteignable à pied depuis le camp (ou une case voisine, pour un bâtiment/une tanière) ? */
  reachableFromCamp(p: Point) {
    const w = this.world;
    return findPath(w.spawn, (q) => Math.abs(q.x - p.x) + Math.abs(q.y - p.y) <= 1, (q) => w.isWalkable(q), w.canStep) !== null;
  }

  /** Coût réel d'une amélioration sur place : le nouveau coût moins ce que l'ancien bâtiment apporte. */
  upgradeInfo(b: Building) {
    const target = UPGRADES[b.type];
    if (!target || !b.built || b.upgrading || b.owner !== undefined || b.upgradeFrom) return null;
    const from = BLUEPRINTS[b.type].cost;
    const to = BLUEPRINTS[target].cost;
    const credit: Bag = {};
    const cost: Bag = {};
    for (const i of ITEM_LIST) {
      const c = Math.min(from[i] ?? 0, to[i] ?? 0);
      if (c) credit[i] = c;
      if ((to[i] ?? 0) - c > 0) cost[i] = (to[i] ?? 0) - c;
    }
    return { target, credit, cost };
  }

  /** Améliorer sur place (ex. palissade → mur de pierre) : le bâtiment redevient un chantier du nouveau type. */
  upgradeBuilding(b: Building): string {
    const info = this.upgradeInfo(b);
    if (!info) return "Pas d'amélioration possible";
    const can = this.canBuild(info.target);
    if (!can.ok) return `${BLUEPRINTS[info.target].name} : ${can.reason}`;
    if (!this.canAfford(info.cost)) return `Il manque ${bagToString(this.missingAll(info.cost))}`;
    // En travaux, il ne stocke plus rien (entrepôt, coffres) : il faut que le reste tienne ailleurs
    b.built = false;
    const over = this.stock.overflowing();
    b.built = true;
    if (over) return "Vide d'abord un peu le stock : ce bâtiment contient des réserves";
    // Ce que l'ancien bâtiment avait en plus est récupéré (ex. le bois de la palissade)
    const refund: Bag = {};
    for (const i of ITEM_LIST) {
      const n = (BLUEPRINTS[b.type].cost[i] ?? 0) - (info.credit[i] ?? 0);
      if (n > 0) refund[i] = n;
    }
    this.stock.add(refund);
    b.upgradeRefund = refund;
    delete b.starter;
    b.upgradeFrom = b.type;
    b.upgradeCredit = info.credit;
    b.type = info.target;
    b.built = false;
    b.delivered = { ...info.credit };
    b.sleepers = [];
    b.occupant = null;
    const bp = BLUEPRINTS[b.type];
    this.emit("building:changed", b);
    return `Amélioration lancée : ${BLUEPRINTS[b.upgradeFrom].name} → ${bp.name} (reste ${bagToString(info.cost)})`;
  }

  /** Place les lieux à explorer sur la carte (loin du camp, accessibles). */
  placeSites() {
    const w = this.world;
    const big = w.terrain.length * w.terrain[0].length > 6000;
    const plan: Site["kind"][] = ["ruin", "ruin", "ruin", "shrine", "shrine", "stones", ...(big ? (["ruin", "ruin", "stones", "shrine"] as Site["kind"][]) : [])];
    for (const kind of plan) {
      for (let tries = 0; tries < 200; tries++) {
        const p = { x: 2 + Math.floor(Math.random() * (w.terrain[0].length - 4)), y: 2 + Math.floor(Math.random() * (w.terrain.length - 4)) };
        if (w.terrain[p.y][p.x] !== "grass" || !w.isWalkable(p) || w.objectAt(p) || this.buildingAt(p)) continue;
        if (Math.abs(p.x - w.spawn.x) + Math.abs(p.y - w.spawn.y) < 15) continue;
        if (this.sites.some((x) => Math.abs(x.x - p.x) + Math.abs(x.y - p.y) < 10) || this.hamlets.some((h) => Math.abs(h.x - p.x) + Math.abs(h.y - p.y) < 8)) continue;
        if (!this.reachableFromCamp(p)) continue;
        this.sites.push({ id: this.nextId++, x: p.x, y: p.y, kind });
        break;
      }
    }
  }

  siteAt(p: Point) {
    return this.sites.find((x) => x.x === p.x && x.y === p.y);
  }

  /** Un villageois visite un lieu. */
  useSite(st: Site, v: Villager) {
    const name = SITE_NAMES[st.kind];
    if (st.kind === "ruin") {
      if (st.looted) return this.toast(`${name} : déjà fouillées`);
      const loot: Bag = { gold: 2 + Math.floor(Math.random() * 3) };
      const pick = Math.floor(Math.random() * 5);
      if (pick === 0) loot.gem = 2;
      else if (pick === 1) loot.mana = 2;
      else if (pick === 2) loot.resin = 3;
      if (!this.stock.fits(loot)) return this.toast(`${name} : pas assez de place au stock pour emporter le butin`);
      st.looted = true;
      this.stock.add(loot);
      let extra = "";
      if (pick === 3) {
        this.addGear(Math.random() < 0.5 ? "blade" : "fangamulet");
        extra = " et une pièce d'équipement ancienne";
      } else if (pick === 4) {
        const sk = (["wood", "stone", "food", "build", "combat"] as const)[Math.floor(Math.random() * 5)];
        v.gainXp(sk, 150);
        extra = ` et un vieux grimoire (${v.name} progresse)`;
      }
      return this.toast(`🏛 ${v.name} fouille les ${name.toLowerCase()} : ${bagToString(loot)}${extra}`);
    }
    if (st.kind === "shrine") {
      if (st.lastUse !== undefined && this.clock.day - st.lastUse < 3) return this.toast(`${name} : sa magie se recharge (encore ${3 - (this.clock.day - st.lastUse)} j)`);
      st.lastUse = this.clock.day;
      for (const x of this.villagers) if (x.recruited && !x.dead) x.health = x.maxHealth;
      this.blessUntil = this.clock.minutes + 24 * 60;
      return this.toast(`⛩ ${v.name} prie à l'${name.toLowerCase()} : le village est soigné et béni (XP ×1,5 pendant 1 jour)`);
    }
    if (!this.clock.fullMoonNight) return this.toast(`${name} : les pierres restent muettes… (une nuit de pleine lune, peut-être)`);
    if (st.lastUse !== undefined && this.clock.day - st.lastUse <= 1) return this.toast(`${name} : sa magie est épuisée pour cette lune`);
    if (!this.stock.fits({ mana: 3 })) return this.toast(`${name} : pas de place au stock pour les cristaux`);
    st.lastUse = this.clock.day;
    this.stock.add({ mana: 3 });
    for (const x of this.villagers) if (x.recruited && !x.dead) x.energy = 100;
    return this.toast(`🌕 Le ${name.toLowerCase()} s'illumine : +3 cristaux de mana, le village est revigoré`);
  }

  /**
   * Centre du village : l'hôtel de ville, sinon le feu de camp le plus proche du départ, sinon la caisse de départ.
   * La zone du village est une bulle autour de chacun de ses bâtiments (voir villageRadius).
   */
  villageCenter(): Point {
    const own = this.buildings.filter((b) => b.owner === undefined && b.built);
    const hall = own.find((b) => b.type === "hall");
    if (hall) return { x: hall.x + 1, y: hall.y + 1 };
    const sp = this.world.spawn;
    const fire = own.filter((b) => b.type === "campfire").sort((a, b) => Math.abs(a.x - sp.x) + Math.abs(a.y - sp.y) - (Math.abs(b.x - sp.x) + Math.abs(b.y - sp.y)))[0];
    if (fire) return { x: fire.x, y: fire.y };
    const start = own.find((b) => b.starter) ?? own[0];
    return start ? { x: start.x, y: start.y } : sp;
  }

  /** Rayon de la zone du village autour d'un bâtiment : toujours visible, défendue par les gardes. */
  villageRadius(b: Building) {
    return b.type === "hall" ? 12 : b.type === "tower" ? 10 : b.type === "campfire" ? 8 : 5;
  }

  inVillage(p: Point) {
    return this.buildings.some((b) => b.owner === undefined && b.built && Math.abs(b.x - p.x) + Math.abs(b.y - p.y) <= this.villageRadius(b));
  }

  /** Visiteurs curieux : un habitant d'un hameau ami vient parfois voir le village (de quoi faire connaissance). */
  private visitorDay = -1;
  private updateVisitors() {
    const day = this.clock.day;
    for (const v of this.villagers) {
      if (v.visitUntil && this.clock.minutes > v.visitUntil) {
        v.visitUntil = 0;
        if (v.homeBeforeVisit) v.home = v.homeBeforeVisit;
        v.homeBeforeVisit = null;
      }
    }
    if (this.visitorDay === day || this.clock.hour < 9 || this.clock.hour > 15) return;
    this.visitorDay = day;
    if (Math.random() > 0.6) return;
    const curious = this.villagers.filter((v) => !v.recruited && !v.raider && v.hamletId !== null && !this.isHostile(v) && !v.visitUntil);
    const v = curious[Math.floor(Math.random() * curious.length)];
    if (!v) return;
    const c = this.villageCenter();
    v.homeBeforeVisit = v.home ?? { ...v.tile };
    v.home = this.world.nearestWalkable({ x: c.x + 4, y: c.y + 3 });
    v.visitUntil = this.clock.minutes + 8 * 60;
    v.met = true;
    this.toast(`🚶 ${v.name}${this.hamlet(v.hamletId) ? ` de ${this.hamlet(v.hamletId)!.name}` : ""}, curieux, vient voir le village`);
  }

  /** Marché d'un hameau ou d'une ville (renouvelé chaque jour). */
  market(h: Hamlet) {
    if (!h.market || h.market.day !== this.clock.day) h.market = freshMarket((h.city ? 1 : 0) + (h.tier ?? 0), this.clock.day);
    return h.market;
  }

  /** Quelqu'un du village est-il sur place pour commercer (à moins de 10 cases) ? */
  traderAt(h: Hamlet) {
    return this.villagers.find((v) => v.recruited && !v.dead && !v.down && v.z === 0 && Math.abs(v.tile.x - h.x) + Math.abs(v.tile.y - h.y) <= 10);
  }

  /** Acheter (n > 0) ou vendre (n < 0) une ressource ou une pièce d'équipement. */
  trade(h: Hamlet, what: Item | GearId, n: number): string {
    if (this.isHostile({ hamletId: h.id } as Villager) || (h.rel ?? 0) <= RELATION.ENEMY) return `${h.name} refuse de commercer avec toi`;
    if (!this.traderAt(h)) return `Personne du village n'est à ${h.name} pour commercer`;
    const m = this.market(h);
    const rel = h.rel ?? 0;
    const gear = isGear(what);
    const base = gear ? GEAR_VALUE[what as GearId] ?? 30 : VALUE[what as Item];
    if (n > 0) {
      const have = gear ? m.gear[what as GearId] ?? 0 : m.items[what as Item] ?? 0;
      n = Math.min(n, have);
      if (n <= 0) return "Plus rien à vendre de ce côté";
      const price = buyPrice(base, rel) * n;
      if (this.coins < price) return `Il te manque ${price - this.coins} pièces`;
      if (!gear && !this.stock.fits({ [what]: n })) return "Pas de place au stock";
      this.coins -= price;
      m.coins += price;
      if (gear) {
        m.gear[what as GearId] = (m.gear[what as GearId] ?? 0) - n;
        for (let i = 0; i < n; i++) this.addGear(what as GearId);
      } else {
        m.items[what as Item] = (m.items[what as Item] ?? 0) - n;
        this.stock.add({ [what]: n });
      }
      this.tradeGoodwill(h, price);
      return `Acheté : ${n} ${gear ? gearInfo(what as GearId).name : ITEMS[what as Item].name} pour ${price} pièces`;
    }
    n = -n;
    if (gear) return "Le hameau n'achète pas d'équipement";
    const price = sellPrice(base, rel) * n;
    if (m.coins < price) return `${h.name} n'a plus que ${m.coins} pièces`;
    if (!this.spend({ [what]: n })) return `Il te manque ${n} ${ITEMS[what as Item].name}`;
    this.coins += price;
    m.coins -= price;
    m.items[what as Item] = (m.items[what as Item] ?? 0) + n;
    this.tradeGoodwill(h, price);
    return `Vendu : ${n} ${ITEMS[what as Item].name} pour ${price} pièces`;
  }

  /** Le commerce rapproche : +1 de relation par tranche de 40 pièces échangées (jusqu'à « Amical »). */
  private tradeGoodwill(h: Hamlet, price: number) {
    h.tradeVolume = (h.tradeVolume ?? 0) + price;
    while (h.tradeVolume >= 40) {
      h.tradeVolume -= 40;
      if ((h.rel ?? 0) < 40) h.rel = (h.rel ?? 0) + 1;
    }
  }

  /** Le personnage principal : le premier villageois encore en vie. */
  hero() {
    return this.villagers.find((v) => v.recruited && !v.dead);
  }

  /** Un villageois meurt pour de bon : une tombe reste au village. */
  buryVillager(v: Villager, how: string) {
    this.villagers = this.villagers.filter((x) => x !== v);
    this.graves.push({ name: v.name, x: v.tile.x, y: v.tile.y, day: this.clock.day, how });
    this.emit("villager:left", v);
    this.emit("grave:added", this.graves[this.graves.length - 1]);
    this.toast(`✝ ${v.name} est ${how}. Repose en paix.`);
    if (!this.villagers.some((x) => x.recruited)) this.emit("game:over");
  }

  /** Quelqu'un au village maîtrise-t-il ce savoir-faire ? (débloque aussi les fiches détaillées) */
  knows(id: LoreId) {
    return this.villagers.some((v) => v.recruited && !v.dead && LORE[id].test(v));
  }

  /** Message utile mais répétitif : au plus une fois par jour. */
  notice(key: string, msg: string) {
    if (this.notices.get(key) === this.clock.day) return;
    this.notices.set(key, this.clock.day);
    this.toast(msg);
  }

  /** On approche d'une tanière : ses loups sortent la défendre, même le jour (une fois). */
  denDefend(d: Den) {
    if (d.defended) return;
    d.defended = true;
    for (let i = 0; i < 1 + d.level; i++) {
      const p = this.world.nearestWalkable({ x: d.x + (i % 2 ? 1 : -1), y: d.y + (i > 1 ? 1 : -1) });
      const wolf = new Wolf(this, this.nextId++, p);
      wolf.guard = true;
      this.wolves.push(wolf);
      this.emit("wolf:added", wolf);
    }
    this.toast("Les loups sortent défendre leur tanière !");
  }

  destroyDen(id: number) {
    const d = this.den(id);
    if (!d) return;
    this.dens = this.dens.filter((x) => x !== d);
    this.denCooldownDay = this.clock.day + 3; // pas de nouvelle tanière avant 3 jours
    for (const w of this.wolves) if (w.guard) w.guard = false;
    this.world.setBlocked(d.x, d.y, 1, 1, false);
    this.emit("den:removed", d);
    this.toast("Tanière détruite ! Les nuits seront plus calmes");
    this.helpNear(d, FACTION_EVENTS.den, "Tu as détruit une tanière près de chez eux");
  }

  // ---------- Factions, hostilité, raids ----------

  relationOf(hamletId: number | null) {
    return this.hamlet(hamletId)?.rel ?? 0;
  }

  /** Un acte du joueur envers une faction : la relation change et la faction s'en souvient. */
  factionEvent(hamletId: number | null, delta: number, text: string) {
    const h = this.hamlet(hamletId);
    if (!h) return;
    const before = relationLabel(h.rel ?? 0);
    h.rel = Math.max(-100, Math.min(100, (h.rel ?? 0) + delta));
    h.memory = [{ day: this.clock.day, text, delta }, ...(h.memory ?? [])].slice(0, 6);
    const after = relationLabel(h.rel);
    if (after !== before) this.toast(`${h.name} : relation ${after.toLowerCase()}`);
  }

  /** Un PNJ est-il hostile ? (pillard, attaqué par le joueur, ou faction hostile) */
  isHostile(v: Villager) {
    if (v.recruited || v.dead) return false;
    return v.raider || v.aggro || (v.hamletId !== null && this.relationOf(v.hamletId) <= RELATION.HOSTILE);
  }

  hostileNear(p: Point, r: number, z: number) {
    let best: Villager | undefined;
    let bd = r + 1;
    for (const v of this.villagers) {
      if (v.z !== z || !this.isHostile(v)) continue;
      const d = Math.abs(v.tile.x - p.x) + Math.abs(v.tile.y - p.y);
      if (d < bd) {
        bd = d;
        best = v;
      }
    }
    return best;
  }

  /** Case infranchissable pour un ennemi : une porte du joueur. */
  isGate(p: Point) {
    return this.buildings.some((b) => b.built && b.owner === undefined && BLUEPRINTS[b.type].gate && b.x === p.x && b.y === p.y);
  }

  /** Rempart du joueur sur cette case (mur, palissade, porte). */
  wallAt(p: Point) {
    return this.buildings.find((b) => b.owner === undefined && b.built && BLUEPRINTS[b.type].hp && p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h);
  }

  enemyWalkable = (p: Point) => this.world.isWalkable(p) && !this.isGate(p);
  /** Pour savoir par où passer en abattant les remparts. */
  raidPassable = (p: Point) => this.world.isWalkable(p) || !!this.wallAt(p);

  damageBuilding(b: Building, n: number) {
    if (b.hp === undefined) return;
    b.hp -= n;
    this.emit("building:changed", b);
    if (b.hp > 0) return;
    this.buildings = this.buildings.filter((x) => x !== b);
    if (!BLUEPRINTS[b.type].walkable) this.world.setBlocked(b.x, b.y, b.w, b.h, false);
    this.emit("building:removed", b);
    this.toast(`Rempart détruit : ${BLUEPRINTS[b.type].name}`);
  }

  /** Un PNJ meurt : il disparaît ; sa faction s'en souvient ; un pillard lâche son butin. */
  killNpc(v: Villager, by?: Villager) {
    v.dead = true;
    this.villagers = this.villagers.filter((x) => x !== v);
    this.emit("villager:left", v);
    if (v.hamletId !== null && !v.raider) {
      const h = this.hamlet(v.hamletId);
      if (h) h.pop = Math.max(0, h.pop - 1);
      this.factionEvent(v.hamletId, FACTION_EVENTS.kill, `Tu as tué ${v.name}`);
    }
    if (v.loot) {
      this.coins += v.loot;
      this.toast(`${v.loot} pièces récupérées sur ${v.name}`);
      v.loot = 0;
    }
    const loot = v.inv.takeAll();
    const left = by ? by.inv.addBag(loot) : loot;
    this.stock.add(left);
    this.toast(`${v.name} est mort${by ? `, tué par ${by.name}` : ""}`);
  }

  /** Le joueur aide une faction (loup tué ou tanière détruite près de chez elle). */
  helpNear(p: Point, delta: number, text: string) {
    for (const h of this.hamlets) if (Math.abs(h.x - p.x) + Math.abs(h.y - p.y) <= 12) this.factionEvent(h.id, delta, text);
  }

  /** Des pillards volent une partie du stock. */
  raidSteal(v: Villager) {
    const order = ["gold", "iron", "food", "stone", "wood"] as const;
    let room = 30;
    const stolen: Bag = {};
    // Le raid entier emporte au plus ~25 % du stock : chaque pillard en prend sa part
    const share = 0.25 / Math.max(1, this.raidSize);
    for (const i of order) {
      const n = Math.min(room, Math.ceil(this.stock.items[i] * share));
      if (n <= 0) continue;
      this.stock.items[i] -= n;
      stolen[i] = n;
      room -= n;
    }
    this.stock.add(v.inv.addBag(stolen)); // ce qui ne rentre pas dans ses poches reste
    const coins = Math.floor(this.coins * share);
    if (coins > 0) {
      this.coins -= coins;
      v.loot = (v.loot ?? 0) + coins;
      this.toast(`Des pillards ont volé ${coins} pièces !`);
    }
    if (!bagIsEmpty(stolen)) this.toast(`Des pillards ont volé : ${bagToString(stolen)} !`);
  }

  /** Cases tout juste explorées : alertes de découverte (hameaux, grottes, tanières, filons visibles). */
  discover(points: Point[]) {
    const seen = new Set(points.map((p) => `${p.x},${p.y}`));
    const at = (x: number, y: number) => seen.has(`${x},${y}`);
    const who = (p: Point) => this.villagers.filter((v) => v.recruited && v.z === 0).sort((a, b) => Math.abs(a.tile.x - p.x) + Math.abs(a.tile.y - p.y) - (Math.abs(b.tile.x - p.x) + Math.abs(b.tile.y - p.y)))[0]?.name ?? "Quelqu'un";
    for (const h of this.hamlets) if (at(h.x, h.y)) this.alert(`${who(h)} a découvert ${h.city ? "la ville" : "le hameau"} ${h.name}${h.people && h.people !== "human" ? ` (${PEOPLES[h.people].name.toLowerCase()}s)` : ""} : on peut y commercer`, h);
    for (const cv of this.world.caves) if (at(cv.x, cv.y)) this.alert(`${who(cv)} a découvert une grotte`, cv);
    for (const d of this.dens) if (at(d.x, d.y)) this.alert(`${who(d)} a repéré une tanière de loups !`, d);
    for (const st of this.sites) if (at(st.x, st.y)) this.alert(`${who(st)} a découvert : ${SITE_NAMES[st.kind]}`, st);
  }

  private alert(msg: string, p: Point) {
    this.toast(`🔭 ${msg}`);
    this.emit("discovery", p);
  }

  /** Chaque jour, la nourriture qui n'est pas au grenier s'abîme un peu (5 % ; les repas, 2 %). */
  private rotFood() {
    const excess = this.stock.used("food") - this.stock.caps().food;
    if (excess <= 0) return;
    const share = excess / this.stock.used("food");
    const food = Math.ceil(this.stock.items.food * share * 0.05);
    const meal = Math.ceil(this.stock.items.meal * share * 0.02);
    this.stock.take({ food, meal });
    const n = food + meal;
    if (n > 0) this.toast(`${n} nourriture ${n > 1 ? "ont" : "a"} pourri hors du grenier`);
  }

  /** Une fois par jour : la rancune s'estompe, et les raids se préparent. */
  private updateFactions() {
    const day = this.clock.day;
    if (day !== this.lastDay) {
      this.lastDay = day;
      for (const h of this.hamlets) if (h.rel) h.rel += h.rel > 0 ? -1 : 1;
      this.raidHour = 9 + Math.floor(Math.random() * 12);
      this.rotFood();
      // Avoir traversé une nuit de pleine lune débloque le peuple Sang-lune
      if (this.clock.moon === 5 && this.villagers.some((x) => x.recruited && !x.dead) && unlockPeople("moonborn")) this.toast("🌕 Vous avez survécu à la pleine lune : le peuple Sang-lune est débloqué pour tes prochaines parties !");
    }
    if (this.evolution > 0 && day >= this.nextRaidDay && this.clock.hour >= this.raidHour) {
      this.nextRaidDay = day + Math.max(2, Math.round(4 / this.evolution));
      this.spawnRaid();
    }
  }

  /** Un groupe de pillards (ou d'un village ennemi) arrive par un bord de la carte. */
  spawnRaid(from?: Hamlet) {
    const enemy = from ?? this.hamlets.find((h) => (h.rel ?? 0) <= RELATION.ENEMY && Math.random() < 0.5);
    // Sans village ennemi, une fois sur deux ce sont des gobelins : plus nombreux mais plus frêles
    const goblins = !enemy && Math.random() < 0.5;
    const n = Math.min(6, 2 + Math.floor(this.clock.day / 6)) + (goblins ? 2 : 0);
    const W = this.world.terrain[0].length;
    const H = this.world.terrain.length;
    const sp = this.world.spawn;
    // Bords atteignables depuis le camp (en abattant les remparts au besoin)
    const reach = new Set<string>();
    const stack = [sp];
    reach.add(`${sp.x},${sp.y}`);
    const edges: Point[] = [];
    while (stack.length) {
      const c = stack.pop()!;
      if (c.x <= 1 || c.y <= 1 || c.x >= W - 2 || c.y >= H - 2) edges.push(c);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const q = { x: c.x + dx, y: c.y + dy };
        const k = `${q.x},${q.y}`;
        if (reach.has(k) || !this.world.inBounds(q) || !this.raidPassable(q) || !this.world.canStep(c, q)) continue;
        reach.add(k);
        stack.push(q);
      }
    }
    if (!edges.length) return;
    const start = edges[Math.floor(Math.random() * edges.length)];
    this.raidSize = n;
    // L'alerte réveille ceux qui sont armés
    for (const v of this.villagers) if (v.recruited && v.sleeping && v.weapon) v.wake();
    for (let i = 0; i < n; i++) {
      const p = this.world.nearestWalkable({ x: start.x + (i % 3) - 1, y: start.y + Math.floor(i / 3) });
      const v = new Villager(this, this.nextId++, p, enemy ? `${enemy.name} (guerrier)` : goblins ? "Gobelin" : BANDITS.slice(0, -1));
      v.recruited = false;
      v.raider = true;
      v.hamletId = enemy?.id ?? null;
      v.cls = Math.random() < 0.7 ? "warrior" : "ranger";
      // Les pillards viennent armés, mieux avec le temps
      const late = this.clock.day >= 15;
      v.weapon = v.cls === "ranger" ? "shortbow" : late && Math.random() < 0.5 ? "blade" : Math.random() < 0.5 ? "spear" : "club";
      v.armor = late && Math.random() < 0.4 ? "mail" : Math.random() < 0.5 ? "hidearmor" : null;
      v.health = v.maxHealth * (goblins ? 0.45 : 0.8);
      if (goblins) {
        v.weapon = Math.random() < 0.3 ? "shortbow" : Math.random() < 0.5 ? "spear" : "club";
        v.armor = null;
        v.cls = v.weapon === "shortbow" ? "ranger" : "warrior";
      }
      v.skin = SKINS[1 + Math.floor(Math.random() * (SKINS.length - 1))];
      v.arrivedDay = this.clock.day;
      this.villagers.push(v);
      this.emit("villager:added", v);
    }
    const dir = this.evo.direction(start);
    this.toast(enemy ? `${enemy.name} attaque ton village ${dir} !` : goblins ? `Une bande de gobelins approche ${dir} !` : `Des pillards approchent ${dir} !`);
  }

  /** Discuter, offrir un cadeau ou proposer de rejoindre le village. */
  /**
   * Besoins d'un inconnu : plus le village y répond, plus il est enclin à nous rejoindre
   * (confiance gagnée plus vite, seuil de recrutement plus bas).
   */
  needsOf(npc: Villager): { label: string; ok: boolean }[] {
    const team = this.teamSize();
    const own = (t: BuildingType) => this.buildings.some((b) => b.type === t && b.built && b.owner === undefined);
    const out = [
      { label: "Un lit pour lui", ok: this.houses() > team },
      { label: "Des réserves de nourriture", ok: this.stock.items.food + this.stock.items.meal >= 5 * (team + 1) },
      { label: "Un feu de camp", ok: own("campfire") },
    ];
    // Une fois le village fondé, on attend aussi de vraies défenses
    if (this.tier >= 1) out.push({ label: "Des défenses (tour, remparts ou gardes)", ok: own("tower") || own("palisade") || own("stonewall") || this.villagers.some((v) => v.recruited && v.occupation === "guard") });
    const mainWs = npc.mainKind === "job" && npc.job ? JOBS[npc.job].workshop : npc.hasClass ? CLASS_GEAR[npc.cls as Exclude<ClassId, "commoner">].workshop : null;
    if (mainWs) out.push({ label: `Un atelier pour lui : ${BLUEPRINTS[mainWs].name}`, ok: own(mainWs) });
    if (npc.job && own("forge")) out.push({ label: `L'outil de son métier : ${TOOLS[JOBS[npc.job].tool].name}`, ok: this.tools[JOBS[npc.job].tool] > 0 });
    if (npc.traits.includes("glutton")) out.push({ label: "De bons repas (Glouton)", ok: this.stock.items.meal >= 5 });
    if (npc.traits.includes("lazy")) out.push({ label: "Du confort : des meubles (Paresseux)", ok: this.buildings.some((b) => b.owner === undefined && comfortOf(b) > 0) });
    if (npc.traits.includes("coward")) out.push({ label: "Des gardes armés (Peureux)", ok: this.villagers.some((v) => v.recruited && v.occupation === "guard" && v.weapon) });
    return out;
  }

  /** Satisfaction des besoins d'un inconnu (0 à 1). */
  satisfaction(npc: Villager) {
    const n = this.needsOf(npc);
    return n.filter((x) => x.ok).length / n.length;
  }

  /** Confiance requise pour recruter : 70 % si rien ne lui convient, 40 % si tout lui convient. */
  recruitThreshold(npc: Villager) {
    return Math.round(70 - 30 * this.satisfaction(npc));
  }

  interact(by: Villager, npc: Villager, what: "chat" | "gift" | "recruit") {
    const need = (0.75 + 0.75 * this.satisfaction(npc)) * (PEOPLES[by.race].charm ?? 1) * (by.race === npc.race && by.race !== "human" ? 1.15 : 1); // besoins, et on fait confiance aux siens
    const day = this.clock.day;
    if (what === "chat") {
      if (npc.lastChatDay === day) return this.toast(`${npc.name} a déjà discuté avec toi aujourd'hui`);
      npc.lastChatDay = day;
      const gain = Math.round(8 * need);
      npc.trust = Math.min(100, npc.trust + gain);
      const t = npc.traits[Math.floor(Math.random() * npc.traits.length)];
      const unmet = this.needsOf(npc).find((x) => !x.ok);
      return this.toast(`${npc.name} : « ${TRAITS[t].line} » (+${gain} confiance)${unmet ? `\nIl aimerait : ${unmet.label.toLowerCase()}` : ""}`);
    }
    if (what === "gift") {
      const fromInv = by.inv.remove("food", 3);
      const fromStock = this.stock.take({ food: 3 - fromInv }).food ?? 0;
      if (fromInv + fromStock < 3) {
        by.inv.add("food", fromInv);
        this.stock.add({ food: fromStock });
        return this.toast("Il faut 3 nourriture pour faire un cadeau");
      }
      if (npc.gifts[0] !== day) npc.gifts = [day, 0];
      npc.gifts[1]++;
      const gain = Math.max(1, Math.round((10 * npc.mul("gift") * need) / npc.gifts[1]));
      npc.trust = Math.min(100, npc.trust + gain);
      this.factionEvent(npc.hamletId, FACTION_EVENTS.gift, `Tu as offert un cadeau à ${npc.name}`);
      return this.toast(`${npc.name} accepte ton cadeau (+${gain} confiance)${npc.gifts[1] > 1 ? " — les cadeaux du jour comptent de moins en moins" : ""}`);
    }
    if (npc.recruited) return;
    if (this.isHostile(npc)) return this.toast(`${npc.name} refuse : sa faction t'est hostile`);
    if (npc.trust < this.recruitThreshold(npc)) return this.toast(`${npc.name} ne te fait pas encore assez confiance (${this.recruitThreshold(npc)} % requis : réponds à ses besoins pour l'abaisser)`);
    if (this.teamSize() >= this.teamCap()) {
      return this.toast(`Équipe complète (${this.teamSize()}/${this.teamCap()}) : fais grandir le village pour accueillir ${npc.name}`);
    }
    npc.recruited = true;
    npc.occupation = npc.mainKind === "job" && npc.job ? JOBS[npc.job].occupation : npc.cls === "warrior" || npc.cls === "ranger" ? "guard" : "free";
    const h = this.hamlet(npc.hamletId);
    if (h) {
      h.pop = Math.max(0, h.pop - 1);
      if ((h.rel ?? 0) < RELATION.ALLY) this.factionEvent(h.id, FACTION_EVENTS.recruit, `Tu as recruté ${npc.name}`);
    }
    npc.hamletId = null;
    if (npc.sprite) npc.sprite.angle = 0;
    npc.hunger = 70;
    npc.energy = 80;
    npc.health = npc.maxHealth;
    if (npc.weapon) this.armory[npc.weapon]++;
    if (npc.armor) this.armory[npc.armor]++;
    if (npc.bag) this.armory[npc.bag]++;
    if (npc.trinket) this.armory[npc.trinket]++;
    npc.trinket = null;
    npc.weapon = null;
    npc.armor = null;
    npc.bag = null;
    this.distributeGear();
    this.emit("villager:recruited", npc);
    this.toast(`${npc.name} rejoint le village !`);
  }

  // ---------- Dangers de la nuit ----------

  /** Nombre maximal de loups : augmente avec les jours, plafonné. */
  private maxWolves() {
    const dens = this.dens.reduce((n, d) => n + d.level, 0);
    // Les tanières pèsent double une fois la première semaine passée ; la nouvelle lune est plus calme
    const n = Math.min(12, 1 + Math.floor(this.clock.day / 2) + dens * (this.clock.day >= 5 ? 2 : 1));
    return this.clock.newMoon ? Math.ceil(n / 2) : n;
  }

  private updateWolves(dt: number) {
    // Les gardiens d'une tanière sortent quand quelqu'un vient la détruire (à moins de 10 cases)
    for (const d of this.dens) {
      if (d.defended) continue;
      if (this.villagers.some((v) => v.recruited && v.z === 0 && v.current?.kind === "raid" && v.current.den === d.id && Math.abs(v.tile.x - d.x) + Math.abs(v.tile.y - d.y) <= 10)) this.denDefend(d);
    }
    // Sous-sol : les araignées rôdent jour et nuit, dès qu'une mine est ouverte
    this.spiderTimer -= dt;
    const spiders = this.wolves.filter((w) => w.z === 1).length;
    if (this.spiderTimer <= 0 && spiders < Math.min(6, 2 + Math.floor(this.clock.day / 3))) {
      this.spiderTimer = 30000 + Math.random() * 25000;
      this.spawnSpider();
    }
    for (const w of this.wolves) if (w.z === 1) w.update(dt);
    this.updateTroll(dt);

    const night = this.clock.isNight();
    if (!night) {
      // Au lever du jour, les loups repartent
      for (const w of [...this.wolves]) if (w.z === 0 && (w.kind === "wolf" || w.kind === "werewolf" || w.kind === "wisp") && !w.guard) this.removeWolf(w);
      for (const w of this.wolves) if (w.z === 0 && w.guard) w.update(dt); // les gardiens de tanière veillent aussi le jour
      this.updateDeer(dt);
      this.wolfTimer = 0;
      return;
    }
    for (const w of this.wolves) if (w.z === 0) w.update(dt);
    this.updateNightCreatures(dt);
    this.wolfTimer -= dt;
    if (this.wolfTimer <= 0 && this.wolves.filter((w) => w.kind === "wolf").length < this.maxWolves()) {
      this.wolfTimer = 25000 + Math.random() * 20000;
      this.spawnWolf();
    }
  }

  private spawnWolf() {
    const w = this.world;
    const ours = this.villagers.filter((v) => v.recruited);
    for (let tries = 0; tries < 80; tries++) {
      // Les loups sortent de préférence des tanières
      const den = this.dens.length && Math.random() < 0.7 ? this.dens[Math.floor(Math.random() * this.dens.length)] : null;
      const p = den
        ? { x: den.x + Math.round((Math.random() - 0.5) * 6), y: den.y + Math.round((Math.random() - 0.5) * 6) }
        : { x: Math.floor(Math.random() * w.terrain[0].length), y: Math.floor(Math.random() * w.terrain.length) };
      if (!w.isWalkable(p) || this.inLight(p)) continue;
      if (ours.some((v) => Math.abs(v.tile.x - p.x) + Math.abs(v.tile.y - p.y) < 14)) continue;
      if (!den && ours.every((v) => Math.abs(v.tile.x - p.x) + Math.abs(v.tile.y - p.y) > 30)) continue;
      // Les loups chassent en meute : seuls au début, jusqu'à 4 ensemble plus tard
      const pack = Math.min(4, 1 + Math.floor(this.clock.day / 4), this.maxWolves() - this.wolves.filter((x) => x.kind === "wolf").length);
      // Une meute sur deux part chasser vers le village (dès la 2e nuit) : un villageois dehors, sinon le camp
      const outside = ours.filter((v) => v.z === 0 && !v.dead && !v.sheltered && !this.inLight(v.tile));
      const prey = outside.sort((a, b) => Math.abs(a.tile.x - p.x) + Math.abs(a.tile.y - p.y) - (Math.abs(b.tile.x - p.x) + Math.abs(b.tile.y - p.y)))[0];
      const prowl = this.clock.day >= 1 && Math.random() < 0.5 ? (prey ? { ...prey.tile } : this.villageCenter()) : null;
      for (let i = 0; i < Math.max(1, pack); i++) {
        const q = i === 0 ? p : w.nearestWalkable({ x: p.x + (i % 2 ? 1 : -1), y: p.y + (i > 1 ? 1 : 0) });
        const wolf = new Wolf(this, this.nextId++, q);
        if (i === 0) this.emit("sfx", "wolf", q, 0); // hurlement de la meute
        wolf.prowl = prowl && { ...prowl };
        this.wolves.push(wolf);
        this.emit("wolf:added", wolf);
      }
      return;
    }
  }

  private deerTimer = 0;

  /** Le jour, du gibier broute près des forêts. */
  private updateDeer(dt: number) {
    for (const w of this.wolves) if (w.kind === "deer") w.update(dt);
    this.deerTimer -= dt;
    if (this.deerTimer > 0 || this.wolves.filter((w) => w.kind === "deer").length >= 5) return;
    this.deerTimer = 40000 + Math.random() * 30000;
    const w = this.world;
    const ours = this.villagers.filter((v) => v.recruited);
    for (let tries = 0; tries < 60; tries++) {
      const p = { x: Math.floor(Math.random() * w.terrain[0].length), y: Math.floor(Math.random() * w.terrain.length) };
      if (!w.isWalkable(p) || w.terrain[p.y][p.x] !== "grass") continue;
      if (ours.some((v) => Math.abs(v.tile.x - p.x) + Math.abs(v.tile.y - p.y) < 10)) continue;
      const deer = new Wolf(this, this.nextId++, p, "deer");
      this.wolves.push(deer);
      this.emit("wolf:added", deer);
      return;
    }
  }

  private wispTimer = 0;
  private werewolfNight = -1;

  /** Pleine lune : des loups-garous viennent au village. Près des forêts : des feux follets. */
  private updateNightCreatures(dt: number) {
    const day = this.clock.day;
    if (this.clock.fullMoon && this.clock.day >= 3 && this.werewolfNight !== day && this.clock.hour >= 22) {
      this.werewolfNight = day;
      const n = Math.min(3, 1 + Math.floor(day / 12));
      for (let i = 0; i < n; i++) this.spawnBeastFar("werewolf", 25, true);
      this.toast(`🌕 Pleine lune : ${n > 1 ? `${n} loups-garous rôdent` : "un loup-garou rôde"} ! Le feu ne les arrête pas`);
    }
    this.wispTimer -= dt;
    if (this.wispTimer <= 0) {
      this.wispTimer = 40000 + Math.random() * 40000;
      if (this.wolves.filter((w) => w.kind === "wisp").length < 3) this.spawnBeastFar("wisp", 12, false, true);
    }
  }

  /** Une créature loin des villageois (en forêt pour les feux follets), éventuellement en chasse vers le camp. */
  spawnBeastFar(kind: Beast, minDist: number, prowl: boolean, forest = false) {
    const w = this.world;
    const ours = this.villagers.filter((v) => v.recruited && !v.dead);
    for (let tries = 0; tries < 120; tries++) {
      const p = { x: Math.floor(Math.random() * w.terrain[0].length), y: Math.floor(Math.random() * w.terrain.length) };
      if (!w.isWalkable(p) || this.inLight(p)) continue;
      if (ours.some((v) => Math.abs(v.tile.x - p.x) + Math.abs(v.tile.y - p.y) < minDist)) continue;
      if (forest && ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => w.objectAt({ x: p.x + dx, y: p.y + dy })?.type === "tree")) continue;
      if (!this.reachableFromCamp(p)) continue;
      const b = new Wolf(this, this.nextId++, p, kind);
      if (prowl) b.prowl = this.villageCenter();
      this.wolves.push(b);
      this.emit("wolf:added", b);
      return b;
    }
    return null;
  }

  private trollTimer = 0;

  /** Un troll garde le fond du sous-sol (dès qu'une mine est ouverte) ; il revient 5 jours après sa mort. */
  private updateTroll(dt: number) {
    if (!this.entrances().length || this.wolves.some((w) => w.kind === "troll")) return;
    this.trollTimer -= dt;
    if (this.trollTimer > 0) return;
    this.trollTimer = MS_PER_GAME_HOUR * 24 * 5;
    const u = this.under;
    let best: Point | null = null;
    let bd = 0;
    for (let tries = 0; tries < 300; tries++) {
      const p = { x: Math.floor(Math.random() * u.terrain[0].length), y: Math.floor(Math.random() * u.terrain.length) };
      if (!u.isWalkable(p)) continue;
      const d = Math.min(...this.entrances().map((e) => Math.abs(e.x - p.x) + Math.abs(e.y - p.y)));
      if (d > bd) {
        bd = d;
        best = p;
      }
    }
    if (!best || bd < 15) return;
    const t = new Wolf(this, this.nextId++, best, "troll");
    this.wolves.push(t);
    this.emit("wolf:added", t);
  }

  private spawnSpider() {
    const u = this.under;
    const below = this.villagers.filter((v) => v.recruited && v.z === 1);
    for (let tries = 0; tries < 80; tries++) {
      const p = { x: Math.floor(Math.random() * u.terrain[0].length), y: Math.floor(Math.random() * u.terrain.length) };
      if (!u.isWalkable(p)) continue;
      if (this.entrances().some((s) => Math.abs(s.x - p.x) + Math.abs(s.y - p.y) < 8)) continue;
      if (below.some((v) => Math.abs(v.tile.x - p.x) + Math.abs(v.tile.y - p.y) < 12)) continue;
      const sp = new Wolf(this, this.nextId++, p, "spider");
      this.wolves.push(sp);
      this.emit("wolf:added", sp);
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

  wolfNear(p: Point, r = 1, z = 0) {
    return this.wolves.find((w) => !w.dead && w.z === z && Math.abs(w.tile.x - p.x) + Math.abs(w.tile.y - p.y) <= r);
  }

  /** La case est-elle éclairée par un feu de camp ? Les loups n'y entrent pas. */
  inLight(p: Point) {
    const fire = this.lights().some((b) => {
      const r = (BLUEPRINTS[b.type].light ?? 0) * 0.8;
      return Math.hypot(b.x - p.x, b.y - p.y) <= r;
    });
    return fire || this.mageLights().some((v) => Math.hypot(v.tile.x - p.x, v.tile.y - p.y) <= 3);
  }

  /** Les mages du village éclairent autour d'eux. */
  mageLights() {
    // seulement à la surface : la lueur d'un mage dans la mine ne se voit pas dehors
    return this.villagers.filter((v) => v.recruited && !v.dead && v.cls === "mage" && !v.sheltered && v.z === 0);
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
  harvest(p: Point, z = 0) {
    const L = this.layer(z);
    const o = L.objectAt(p);
    if (!o) return;
    if (o.type === "bush") {
      o.berries = false;
      o.regrowAt = this.clock.minutes + BUSH_REGROW_DAYS * 1440;
      this.emptyBushes.add(key(o));
      this.emit("object:changed", o);
    } else {
      L.objects.delete(key(o));
      this.emit("object:removed", key(o), z);
    }
  }

  // ---------- Bâtiments ----------

  addBuilding(type: BuildingType, x: number, y: number, built = false): Building {
    const bp = BLUEPRINTS[type];
    const b: Building = { id: this.nextId++, type, x, y, w: bp.w, h: bp.h, built, delivered: {}, storage: bp.storage ?? 0, occupant: null, hp: bp.hp };
    this.buildings.push(b);
    if (!bp.walkable) this.world.setBlocked(x, y, b.w, b.h, true);
    if (built && type === "stairs") this.world.setRamp(b);
    if (built && type === "mine") this.under.carve(b);
    this.emit("building:added", b);
    return b;
  }

  canPlace(type: BuildingType, x: number, y: number, ignore?: Building) {
    const { w, h } = BLUEPRINTS[type];
    if (type === "stairs" && (!this.world.inBounds({ x, y }) || !this.stairsOk(x, y))) return false;
    for (let j = y; j < y + h; j++) {
      for (let i = x; i < x + w; i++) {
        const p = { x: i, y: j };
        if (!this.world.inBounds(p) || this.world.terrain[j][i] === "water" || this.world.terrain[j][i] === "mountain") return false;
        if (this.world.heightAt(p) !== this.world.heightAt({ x, y })) return false; // tout le bâtiment sur la même hauteur
        if (this.world.objects.has(key(p)) || this.world.isBlocked(p)) return false;
        if (this.occupied(p)) return false;
        if (this.world.isRamp(p) || this.world.caves.some((c) => c.x === i && c.y === j)) return false; // ne pas boucher une rampe ou une grotte
        // Bâtiments praticables (entrée de mine, porte, champ, escalier…) : pas bloquants mais occupés
        if (this.buildings.some((b) => b !== ignore && i >= b.x && i < b.x + b.w && j >= b.y && j < b.y + b.h)) return false;
      }
    }
    return true;
  }

  completeBuilding(b: Building, thrifty = false) {
    if (b.upgrading) {
      b.upgrading = false;
      b.delivered = {};
      b.floors = floorsOf(b) + 1;
      const bp = BLUEPRINTS[b.type];
      if (bp.storage) b.storage = Math.round((b.starter ? 100 : bp.storage) * (1 + 0.75 * (b.floors - 1)));
      this.emit("building:changed", b);
      this.toast(`Étage terminé : ${bp.name} (${b.floors} étages)`);
      return;
    }
    b.built = true;
    this.emit("sfx", "build", { x: b.x, y: b.y }, 0);
    if (b.upgradeFrom) {
      // Amélioration terminée : nouvelle capacité, plus de trace de l'ancien type
      const bp = BLUEPRINTS[b.type];
      if (bp.storage) b.storage = Math.round(bp.storage * (1 + 0.75 * (floorsOf(b) - 1)));
      if (bp.hp) b.hp = bp.hp;
      this.toast(`Amélioration terminée : ${bp.name}`);
      delete b.upgradeFrom;
      delete b.upgradeCredit;
      delete b.upgradeRefund;
    }
    if (b.type === "mine") {
      this.under.carve(b);
      this.emit("under:changed");
    }
    if (b.type === "stairs") {
      this.world.setRamp(b);
      this.emit("terrain:changed", { x: b.x, y: b.y });
    }
    if (b.type === "hall" && b.owner === undefined && this.tier < 1) {
      this.tier = 1;
      this.toast("Ton campement devient un village ! Technologies débloquées à l'hôtel de ville");
    }
    b.delivered = {};
    this.emit("building:changed", b);
    let refund = "";
    const wasMove = !!b.relocated;
    b.relocated = false;
    if (thrifty && !wasMove) {
      const back: Bag = {};
      for (const [i, n] of Object.entries(BLUEPRINTS[b.type].cost)) back[i as keyof Bag] = Math.floor((n ?? 0) * 0.2);
      this.stock.add(back);
      refund = " (matériaux en partie récupérés)";
    }
    this.toast(`${BLUEPRINTS[b.type].name} terminé !${refund}`);
  }

  // ---------- Village : rang, équipe, technologies ----------

  has(t: TechId) {
    return this.techs.includes(t);
  }

  teamSize() {
    return this.villagers.filter((v) => v.recruited).length;
  }

  /** Taille maximale de l'équipe : selon le rang, +2 par étage de l'hôtel de ville. */
  teamCap() {
    const hall = this.hall();
    return TIERS[this.tier].cap + (hall?.built ? (floorsOf(hall) - 1) * 2 : 0);
  }

  /** Poser un meuble dans une maison (payé sur le stock). */
  placeFurniture(b: Building, slot: number, id: FurnitureId): string {
    const f = furnitureOf(b);
    if (!b.built || !isHouse(b)) return "Seules les maisons terminées se meublent";
    if (!FURNITURE[id]) return "Meuble inconnu";
    if (!Number.isInteger(slot) || slot < 0 || slot >= f.length) return "Emplacement invalide";
    if (f[slot]) return "Emplacement déjà occupé";
    const cost = FURNITURE[id].cost;
    if (!this.spend(cost)) return `Il manque ${bagToString(this.missingAll(cost))}`;
    f[slot] = id;
    this.emit("building:changed", b);
    return `Meuble installé : ${FURNITURE[id].name}`;
  }

  /** Retirer un meuble (matériaux rendus). */
  removeFurniture(b: Building, slot: number): string {
    const f = furnitureOf(b);
    const id = f[slot];
    if (!id) return "";
    const cost = FURNITURE[id].cost;
    const total = Object.values(cost).reduce((n, x) => n + (x ?? 0), 0);
    if (total > this.stock.free() && id !== "chest") return "Entrepôts pleins : impossible de reprendre le meuble";
    f[slot] = null;
    if (this.stock.overflowing() || !this.stock.fits(cost)) {
      f[slot] = id;
      return id === "chest" ? "Vide d'abord un peu le stock : ce coffre est plein" : "Entrepôts pleins : impossible de reprendre le meuble";
    }
    this.stock.add(cost);
    if (id === "bed") b.sleepers = (b.sleepers ?? []).slice(0, bedsOf(b));
    this.emit("building:changed", b);
    return `Meuble retiré : ${FURNITURE[id].name}`;
  }

  /** Lancer la construction d'un étage (les villageois apporteront les matériaux). */
  startFloor(b: Building): string {
    if (!canAddFloor(b)) return `${BLUEPRINTS[b.type].name} : pas d'étage possible`;
    const cost = floorCost(b);
    if (!this.canAfford(cost)) return `Il manque ${bagToString(this.missingAll(cost))} pour l'étage`;
    b.upgrading = true;
    b.delivered = {};
    this.emit("building:changed", b);
    return `Étage lancé : ${BLUEPRINTS[b.type].name} (${bagToString(cost)})`;
  }

  /** Nombre de maisons du joueur (cabane = 1, maison en pierre = 2). */
  houses() {
    return this.buildings.reduce((n, b) => n + (b.built && b.owner === undefined ? (BLUEPRINTS[b.type].houses ?? 0) * floorsOf(b) : 0), 0);
  }

  hall() {
    return this.buildings.find((b) => b.type === "hall" && b.owner === undefined);
  }

  /** Conditions du rang `t` : ce qu'on a et ce qu'il faut. */
  tierStatus(t: number) {
    const tier = TIERS[t];
    const req = tier?.req ?? { villagers: 0, houses: 0, techs: 0 };
    const items = [
      { label: "Villageois", have: this.teamSize(), need: req.villagers },
      { label: "Maisons", have: this.houses(), need: req.houses },
      { label: "Technologies", have: this.techs.length, need: req.techs },
    ];
    return { tier, items, ok: items.every((i) => i.have >= i.need), cost: tier?.cost ?? {} };
  }

  /** Peut-on poser ce plan ? (technologie, conditions de l'hôtel de ville) */
  /** Un escalier se pose au bord d'une falaise (une case voisine d'une autre hauteur). */
  stairsOk(x: number, y: number) {
    const w = this.world;
    const h = w.heightAt({ x, y });
    return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
      const n = { x: x + dx, y: y + dy };
      return w.inBounds(n) && w.terrain[n.y][n.x] !== "water" && w.terrain[n.y][n.x] !== "mountain" && w.heightAt(n) !== h;
    });
  }

  /** La couche demandée : 0 surface, 1 sous-sol. */
  layer(z: number) {
    return z === 1 ? this.under : this.world;
  }

  /** Entrées de mine terminées. */
  shafts() {
    return this.buildings.filter((b) => b.type === "mine" && b.built && b.owner === undefined);
  }

  /** Tous les passages entre surface et sous-sol : mines construites et grottes naturelles (même case sur les deux couches). */
  entrances(): Point[] {
    return [...this.shafts().map((b) => ({ x: b.x, y: b.y })), ...this.world.caves];
  }

  /** Creuser une case de roche (montagne en surface, paroi au sous-sol). */
  dig(p: Point, h: number, z = 0) {
    if (!this.layer(z).dig(p, h)) return false;
    this.dug.push({ x: p.x, y: p.y, h, z });
    this.emit("terrain:changed", p, z);
    return true;
  }

  canBuild(type: BuildingType): { ok: boolean; reason?: string } {
    const bp = BLUEPRINTS[type];
    if (bp.tech && !this.has(bp.tech)) return { ok: false, reason: `Technologie : ${TECHS[bp.tech].name}` };
    if (bp.tier && this.tier < bp.tier) return { ok: false, reason: `Rang ${TIERS[bp.tier].name} requis` };
    if (bp.workshopOf) {
      const [kind, id] = bp.workshopOf.split(":");
      // Cuisinier et Forgeron ne progressent qu'à leur atelier : il leur suffit d'être là.
      const need = kind === "job" && (id === "cook" || id === "smith") ? 0 : 2;
      // …ou un inconnu de cette spécialité qui nous fait déjà un peu confiance (on lui prépare son atelier)
      const ok = this.villagers.some((v) => (v.recruited || (!v.raider && v.trust >= 25)) && (kind === "job" ? v.levelInJob(id) >= 0 && (v.levelInJob(id) >= need || !v.recruited) : v.cls === id && (v.classLevel() >= need || !v.recruited)));
      const label = kind === "job" ? JOBS[id as JobId].name : CLASSES_NAME[id] ?? id;
      if (!ok) return { ok: false, reason: need ? `Il faut un ${label} niveau ${need} (ou un ${label} inconnu à 25 % de confiance)` : `Il faut un ${label} dans l'équipe` };
      if (this.buildings.some((b) => b.type === type && b.owner === undefined)) return { ok: false, reason: "Déjà construit" };
    }
    if (type === "hall") {
      if (this.hall()) return { ok: false, reason: "Déjà construit" };
      const st = this.tierStatus(1);
      const miss = st.items.filter((i) => i.have < i.need).map((i) => `${i.need} ${i.label.toLowerCase()}`);
      if (miss.length) return { ok: false, reason: `Il faut ${miss.join(" et ")}` };
    }
    return { ok: true };
  }

  /** Passer au rang suivant (Bourg, Ville) depuis l'hôtel de ville. */
  upgradeTier(): string {
    const next = this.tier + 1;
    if (!this.hall()?.built) return "Il faut d'abord un hôtel de ville terminé";
    if (next >= TIERS.length) return "Le village est déjà au rang maximal";
    const st = this.tierStatus(next);
    if (!st.ok) return `Conditions non remplies pour devenir ${st.tier.name}`;
    if (!this.spend(st.cost)) return `Il manque ${bagToString(this.missingAll(st.cost))}`;
    this.tier = next;
    return `Le village devient un ${st.tier.name} ! Équipe max : ${this.teamCap()}`;
  }

  techState(id: TechId): "done" | "running" | "available" | "locked" {
    if (this.has(id)) return "done";
    if (this.research?.id === id) return "running";
    const t = TECHS[id];
    if (this.tier < t.tier || (t.requires && !this.has(t.requires))) return "locked";
    return "available";
  }

  startResearch(id: TechId): string {
    const t = TECHS[id];
    if (!t) return `Technologie inconnue : ${id}`;
    if (!this.hall()?.built) return "Il faut un hôtel de ville terminé";
    if (this.research) return `Recherche déjà en cours : ${TECHS[this.research.id].name}`;
    const st = this.techState(id);
    if (st === "done") return `${t.name} : déjà connu`;
    if (st === "locked") return t.requires && !this.has(t.requires) ? `Il faut d'abord ${TECHS[t.requires].name}` : `Il faut un village de rang ${TIERS[t.tier].name}`;
    if (!this.spend(t.cost)) return `Il manque ${bagToString(this.missingAll(t.cost))}`;
    this.research = { id, left: t.hours * MS_PER_GAME_HOUR };
    return `Recherche lancée : ${t.name} (${t.hours} h)`;
  }

  /** Recherches, champs et tours de guet. */
  private updateVillage(dt: number) {
    if (this.research) {
      this.research.left -= dt * (1 + this.council.researchBonus());
      if (this.research.left <= 0) {
        const id = this.research.id;
        this.techs.push(id);
        this.research = null;
        this.toast(`Recherche terminée : ${TECHS[id].name}`);
      }
    }
    this.fieldTimer += dt;
    if (this.fieldTimer >= MS_PER_GAME_HOUR) {
      this.fieldTimer -= MS_PER_GAME_HOUR;
      if (this.clock.season !== 3) {
        const fields = this.buildings.filter((b) => b.built && b.type === "field" && b.owner === undefined).length;
        if (fields) this.stock.add({ food: fields });
      }
    }
    for (const b of this.buildings) {
      if (!b.built || b.type !== "tower" || b.owner !== undefined) continue;
      const cd = (this.towerCd.get(b.id) ?? 0) - dt;
      if (cd > 0) {
        this.towerCd.set(b.id, cd);
        continue;
      }
      const wolf = this.wolfNear({ x: b.x, y: b.y }, 5 + this.world.heightAt(b));
      if (!wolf) {
        this.towerCd.set(b.id, 300);
        continue;
      }
      this.towerCd.set(b.id, 1500);
      this.emit("fx", { kind: "arrow", from: { x: b.x, y: b.y }, to: wolf.tile });
      wolf.hurt(8);
    }
  }

  // ---------- Chantiers : déplacer, annuler ----------

  /** Déplace un chantier, ou un bâtiment déplaçable (il redevient un chantier, matériaux déjà sur place). */
  relocate(b: Building, x: number, y: number): boolean {
    if (b.upgradeFrom) return false; // pas pendant une amélioration
    const blocks = !BLUEPRINTS[b.type].walkable;
    this.world.setBlocked(b.x, b.y, b.w, b.h, false);
    if (!this.canPlace(b.type, x, y, b)) {
      if (blocks) this.world.setBlocked(b.x, b.y, b.w, b.h, true);
      return false;
    }
    if (b.built) {
      b.built = false;
      b.relocated = true;
      b.delivered = { ...BLUEPRINTS[b.type].cost };
      if (b.occupant !== null) b.occupant = null;
      b.sleepers = [];
    }
    b.x = x;
    b.y = y;
    if (blocks) this.world.setBlocked(x, y, b.w, b.h, true);
    this.emit("building:moved", b);
    return true;
  }

  /** Ce qu'il reste à aller chercher pour un chantier, moins ce que les autres y apportent déjà. */
  stillNeeded(b: Building, me: Villager): Bag {
    const need = remaining(b);
    for (const v of this.villagers) {
      if (v === me) continue;
      const busy = [v.current, ...v.queue].some((o) => o?.kind === "build" && o.site === b.id);
      if (!busy) continue;
      for (const i of ITEM_LIST) need[i] = Math.max(0, (need[i] ?? 0) - v.inv.count(i));
    }
    for (const i of ITEM_LIST) if (!need[i]) delete need[i];
    return need;
  }

  /** Personne (villageois ou loup) sur cette case ? */
  occupied(p: Point, z = 0) {
    return (
      this.villagers.some((v) => !v.dead && v.z === z && v.tile.x === p.x && v.tile.y === p.y) ||
      this.wolves.some((w) => !w.dead && w.z === z && w.tile.x === p.x && w.tile.y === p.y)
    );
  }

  /** Annule un chantier : les matériaux livrés retournent au stock. */
  cancelSite(b: Building): boolean {
    if (!b.built && b.upgradeFrom) {
      // Annuler une amélioration : l'ancien bâtiment revient, on rend ce qui a été apporté en plus
      const extra: Bag = {};
      for (const i of ITEM_LIST) {
        const n = (b.delivered[i] ?? 0) - (b.upgradeCredit?.[i] ?? 0);
        if (n > 0) extra[i] = n;
      }
      if (!this.stock.fits(extra)) return false;
      // Les matériaux récupérés reprennent leur place dans l'ancien bâtiment
      if (b.upgradeRefund && !this.spend(b.upgradeRefund)) return false;
      this.stock.add(extra);
      b.type = b.upgradeFrom;
      b.built = true;
      b.delivered = {};
      delete b.upgradeFrom;
      delete b.upgradeCredit;
      delete b.upgradeRefund;
      this.emit("building:changed", b);
      return true;
    }
    // Pas de place pour reprendre les matériaux : on refuse plutôt que de les perdre
    if (!this.stock.fits(b.delivered)) return false;
    if (b.upgrading) {
      // Annuler un étage : les matériaux livrés reviennent, le bâtiment reste
      this.stock.add(b.delivered);
      b.upgrading = false;
      b.delivered = {};
      this.emit("building:changed", b);
      return true;
    }
    if (b.built) return false;
    this.stock.add(b.delivered);
    this.buildings = this.buildings.filter((x) => x !== b);
    if (!BLUEPRINTS[b.type].walkable) this.world.setBlocked(b.x, b.y, b.w, b.h, false);
    this.emit("building:removed", b);
    return true;
  }

  /** Éléments déjà visés par un ordre de récolte (pour que deux personnages ne se disputent pas le même arbre). */
  claimedTargets() {
    const out = new Set<string>();
    for (const v of this.villagers) {
      for (const o of [v.current, ...v.queue]) if (o?.kind === "harvest" || o?.kind === "dig") out.add(`${o.z ?? 0}:${key(o.at)}`);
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
    return this.nearest(this.buildings.filter((b) => b.built && b.storage > 0 && b.owner === undefined), from);
  }

  freeBed(from: Point) {
    return this.nearest(
      this.buildings.filter((b) => b.built && isHouse(b) && (b.sleepers?.length ?? 0) < bedsOf(b) && b.owner === undefined),
      from,
    );
  }

  lights() {
    return this.buildings.filter((b) => b.built && BLUEPRINTS[b.type].light);
  }

  /** Feux du village (pas ceux des hameaux voisins), le plus proche de `from` en premier. */
  ownLights(from: Point) {
    return this.lights().filter((b) => b.owner === undefined).sort((a, b) => Math.abs(a.x - from.x) + Math.abs(a.y - from.y) - (Math.abs(b.x - from.x) + Math.abs(b.y - from.y)));
  }

  foodAvailable(v: Villager) {
    return v.inv.count("food") + v.inv.count("meal") > 0 || (this.stock.items.food + this.stock.items.meal > 0 && !!this.nearestStorage(v.tile));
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
      evolution: this.evolution,
      evoTimer: this.evo.timer,
      treeCap: this.treeCap,
      hamlets: this.hamlets.map((h) => ({ ...h })),
      dens: this.dens.map((d) => ({ ...d })),
      techs: [...this.techs],
      research: this.research ? { ...this.research } : null,
      tier: this.tier,
      dug: [...this.dug],
      underObjects: [...this.under.objects.values()],
      nextRaidDay: this.nextRaidDay,
      tools: { ...this.tools },
      craftQueue: [...this.craftQueue],
      armory: { ...this.armory },
      spareState: { ...this.spareState },
      leaders: { ...this.council.leaders },
      explored: this.fog.serialize(),
      sites: this.sites.map((x) => ({ ...x })),
      graves: this.graves.map((x) => ({ ...x })),
      coins: this.coins,
      blessUntil: this.blessUntil,
      werewolfNight: this.werewolfNight,
      trollTimer: this.trollTimer,
      mapW: MAP_W,
      mapH: MAP_H,
      beasts: this.wolves.filter((w) => !w.dead).map((w) => ({ id: w.id, kind: w.kind, x: w.tile.x, y: w.tile.y, z: w.z, hp: w.hp })),
    };
  }
}
