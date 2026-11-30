/** Classes fantastiques : chaque personnage en a une, avec une capacité propre. */
export type ClassId = "commoner" | "warrior" | "ranger" | "mage" | "cleric";
/** Classes de combat (au choix) ; « commoner » = sans classe. */
export const CLASS_LIST: ClassId[] = ["warrior", "ranger", "mage", "cleric"];

export interface GameClass {
  name: string;
  symbol: string;
  desc: string;
  ability: string;
  abilityDesc: string;
  /** Santé maximale. */
  maxHealth?: number;
  /** Multiplicateur de dégâts au corps à corps. */
  damage?: number;
  move?: number;
  /** Portée d'attaque (cases). 1 = corps à corps. */
  range?: number;
  build?: number;
}

export const CLASSES: Record<ClassId, GameClass> = {
  warrior: {
    name: "Guerrier", symbol: "⚔", desc: "Robuste, frappe fort, attire les loups sur lui",
    ability: "Rempart", abilityDesc: "150 PV, +30 % de dégâts ; les loups le visent en priorité",
    maxHealth: 150, damage: 1.3,
  },
  ranger: {
    name: "Rôdeur", symbol: "➶", desc: "Archer agile qui attaque à distance",
    ability: "Tir à l'arc", abilityDesc: "Frappe les loups jusqu'à 3 cases, se déplace 15 % plus vite, +1 viande",
    move: 1.15, range: 3, damage: 0.9,
  },
  mage: {
    name: "Mage", symbol: "✦", desc: "Lance des boules de feu et éclaire la nuit",
    ability: "Boule de feu", abilityDesc: "22 dégâts à 4 cases toutes les 5 s ; sa lueur repousse les loups",
    damage: 0.6,
  },
  cleric: {
    name: "Clerc", symbol: "✚", desc: "Soigne ses compagnons",
    ability: "Prière de soin", abilityDesc: "Soigne les alliés à 4 cases ; les morts reviennent 2× plus vite",
  },
  commoner: {
    name: "Sans classe", symbol: "", desc: "Aucune formation au combat",
    ability: "—", abilityDesc: "Aucune capacité de combat",
  },
};

export const randomClass = () => CLASS_LIST[Math.floor(Math.random() * CLASS_LIST.length)];

/** Vitesse d'évolution du monde sans le joueur (choisie à la création). */
export const EVOLUTIONS: { value: number; name: string; desc: string }[] = [
  { value: 0, name: "Figé", desc: "Le monde n'évolue que par tes actions" },
  { value: 0.5, name: "Lent", desc: "Le monde change doucement" },
  { value: 1, name: "Normal", desc: "Hameaux, tanières et forêts évoluent" },
  { value: 2, name: "Rapide", desc: "Le monde avance vite, avec ou sans toi" },
];
export const evolutionName = (v: number) => EVOLUTIONS.find((e) => e.value === v)?.name ?? `×${v}`;
