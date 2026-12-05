import { type Bag, type Item, ITEM_LIST } from "./items";
import type { TechId } from "./tech";

export type BuildingType = "stock" | "campfire" | "hut" | "hall" | "field" | "palisade" | "bigstock" | "tower" | "stonehouse" | "stairs" | "mine" | "stonewall" | "gate" | "longhouse" | "manor" | "woodpile" | "stoneyard" | "granary" | "vault" | WorkshopType;

/** Ateliers : un par spécialité (métier ou classe), ils débloquent le rang 2 de son arbre. */
export type WorkshopType =
  | "sawmill" | "quarry" | "herbalist" | "carpentry" | "barn" | "lodge" | "kitchen" | "forge" | "library" | "grove"
  | "barracks" | "archery" | "arcane" | "chapel";

export interface Blueprint {
  name: string;
  desc: string;
  w: number;
  h: number;
  cost: Bag;
  /** Temps de travail (ms à vitesse x1). */
  workMs: number;
  texture: string;
  storage?: number;
  /** Entrepôt spécialisé : n'accepte qu'une catégorie. */
  storeKind?: "wood" | "stone" | "food" | "goods";
  /** Rayon de lumière la nuit, en tuiles. */
  light?: number;
  /** Technologie nécessaire. */
  tech?: TechId;
  /** Peut être déplacé une fois construit. */
  movable?: boolean;
  /** Compte comme N maisons (conditions du village). */
  houses?: number;
  /** On peut marcher dessus (escalier) : ne bloque pas la case. */
  walkable?: boolean;
  /** Nombre d'étages maximal (1 = pas d'étage possible). */
  maxFloors?: number;
  /** Durabilité (remparts) : les pillards peuvent l'abattre. */
  hp?: number;
  /** Porte : tes villageois passent, les ennemis non. */
  gate?: boolean;
  /** Rang du village requis (1 Village, 2 Bourg). */
  tier?: number;
  /** Atelier d'une spécialité : il faut un personnage de niveau 2 dans celle-ci pour le bâtir. */
  workshopOf?: string;
}

