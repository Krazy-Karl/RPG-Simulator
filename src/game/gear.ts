/** Équipement : armes et armures fabriquées puis distribuées automatiquement (combattants d'abord). */
import type { Bag } from "./items";
import { type ToolId, TOOLS } from "./jobs";

export type WeaponId = "club" | "spear" | "shortbow" | "blade" | "waraxe" | "warbow" | "greatsword" | "magestaff" | "grimoire" | "mace" | "sceptre";
export type ArmorId = "hidearmor" | "mail" | "plate";
export type BagId = "hidebag" | "leatherbag" | "provisions" | "minerbag" | "voidbag";
export type TrinketId = "fangamulet" | "gemring" | "manacharm";
export type GearId = WeaponId | ArmorId | BagId | TrinketId;

export interface Weapon {
  name: string; dmg: number; ms: number; range: number; cost: Bag; forge: boolean; workMs: number;
  /** Arme magique : projectiles de lumière (×1,5 contre les créatures de la nuit). */
  magic?: boolean;
  /** Renforce la capacité de classe (boule de feu, soins) de +x. */
  power?: number;
  /** Réservée à certaines classes (bâtons, grimoires, sceptres). */
  only?: string[];
  /** Fabriquée dans un atelier précis (Tour arcanique, Chapelle) au lieu de la forge. */
  where?: "arcane" | "chapel";
}
export interface BagGear { name: string; slots: number; desc: string; cost: Bag; forge: boolean; workMs: number; tier: 1 | 2 }
export interface Armor { name: string; armor: number; cost: Bag; forge: boolean; workMs: number }

/** À mains nues : de quoi chasser un pillard, pas un loup (45 PV). */
export const UNARMED = { name: "Mains nues", dmg: 3, ms: 900, range: 1 };

export const WEAPONS: Record<WeaponId, Weapon> = {
  club: { name: "Gourdin", dmg: 7, ms: 1000, range: 1, cost: { wood: 6 }, forge: false, workMs: 0 },
  spear: { name: "Lance", dmg: 10, ms: 1000, range: 1, cost: { wood: 5, stone: 3 }, forge: false, workMs: 0 },
  shortbow: { name: "Arc court", dmg: 8, ms: 1100, range: 4, cost: { wood: 8, hide: 1 }, forge: false, workMs: 0 },
  blade: { name: "Épée de fer", dmg: 15, ms: 900, range: 1, cost: { iron: 4, wood: 2 }, forge: true, workMs: 6000 },
  waraxe: { name: "Hache de guerre", dmg: 21, ms: 1300, range: 1, cost: { iron: 5, wood: 3 }, forge: true, workMs: 7000 },
  // Guerrier
  greatsword: { name: "Espadon", dmg: 28, ms: 1400, range: 1, cost: { iron: 8, gold: 1, wood: 2 }, forge: true, workMs: 9000, only: ["warrior"] },
  // Rôdeur
  warbow: { name: "Arc de guerre", dmg: 13, ms: 1100, range: 5, cost: { wood: 10, resin: 2, hide: 1 }, forge: false, workMs: 0, only: ["ranger"] },
  // Mage
  magestaff: { name: "Bâton de mage", dmg: 9, ms: 1000, range: 4, cost: { wood: 5, mana: 1 }, forge: false, workMs: 0, magic: true, power: 0.25, only: ["mage"], where: "arcane" },
  grimoire: { name: "Grimoire des flammes", dmg: 13, ms: 1100, range: 5, cost: { mana: 3, gem: 1, hide: 2 }, forge: false, workMs: 0, magic: true, power: 0.6, only: ["mage"], where: "arcane" },
  // Clerc
  mace: { name: "Masse bénie", dmg: 12, ms: 1000, range: 1, cost: { iron: 3, wood: 2 }, forge: true, workMs: 6000, power: 0.25, only: ["cleric"] },
  sceptre: { name: "Sceptre sacré", dmg: 9, ms: 1000, range: 3, cost: { gold: 1, mana: 1, wood: 2 }, forge: false, workMs: 0, magic: true, power: 0.6, only: ["cleric"], where: "chapel" },
};
export const ARMORS: Record<ArmorId, Armor> = {
  hidearmor: { name: "Armure de peau", armor: 0.2, cost: { hide: 3 }, forge: false, workMs: 0 },
  mail: { name: "Cotte de mailles", armor: 0.4, cost: { iron: 6 }, forge: true, workMs: 8000 },
  plate: { name: "Armure de plates", armor: 0.55, cost: { iron: 10, gold: 1 }, forge: true, workMs: 10000 },
};
/** Sacs : niveau 1 = plus de place ; niveau 2 = sacs spéciaux. */
export const BAGS: Record<BagId, BagGear> = {
  hidebag: { name: "Sac en peau", slots: 2, desc: "+2 places", cost: { hide: 3 }, forge: false, workMs: 0, tier: 1 },
  leatherbag: { name: "Sac de cuir renforcé", slots: 4, desc: "+4 places", cost: { hide: 5, resin: 1 }, forge: false, workMs: 0, tier: 1 },
  provisions: { name: "Besace de provisions", slots: 2, desc: "+2 places, faim −30 %, la nourriture y reste fraîche", cost: { hide: 3, herb: 2 }, forge: false, workMs: 0, tier: 2 },
  minerbag: { name: "Besace de mineur", slots: 2, desc: "+2 places, piles de pierre et minerais ×2", cost: { hide: 4, iron: 2 }, forge: false, workMs: 0, tier: 2 },
  voidbag: { name: "Sac sans fond", slots: 6, desc: "+6 places (enchanté)", cost: { hide: 4, mana: 2, gem: 1 }, forge: false, workMs: 0, tier: 2 },
};
export const BAG_LIST = Object.keys(BAGS) as BagId[];

