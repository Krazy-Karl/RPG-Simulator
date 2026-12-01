/** Équipement : armes et armures fabriquées puis distribuées automatiquement (combattants d'abord). */
import type { Bag } from "./items";
import { type ToolId, TOOLS } from "./jobs";

export type WeaponId = "club" | "spear" | "shortbow" | "blade" | "waraxe";
export type ArmorId = "hidearmor" | "mail" | "plate";
export type GearId = WeaponId | ArmorId;

export interface Weapon { name: string; dmg: number; ms: number; range: number; cost: Bag; forge: boolean; workMs: number }
export interface Armor { name: string; armor: number; cost: Bag; forge: boolean; workMs: number }

/** À mains nues : de quoi chasser un pillard, pas un loup (45 PV). */
export const UNARMED = { name: "Mains nues", dmg: 3, ms: 900, range: 1 };

export const WEAPONS: Record<WeaponId, Weapon> = {
  club: { name: "Gourdin", dmg: 7, ms: 1000, range: 1, cost: { wood: 6 }, forge: false, workMs: 0 },
  spear: { name: "Lance", dmg: 10, ms: 1000, range: 1, cost: { wood: 5, stone: 3 }, forge: false, workMs: 0 },
  shortbow: { name: "Arc court", dmg: 8, ms: 1100, range: 4, cost: { wood: 8, hide: 1 }, forge: false, workMs: 0 },
  blade: { name: "Épée de fer", dmg: 15, ms: 900, range: 1, cost: { iron: 4, wood: 2 }, forge: true, workMs: 6000 },
  waraxe: { name: "Hache de guerre", dmg: 21, ms: 1300, range: 1, cost: { iron: 5, wood: 3 }, forge: true, workMs: 7000 },
};
export const ARMORS: Record<ArmorId, Armor> = {
  hidearmor: { name: "Armure de peau", armor: 0.2, cost: { hide: 3 }, forge: false, workMs: 0 },
  mail: { name: "Cotte de mailles", armor: 0.4, cost: { iron: 6 }, forge: true, workMs: 8000 },
  plate: { name: "Armure de plates", armor: 0.55, cost: { iron: 10, gold: 1 }, forge: true, workMs: 10000 },
};
export const WEAPON_LIST = Object.keys(WEAPONS) as WeaponId[];
export const ARMOR_LIST = Object.keys(ARMORS) as ArmorId[];
export const GEAR_LIST: GearId[] = [...WEAPON_LIST, ...ARMOR_LIST];
export const isWeapon = (g: string): g is WeaponId => g in WEAPONS;
export const isGear = (g: string): g is GearId => g in WEAPONS || g in ARMORS;
export const gearInfo = (g: GearId): Weapon | Armor => (isWeapon(g) ? WEAPONS[g] : ARMORS[g as ArmorId]);
export const emptyArmory = (): Record<GearId, number> => Object.fromEntries(GEAR_LIST.map((g) => [g, 0])) as Record<GearId, number>;

/** Tout ce qui se fabrique à la forge : outils de spécialité et équipement en fer. */
export type Craftable = ToolId | GearId;
export const craftName = (t: Craftable) => (isGear(t) ? gearInfo(t).name : TOOLS[t as ToolId].name);
export const craftCost = (t: Craftable): Bag => (isGear(t) ? gearInfo(t).cost : TOOLS[t as ToolId].cost);
export const craftMs = (t: Craftable) => (isGear(t) ? gearInfo(t).workMs : TOOLS[t as ToolId].workMs);