export const BLUEPRINTS: Record<BuildingType, Blueprint> = {
  stock: { name: "Entrepôt", desc: "+150 places de stockage", w: 1, h: 1, cost: { wood: 12 }, workMs: 5000, texture: "b-stock", storage: 150, movable: true , maxFloors: 2 },
  campfire: { name: "Feu de camp", desc: "Éclaire la nuit, tient les loups à distance", w: 1, h: 1, cost: { wood: 6, stone: 4 }, workMs: 3000, texture: "b-campfire", light: 5, movable: true },
  hut: { name: "Cabane", desc: "Une maison avec un lit", w: 2, h: 2, cost: { wood: 24, stone: 8 }, workMs: 9000, texture: "b-hut", houses: 1 , maxFloors: 3 },
  hall: { name: "Hôtel de ville", desc: "Fait du camp un village : technologies, équipe plus grande", w: 3, h: 2, cost: { wood: 40, stone: 20 }, workMs: 15000, texture: "b-hall", storage: 50 , maxFloors: 2 },
  field: { name: "Champ", desc: "Produit 1 nourriture par heure (sauf en hiver)", w: 1, h: 1, cost: { wood: 8 }, workMs: 3000, texture: "b-field", tech: "agriculture", movable: true },
  palisade: { name: "Palissade", desc: "Mur de bois (60 PV) : bloque loups et pillards", w: 1, h: 1, cost: { wood: 3 }, workMs: 1200, texture: "b-palisade", tech: "palisade", movable: true, hp: 60 },
  longhouse: { name: "Grande maison", desc: "Maison 3×2 : 2 maisons, 6 meubles par étage", w: 3, h: 2, cost: { plank: 10, wood: 10, stone: 16 }, workMs: 14000, texture: "b-longhouse", houses: 2, maxFloors: 2, tier: 1 },
  manor: { name: "Manoir", desc: "Maison 3×3 : 3 maisons, 9 meubles par étage", w: 3, h: 3, cost: { plank: 15, block: 12, wood: 15, iron: 5 }, workMs: 20000, texture: "b-manor", houses: 3, maxFloors: 2, tier: 2 },
  sawmill: { name: "Scierie", desc: "Atelier du Bûcheron", w: 2, h: 2, cost: { wood: 20, stone: 6 }, workMs: 9000, texture: "b-ws-sawmill", workshopOf: "job:lumberjack" },
  quarry: { name: "Taillerie", desc: "Atelier du Mineur", w: 2, h: 2, cost: { wood: 12, stone: 16 }, workMs: 9000, texture: "b-ws-quarry", workshopOf: "job:miner" },
  herbalist: { name: "Herboristerie", desc: "Atelier du Cueilleur", w: 2, h: 2, cost: { wood: 18, stone: 4 }, workMs: 9000, texture: "b-ws-herbalist", workshopOf: "job:gatherer" },
  carpentry: { name: "Charpenterie", desc: "Atelier du Bâtisseur", w: 2, h: 2, cost: { wood: 24, stone: 8 }, workMs: 9000, texture: "b-ws-carpentry", workshopOf: "job:builder" },
  barn: { name: "Grange", desc: "Atelier du Fermier", w: 2, h: 2, cost: { wood: 24, stone: 4 }, workMs: 9000, texture: "b-ws-barn", workshopOf: "job:farmer" },
  lodge: { name: "Pavillon de chasse", desc: "Atelier du Chasseur", w: 2, h: 2, cost: { wood: 20, stone: 4 }, workMs: 9000, texture: "b-ws-lodge", workshopOf: "job:hunter" },
  kitchen: { name: "Cuisine", desc: "Atelier du Cuisinier : repas", w: 2, h: 2, cost: { wood: 14, stone: 14 }, workMs: 9000, texture: "b-ws-kitchen", workshopOf: "job:cook" },
  forge: { name: "Forge", desc: "Atelier du Forgeron : outils", w: 2, h: 2, cost: { wood: 12, stone: 20 }, workMs: 9000, texture: "b-ws-forge", workshopOf: "job:smith" },
  library: { name: "Bibliothèque", desc: "Atelier de l'Érudit", w: 2, h: 2, cost: { wood: 24, stone: 12 }, workMs: 9000, texture: "b-ws-library", workshopOf: "job:scholar" },
  grove: { name: "Cercle druidique", desc: "Atelier du Druide", w: 2, h: 2, cost: { wood: 10, stone: 14 }, workMs: 9000, texture: "b-ws-grove", workshopOf: "job:druid" },
  barracks: { name: "Caserne", desc: "Atelier du Guerrier", w: 2, h: 2, cost: { wood: 20, stone: 16 }, workMs: 9000, texture: "b-ws-barracks", workshopOf: "class:warrior" },
  archery: { name: "Archerie", desc: "Atelier du Rôdeur", w: 2, h: 2, cost: { wood: 24, stone: 6 }, workMs: 9000, texture: "b-ws-archery", workshopOf: "class:ranger" },
  arcane: { name: "Tour arcanique", desc: "Atelier du Mage", w: 2, h: 2, cost: { wood: 12, stone: 24 }, workMs: 9000, texture: "b-ws-arcane", workshopOf: "class:mage" },
  chapel: { name: "Chapelle", desc: "Atelier du Clerc", w: 2, h: 2, cost: { wood: 16, stone: 20 }, workMs: 9000, texture: "b-ws-chapel", workshopOf: "class:cleric" },
  stonewall: { name: "Mur de pierre", desc: "Rempart solide (160 PV)", w: 1, h: 1, cost: { block: 2 }, workMs: 2500, texture: "b-stonewall", tech: "masonry", hp: 160 },
  gate: { name: "Porte", desc: "Tes villageois passent, les ennemis non (100 PV)", w: 1, h: 1, cost: { wood: 8, stone: 2 }, workMs: 2500, texture: "b-gate", tech: "palisade", walkable: true, gate: true, hp: 100 },
  woodpile: { name: "Bûcher", desc: "+250 places, bois et planches seulement", w: 1, h: 1, cost: { wood: 10 }, workMs: 4000, texture: "b-woodpile", storage: 250, storeKind: "wood", movable: true },
  stoneyard: { name: "Dépôt de pierre", desc: "+250 places, pierre et pierre taillée seulement", w: 1, h: 1, cost: { wood: 8, stone: 6 }, workMs: 4000, texture: "b-stoneyard", storage: 250, storeKind: "stone", movable: true },
  granary: { name: "Grenier", desc: "+200 places de nourriture ; ce qui y est stocké ne pourrit pas", w: 1, h: 1, cost: { wood: 20, stone: 8 }, workMs: 7000, texture: "b-granary", storage: 200, storeKind: "food", tech: "agriculture", movable: true },
  vault: { name: "Réserve", desc: "+150 places : fer, or, peaux", w: 1, h: 1, cost: { wood: 12, stone: 12 }, workMs: 6000, texture: "b-vault", storage: 150, storeKind: "goods", movable: true },
  bigstock: { name: "Grand entrepôt", desc: "+400 places de stockage", w: 1, h: 1, cost: { wood: 30, stone: 10 }, workMs: 8000, texture: "b-bigstock", storage: 400, tech: "granary", movable: true , maxFloors: 2 },
  tower: { name: "Tour de guet", desc: "Tire sur les loups à 5 cases, éclaire un peu", w: 1, h: 1, cost: { wood: 20, stone: 15 }, workMs: 9000, texture: "b-tower", light: 2.5, tech: "watchtower", movable: true },
  mine: { name: "Entrée de mine", desc: "Descend au sous-sol : grottes, fer, or (et araignées)", w: 1, h: 1, cost: { wood: 15, stone: 5 }, workMs: 6000, texture: "b-mine", walkable: true },
  stairs: { name: "Escalier", desc: "Relie la plaine et un plateau (à poser au bord d'une falaise)", w: 1, h: 1, cost: { stone: 6 }, workMs: 4000, texture: "b-stairs", walkable: true },
  stonehouse: { name: "Maison en pierre", desc: "Compte pour 2 maisons, avec un lit", w: 2, h: 2, cost: { wood: 20, stone: 30 }, workMs: 12000, texture: "b-stonehouse", houses: 2, tech: "masonry" , maxFloors: 3 },
};

