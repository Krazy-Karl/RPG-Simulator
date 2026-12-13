/** Peuples (mi-fantastiques) et scénarios de départ, choisis à la création de la partie. */
import type { Mods } from "./classtree";
import type { Bag } from "./items";

export type PeopleId = "human" | "dwarf" | "elf" | "beastkin" | "moonborn";

export interface People {
  name: string;
  desc: string;
  mods: Mods;
  /** Vitesse de déplacement (×). */
  move?: number;
  /** Portée de vue en plus. */
  sight?: number;
  /** Confiance gagnée auprès des inconnus (×). */
  charm?: number;
  /** À débloquer en jouant. */
  locked?: { key: string; how: string };
}

export const PEOPLES: Record<PeopleId, People> = {
  human: { name: "Humain", desc: "Ni forces ni faiblesses : bon en tout.", mods: {} },
  dwarf: { name: "Nain des roches", desc: "Mine et forge +25 %, robuste (+20 % PV), mais lent (−15 %).", mods: { stone: 0.25, smith: 0.25, hp: 0.2 }, move: 0.85 },
  elf: { name: "Elfe sylvestre", desc: "Cueillette +20 %, plantes +30 %, +1 portée à l'arc, vue +2 ; fragile (−15 % PV).", mods: { food: 0.2, grow: 0.3, range: 1, hp: -0.15 }, sight: 2 },
  beastkin: { name: "Homme-bête", desc: "Dégâts +25 %, chasse +20 %, rapide (+10 %) ; les inconnus s'en méfient (confiance −20 %).", mods: { dmg: 0.25, hunt: 0.2 }, move: 1.1, charm: 0.8 },
  moonborn: { name: "Sang-lune", desc: "Pouvoirs +20 %, fatigue −20 %, voit loin la nuit. Né sous la pleine lune.", mods: { abilityPower: 0.2, energy: 0.2 }, sight: 1, locked: { key: "rpg-unlock-moonborn", how: "Survivre à une nuit de pleine lune" } },
};
export const PEOPLE_LIST = Object.keys(PEOPLES) as PeopleId[];

export function peopleUnlocked(id: PeopleId) {
  const l = PEOPLES[id].locked;
  if (!l) return true;
  try {
    return localStorage.getItem(l.key) === "1";
  } catch {
    return false;
  }
}

export function unlockPeople(id: PeopleId) {
  const l = PEOPLES[id].locked;
  if (!l) return false;
  try {
    if (localStorage.getItem(l.key) === "1") return false;
    localStorage.setItem(l.key, "1");
    return true;
  } catch {
    return false;
  }
}

export type ScenarioId = "settlers" | "pioneers" | "merchant" | "hermit" | "survivors";

export interface Scenario {
  name: string;
  stars: 1 | 2 | 3;
  desc: string;
  /** Nombre de compagnons au départ (en plus du chef). */
  companions: number;
  coins: number;
  stock: Bag;
  /** Un feu de camp déjà allumé. */
  campfire?: boolean;
  /** Santé des compagnons au départ (fraction). */
  hurt?: number;
  /** Relations de départ avec les hameaux (+/−). */
  rel?: number;
  /** Premier raid plus tôt. */
  raidDay?: number;
}

export const SCENARIOS: Record<ScenarioId, Scenario> = {
  settlers: { name: "Colons", stars: 1, desc: "Trois colons, un feu déjà allumé, de quoi tenir quelques jours. Le départ le plus doux.", companions: 2, coins: 120, stock: { wood: 20, stone: 10, food: 20 }, campfire: true },
  pioneers: { name: "Pionniers", stars: 2, desc: "Deux aventuriers et un peu de nourriture. Le départ classique.", companions: 1, coins: 50, stock: { food: 10 } },
  merchant: { name: "Marchand ambulant", stars: 2, desc: "Seul, mais riche : une bourse bien remplie et des marchandises. Les hameaux t'accueillent volontiers.", companions: 0, coins: 400, stock: { food: 8, hide: 5, herb: 4, resin: 2 }, rel: 15 },
  hermit: { name: "Ermite", stars: 3, desc: "Seul, sans le sou, avec trois baies. Tout est à construire.", companions: 0, coins: 0, stock: { food: 3 } },
  survivors: { name: "Rescapés", stars: 3, desc: "Trois survivants blessés d'une attaque de pillards… qui reviendront vite.", companions: 2, coins: 20, stock: { food: 4 }, hurt: 0.4, raidDay: 3 },
};
export const SCENARIO_LIST = Object.keys(SCENARIOS) as ScenarioId[];
