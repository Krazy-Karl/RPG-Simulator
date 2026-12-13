/** Argent et commerce : pièces d'or, marchés des hameaux, prix selon la relation. */
import type { Item } from "./items";
import type { GearId } from "./gear";

/** Valeur de base en pièces. */
export const VALUE: Record<Item, number> = {
  wood: 2, stone: 2, food: 3, meal: 6, plank: 8, block: 8, hide: 6, iron: 10, gold: 25,
  fang: 8, resin: 6, herb: 5, potion: 20, gem: 30, mana: 35,
};
export const GEAR_VALUE: Partial<Record<GearId, number>> = { club: 15, spear: 25, shortbow: 30, hidearmor: 30, blade: 70, mail: 90, hidebag: 25 };

/** Prix : le hameau vend plus cher qu'il n'achète ; un allié fait de meilleurs prix. */
export function buyPrice(base: number, rel: number) {
  return Math.max(1, Math.ceil(base * 1.3 * (1 - Math.max(-50, Math.min(100, rel)) / 400)));
}
export function sellPrice(base: number, rel: number) {
  return Math.max(1, Math.floor(base * 0.7 * (1 + Math.max(-50, Math.min(100, rel)) / 400)));
}

export interface Market {
  coins: number;
  items: Partial<Record<Item, number>>;
  gear: Partial<Record<GearId, number>>;
  day: number;
}

/** Marché d'un hameau, renouvelé chaque jour selon sa taille. */
export function freshMarket(tier: number, day: number): Market {
  const r = (n: number) => Math.round(n * (0.6 + Math.random() * 0.8));
  const items: Partial<Record<Item, number>> = { food: r(20 + 10 * tier), wood: r(15 + 10 * tier), stone: r(10 + 10 * tier), hide: r(2 + tier), herb: r(2 + tier) };
  if (tier >= 1) Object.assign(items, { iron: r(4), potion: r(2), plank: r(6), meal: r(6) });
  if (tier >= 2) Object.assign(items, { gem: r(1) + 1, gold: r(2), block: r(6) });
  const gear: Partial<Record<GearId, number>> = { club: 1, spear: tier >= 1 ? 2 : 1, hidearmor: 1, ...(tier >= 1 ? { shortbow: 1, hidebag: 1 } : {}), ...(tier >= 2 ? { blade: 1, mail: 1 } : {}) };
  return { coins: 80 + 70 * tier, items, gear, day };
}