export const BUILD_ORDER: BuildingType[] = ["stock", "campfire", "hut", "hall", "stairs", "mine", "field", "palisade", "bigstock", "tower", "stonehouse", "longhouse", "manor", "stonewall", "gate"];
export const WORKSHOPS: WorkshopType[] = ["sawmill", "quarry", "herbalist", "carpentry", "barn", "lodge", "kitchen", "forge", "library", "grove", "barracks", "archery", "arcane", "chapel"];
export const WORKSHOP_COLORS: Record<WorkshopType, string> = {sawmill: "#9b6b3d", quarry: "#7f858b", herbalist: "#5aa05a", carpentry: "#c9a77c", barn: "#c0392b", lodge: "#6b4423", kitchen: "#e8662c", forge: "#3e2d3c", library: "#3b5f9a", grove: "#2d6a2f", barracks: "#8e2a20", archery: "#3c8a3f", arcane: "#7b4fb3", chapel: "#e9c46a"};

export interface Building {
  id: number;
  type: BuildingType;
  x: number;
  y: number;
  w: number;
  h: number;
  built: boolean;
  /** Matériaux déjà livrés sur le chantier. */
  delivered: Bag;
  /** Capacité de stockage (0 si ce n'est pas un entrepôt). */
  storage: number;
  /** Plan posé par un leader (ex. « steward »). */
  planner?: string;
  /** Amélioration sur place en cours : type d'origine et matériaux repris de l'ancien bâtiment. */
  upgradeFrom?: BuildingType;
  upgradeCredit?: Partial<Record<Item, number>>;
  upgradeRefund?: Partial<Record<Item, number>>;
  /** Bâtiment d'un hameau déjà aperçu (sinon caché par le brouillard). */
  seen?: boolean;
  /** Personnages qui dorment ici (un lit par étage). */
  occupant: number | null;
  sleepers?: number[];
  /** Nombre d'étages (1 par défaut). */
  floors?: number;
  /** Un étage est en construction (le bâtiment reste utilisable). */
  upgrading?: boolean;
  /** Durabilité actuelle (remparts). */
  hp?: number;
  /** Champ : dernière minute de jeu où un fermier l'a entretenu. */
  tendedAt?: number;
  /** Meubles (maisons) : un emplacement par case et par étage. */
  furniture?: (FurnitureId | null)[];
  /** La caisse de départ. */
  starter?: boolean;
  /** Bâtiment d'un hameau indépendant (id du hameau) ; absent = au joueur. */
  owner?: number;
  /** Chantier issu d'un déplacement (pas de remboursement « Économe » à la fin). */
  relocated?: boolean;
}