/** Bijoux (mi-fantastiques) : un par personne. */
export interface Trinket { name: string; desc: string; mods: { dmg?: number; hp?: number; energy?: number }; cost: Bag; forge: boolean; workMs: number }
export const TRINKETS: Record<TrinketId, Trinket> = {
  fangamulet: { name: "Amulette de crocs", desc: "+15 % de dégâts", mods: { dmg: 0.15 }, cost: { fang: 3, resin: 1 }, forge: false, workMs: 0 },
  gemring: { name: "Anneau de gemme", desc: "+20 % de PV max", mods: { hp: 0.2 }, cost: { gem: 1, gold: 1 }, forge: false, workMs: 0 },
  manacharm: { name: "Charme de mana", desc: "Fatigue −25 %", mods: { energy: 0.25 }, cost: { mana: 1, herb: 1 }, forge: false, workMs: 0 },
};
export const TRINKET_LIST = Object.keys(TRINKETS) as TrinketId[];

/** Enchantements (Mage + Tour arcanique) : flamme (+30 % de dégâts) ou lumière (×2 contre les créatures de la nuit). */
export type Enchant = "flame" | "light";
export const ENCHANTS: Record<Enchant, { name: string; desc: string; cost: Bag }> = {
  flame: { name: "Flamme", desc: "+30 % de dégâts", cost: { mana: 2, gem: 1 } },
  light: { name: "Lumière", desc: "×2 contre loups-garous et feux follets, +10 % sinon", cost: { mana: 2, resin: 1 } },
};
export const WARD = { name: "Garde runique", desc: "dégâts reçus −15 %", cost: { mana: 2 } as Bag };
export const WEAPON_LIST = Object.keys(WEAPONS) as WeaponId[];

/**
 * Armes de prédilection selon la classe et le métier : le village les leur donne en priorité,
 * et elles frappent 15 % plus fort entre leurs mains.
 */
export const WEAPON_AFFINITY: Record<string, WeaponId[]> = {
  warrior: ["greatsword", "blade", "waraxe", "spear"],
  ranger: ["warbow", "shortbow"],
  cleric: ["sceptre", "mace", "club"],
  mage: ["grimoire", "magestaff"],
  hunter: ["shortbow", "spear"],
  lumberjack: ["waraxe"],
  smith: ["club", "waraxe"],
  miner: ["club"],
};
export function weaponAffinity(cls: string, job: string | null, w: WeaponId) {
  return (WEAPON_AFFINITY[cls] ?? []).includes(w) || (!!job && (WEAPON_AFFINITY[job] ?? []).includes(w));
}
export const ARMOR_LIST = Object.keys(ARMORS) as ArmorId[];
export const GEAR_LIST: GearId[] = [...WEAPON_LIST, ...ARMOR_LIST, ...BAG_LIST, ...TRINKET_LIST];
export const isWeapon = (g: string): g is WeaponId => g in WEAPONS;
export const isGear = (g: string): g is GearId => g in WEAPONS || g in ARMORS || g in BAGS || g in TRINKETS;
export const isTrinket = (g: string): g is TrinketId => g in TRINKETS;
export const isBag = (g: string): g is BagId => g in BAGS;
export const gearInfo = (g: GearId): Weapon | Armor | BagGear | Trinket => (isWeapon(g) ? WEAPONS[g] : isBag(g) ? BAGS[g] : isTrinket(g) ? TRINKETS[g] : ARMORS[g as ArmorId]);
export const emptyArmory = (): Record<GearId, number> => Object.fromEntries(GEAR_LIST.map((g) => [g, 0])) as Record<GearId, number>;

/** Tout ce qui se fabrique à la forge : outils de spécialité et équipement en fer. */
export type Craftable = ToolId | GearId;
export const craftName = (t: Craftable) => (isGear(t) ? gearInfo(t).name : TOOLS[t as ToolId].name);
export const craftCost = (t: Craftable): Bag => (isGear(t) ? gearInfo(t).cost : TOOLS[t as ToolId].cost);
export const craftMs = (t: Craftable) => (isGear(t) ? gearInfo(t).workMs : TOOLS[t as ToolId].workMs);
