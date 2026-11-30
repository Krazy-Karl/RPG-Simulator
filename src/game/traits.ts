/** Traits de personnalité : chaque PNJ en a deux, certains négatifs. Le joueur choisit qui recruter. */
export type TraitId = "hardworking" | "lazy" | "glutton" | "frugal" | "strong" | "coward" | "fast" | "slow";

export interface Trait {
  name: string;
  good: boolean;
  desc: string;
  /** Multiplicateurs (1 = normal). */
  work?: number;
  move?: number;
  hunger?: number;
  energy?: number;
  damage?: number;
  /** Effet des cadeaux de nourriture sur la confiance. */
  gift?: number;
  /** Ce qu'il dit quand on discute. */
  line: string;
}

export const TRAITS: Record<TraitId, Trait> = {
  hardworking: { name: "Travailleur", good: true, desc: "Travaille 25 % plus vite", work: 1.25, line: "Donne-moi du travail, je m'ennuie." },
  lazy: { name: "Paresseux", good: false, desc: "Travaille 25 % moins vite, se fatigue vite", work: 0.75, energy: 1.3, line: "On ne pourrait pas faire une sieste d'abord ?" },
  glutton: { name: "Glouton", good: false, desc: "A faim 40 % plus vite, adore les cadeaux", hunger: 1.4, gift: 1.6, line: "Tu n'aurais pas quelque chose à manger ?" },
  frugal: { name: "Sobre", good: true, desc: "A faim 25 % moins vite", hunger: 0.75, line: "Je me contente de peu." },
  strong: { name: "Costaud", good: true, desc: "Frappe 60 % plus fort", damage: 1.6, line: "Les loups ? Qu'ils viennent." },
  coward: { name: "Peureux", good: false, desc: "Frappe 2 fois moins fort", damage: 0.5, line: "Tu as entendu ce bruit ?!" },
  fast: { name: "Vif", good: true, desc: "Se déplace 20 % plus vite", move: 1.2, line: "Je cours plus vite que le vent." },
  slow: { name: "Lent", good: false, desc: "Se déplace 20 % moins vite", move: 0.8, line: "Doucement… on a tout le temps." },
};

const PAIRS: [TraitId, TraitId][] = [
  ["hardworking", "lazy"],
  ["glutton", "frugal"],
  ["strong", "coward"],
  ["fast", "slow"],
];

/** Deux traits tirés dans deux paires différentes (jamais contradictoires). */
export function rollTraits(rand = Math.random): TraitId[] {
  const pairs = [...PAIRS].sort(() => rand() - 0.5).slice(0, 2);
  return pairs.map((p) => p[rand() < 0.5 ? 0 : 1]);
}

export const NAMES = ["Mira", "Bran", "Solen", "Yaro", "Tess", "Ilka", "Doran", "Nell", "Rook", "Avi", "Lio", "Sanna", "Oren", "Kira"];

export const TRUST_TO_RECRUIT = 60;
