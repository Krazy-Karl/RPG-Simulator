import type { Bag } from "./items";

/** Technologies : recherchées à l'hôtel de ville, elles débloquent bâtiments et bonus. */
export type TechId = "iron_tools" | "agriculture" | "palisade" | "medicine" | "granary" | "watchtower" | "forge" | "masonry";

export interface Tech {
  name: string;
  desc: string;
  /** Rang du village requis : 1 = Village, 2 = Bourg. */
  tier: 1 | 2;
  cost: Bag;
  /** Durée de recherche en heures de jeu. */
  hours: number;
  requires?: TechId;
}

export const TECHS: Record<TechId, Tech> = {
  iron_tools: { name: "Outils en fer", desc: "Tout le monde récolte 20 % plus vite", tier: 1, cost: { wood: 20, stone: 15 }, hours: 4 },
  agriculture: { name: "Agriculture", desc: "Débloque le Champ (nourriture chaque heure)", tier: 1, cost: { wood: 25, food: 10 }, hours: 4 },
  palisade: { name: "Palissades", desc: "Débloque la Palissade (bloque les loups)", tier: 1, cost: { wood: 20 }, hours: 3 },
  medicine: { name: "Médecine", desc: "Soins +50 %, les morts reviennent plus vite", tier: 1, cost: { food: 15, wood: 10 }, hours: 5 },
  granary: { name: "Grenier", desc: "Débloque le Grand entrepôt (+400)", tier: 2, cost: { wood: 40, stone: 20 }, hours: 6 },
  watchtower: { name: "Tour de guet", desc: "Débloque la Tour (tire sur les loups)", tier: 2, cost: { wood: 40, stone: 30, iron: 5 }, hours: 6, requires: "palisade" },
  forge: { name: "Forge", desc: "Armes et armures en fer (épée, hache de guerre, mailles, plates)", tier: 2, cost: { stone: 50, wood: 20, iron: 10 }, hours: 6, requires: "iron_tools" },
  masonry: { name: "Maçonnerie", desc: "Débloque la Maison en pierre (compte pour 2 maisons)", tier: 2, cost: { stone: 40 }, hours: 6 },
};
export const TECH_LIST = Object.keys(TECHS) as TechId[];

/** Rangs du village : chacun fixe la taille maximale de l'équipe et a ses conditions. */
export interface Tier {
  name: string;
  cap: number;
  req?: { villagers: number; houses: number; techs: number };
  cost?: Bag;
}

export const TIERS: Tier[] = [
  { name: "Campement", cap: 3 },
  { name: "Village", cap: 6, req: { villagers: 3, houses: 2, techs: 0 }, cost: { wood: 40, stone: 20 } },
  { name: "Bourg", cap: 10, req: { villagers: 5, houses: 4, techs: 3 }, cost: { wood: 80, stone: 50 } },
  { name: "Ville", cap: 15, req: { villagers: 8, houses: 6, techs: 6 }, cost: { wood: 150, stone: 100, food: 40, gold: 10 } },
];
