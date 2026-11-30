import { type Bag, ITEM_LIST } from "./items";

export type BuildingType = "stock" | "campfire" | "hut";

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
  /** Rayon de lumière la nuit, en tuiles. */
  light?: number;
}

export const BLUEPRINTS: Record<BuildingType, Blueprint> = {
  stock: { name: "Entrepôt", desc: "+150 places de stockage", w: 1, h: 1, cost: { wood: 12 }, workMs: 5000, texture: "b-stock", storage: 150 },
  campfire: { name: "Feu de camp", desc: "Éclaire les alentours la nuit", w: 1, h: 1, cost: { wood: 6, stone: 4 }, workMs: 3000, texture: "b-campfire", light: 5 },
  hut: { name: "Cabane", desc: "Un lit : on y dort mieux et plus vite", w: 2, h: 2, cost: { wood: 24, stone: 8 }, workMs: 9000, texture: "b-hut" },
};

export const BUILD_ORDER: BuildingType[] = ["stock", "campfire", "hut"];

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
  /** Personnage qui occupe le lit (cabane). */
  occupant: number | null;
  /** La caisse de départ. */
  starter?: boolean;
  /** Bâtiment d'un hameau indépendant (id du hameau) ; absent = au joueur. */
  owner?: number;
}

/** Matériaux qu'il reste à apporter sur le chantier. */
export function remaining(b: Building): Bag {
  const cost = BLUEPRINTS[b.type].cost;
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