/** Coût d'un étage supplémentaire : 60 % du bâtiment, +20 % par étage déjà construit, plus un peu de pierre. */
export function floorCost(b: Building): Bag {
  const base = BLUEPRINTS[b.type].cost;
  const f = 0.6 + 0.2 * ((b.floors ?? 1) - 1);
  const out: Bag = {};
  for (const i of ITEM_LIST) if (base[i]) out[i] = Math.ceil((base[i] ?? 0) * f);
  out.stone = (out.stone ?? 0) + 4;
  return out;
}

export const floorsOf = (b: Building) => b.floors ?? 1;

// ---------- Intérieurs : meubles ----------

export type FurnitureId = "bed" | "chest" | "table" | "chair" | "fireplace";
export const FURNITURE: Record<FurnitureId, { name: string; desc: string; cost: Bag; texture: string; comfort?: number }> = {
  bed: { name: "Lit", desc: "Un dormeur de plus", cost: { wood: 8 }, texture: "f-bed" },
  chest: { name: "Coffre", desc: "+40 places de stockage", cost: { wood: 6 }, texture: "f-chest" },
  table: { name: "Table", desc: "Confort +10 %", cost: { wood: 6 }, texture: "f-table", comfort: 0.1 },
  chair: { name: "Chaise", desc: "Confort +5 %", cost: { wood: 3 }, texture: "f-chair", comfort: 0.05 },
  fireplace: { name: "Cheminée", desc: "Confort +15 %", cost: { stone: 10 }, texture: "f-fireplace", comfort: 0.15 },
};
export const FURNITURE_LIST = Object.keys(FURNITURE) as FurnitureId[];

export const isHouse = (b: Building) => (BLUEPRINTS[b.type].houses ?? 0) > 0;
/** Emplacements de meubles par étage : une case au sol = un emplacement. */
export const slotsPerFloor = (b: Building) => b.w * b.h;
export function furnitureOf(b: Building) {
  const n = slotsPerFloor(b) * (b.floors ?? 1);
  const f = b.furniture ?? [];
  while (f.length < n) f.push(null);
  b.furniture = f;
  return f;
}
export const countFurniture = (b: Building, id: FurnitureId) => (b.furniture ?? []).filter((x) => x === id).length;
/** Lits : un par étage, plus les lits posés. */
export const bedsOf = (b: Building) => (b.floors ?? 1) + countFurniture(b, "bed");
/** Confort (sommeil plus réparateur), plafonné à +50 %. */
export const comfortOf = (b: Building) => Math.min(0.5, (b.furniture ?? []).reduce((n, x) => n + (x ? FURNITURE[x].comfort ?? 0 : 0), 0));
export const maxHp = (b: Building) => BLUEPRINTS[b.type].hp ?? 0;
/** Coût d'une réparation : un quart du coût (au moins 1). */
/** Améliorations sur place : l'ancien bâtiment n'est pas perdu, ses matériaux comptent pour le nouveau. */
export const UPGRADES: Partial<Record<BuildingType, BuildingType>> = { palisade: "stonewall", hut: "stonehouse", stock: "bigstock" };

export function repairCost(b: Building): Bag {
  const out: Bag = {};
  for (const i of ITEM_LIST) {
    const n = BLUEPRINTS[b.type].cost[i];
    if (n) out[i] = Math.max(1, Math.ceil(n / 4));
  }
  return out;
}
export const canAddFloor = (b: Building) => b.built && !b.upgrading && floorsOf(b) < (BLUEPRINTS[b.type].maxFloors ?? 1);

/** Texture selon le nombre d'étages. */
export const buildingTexture = (b: Building) => (floorsOf(b) > 1 ? `${BLUEPRINTS[b.type].texture}-f${floorsOf(b)}` : BLUEPRINTS[b.type].texture);

/** Matériaux qu'il reste à apporter sur le chantier (ou pour l'étage en construction). */
export function remaining(b: Building): Bag {
  const cost = b.upgrading ? floorCost(b) : BLUEPRINTS[b.type].cost;
  const out: Bag = {};
  for (const i of ITEM_LIST) {
    const m = (cost[i] ?? 0) - (b.delivered[i] ?? 0);
    if (m > 0) out[i] = m;
  }
  return out;
}

export function buildingName(b: Building) {
  return b.starter ? "Caisse de départ" : BLUEPRINTS[b.type].name;
}
