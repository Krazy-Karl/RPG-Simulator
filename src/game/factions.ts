/** Relations avec les factions (villages voisins) : une valeur de -100 à 100 et une mémoire des actes du joueur. */

export interface FactionMemory {
  day: number;
  text: string;
  delta: number;
}

export const RELATION = {
  ENEMY: -50,
  HOSTILE: -15,
  FRIENDLY: 15,
  ALLY: 50,
};

export function relationLabel(rel: number) {
  if (rel <= RELATION.ENEMY) return "Ennemi";
  if (rel <= RELATION.HOSTILE) return "Hostile";
  if (rel < RELATION.FRIENDLY) return "Neutre";
  if (rel < RELATION.ALLY) return "Amical";
  return "Allié";
}

export function relationColor(rel: number) {
  if (rel <= RELATION.ENEMY) return "#ff5a4a";
  if (rel <= RELATION.HOSTILE) return "#f08a5a";
  if (rel < RELATION.FRIENDLY) return "#d8d2c0";
  if (rel < RELATION.ALLY) return "#a8e39a";
  return "#7fd6ff";
}

/** Effets sur la relation de chaque acte (la mémoire garde les 6 derniers). */
export const FACTION_EVENTS = {
  gift: 4,
  recruit: -6,
  attack: -25,
  kill: -40,
  defend: 3,
  den: 10,
};

export const BANDITS = "Pillards";
