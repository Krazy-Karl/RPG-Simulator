/** Compétences (progressent en pratiquant), talents (arbre, achetés avec des points) et métiers. */

export type SkillId = "wood" | "stone" | "food" | "build" | "combat";
export const SKILL_LIST: SkillId[] = ["wood", "stone", "food", "build", "combat"];
export const SKILLS: Record<SkillId, { name: string }> = {
  wood: { name: "Bûcheronnage" },
  stone: { name: "Minage" },
  food: { name: "Cueillette" },
  build: { name: "Construction" },
  combat: { name: "Combat" },
};

export const XP_PER_LEVEL = 60;
export const MAX_LEVEL = 10;
/** Bonus de vitesse/efficacité par niveau de compétence. */
export const BONUS_PER_LEVEL = 0.06;

/**
 * Courbe façon Albion : chaque niveau coûte ×1,35 du précédent (60, 81, 109, 148… 893).
 * Niveau 10 ≈ 3 270 XP au lieu de 600 : les derniers niveaux demandent des jours de pratique.
 */
export const LEVEL_GROWTH = 1.35;
export const xpForLevel = (l: number) => {
  let t = 0;
  for (let k = 0; k < l; k++) t += Math.round(XP_PER_LEVEL * LEVEL_GROWTH ** k);
  return t;
};
const THRESHOLDS = Array.from({ length: MAX_LEVEL + 1 }, (_, l) => xpForLevel(l));
export const levelOf = (xp: number) => {
  let l = 0;
  while (l < MAX_LEVEL && xp >= THRESHOLDS[l + 1]) l++;
  return l;
};
/** Avancée dans le niveau en cours (0..1), pour les barres. */
export const levelProgress = (xp: number) => {
  const l = levelOf(xp);
  return l >= MAX_LEVEL ? 1 : (xp - THRESHOLDS[l]) / (THRESHOLDS[l + 1] - THRESHOLDS[l]);
};
/**
 * Une tâche trop facile pour son niveau rapporte peu (rang 1 : bois, pierre, baies, cerf ;
 * rang 2 : fer, loup, araignée ; rang 3 : or, pillards). −12 % par niveau au-delà de 3 × rang, minimum 20 %.
 */
export const xpFactor = (level: number, rank = 1) => Math.max(0.2, 1 - 0.12 * Math.max(0, level - 3 * rank));

export type BranchId = "harvest" | "survival" | "combat" | "build";
export const BRANCHES: { id: BranchId; name: string }[] = [
  { id: "harvest", name: "Récolte" },
  { id: "survival", name: "Survie" },
  { id: "combat", name: "Combat" },
  { id: "build", name: "Construction" },
];

export type PerkId =
  | "quick" | "abundance" | "backpack"
  | "stomach" | "sleeper" | "tireless"
  | "brawler" | "thickskin" | "hunter"
  | "handy" | "carrier" | "thrifty";

export interface Perk {
  name: string;
  desc: string;
  branch: BranchId;
  tier: 1 | 2 | 3;
  cost: number;
  requires?: PerkId;
}

export const PERKS: Record<PerkId, Perk> = {
  quick: { name: "Gestes sûrs", desc: "Récolte 15 % plus vite", branch: "harvest", tier: 1, cost: 1 },
  abundance: { name: "Abondance", desc: "+1 ressource à chaque récolte", branch: "harvest", tier: 2, cost: 1, requires: "quick" },
  backpack: { name: "Sac à dos", desc: "+3 emplacements d'inventaire", branch: "harvest", tier: 3, cost: 2, requires: "abundance" },
  stomach: { name: "Estomac solide", desc: "A faim 20 % moins vite", branch: "survival", tier: 1, cost: 1 },
  sleeper: { name: "Bon dormeur", desc: "Récupère 30 % plus vite en dormant", branch: "survival", tier: 2, cost: 1, requires: "stomach" },
  tireless: { name: "Increvable", desc: "Fatigue −25 %, soins 2× plus rapides", branch: "survival", tier: 3, cost: 2, requires: "sleeper" },
  brawler: { name: "Bagarreur", desc: "Frappe 30 % plus fort", branch: "combat", tier: 1, cost: 1 },
  thickskin: { name: "Peau dure", desc: "Subit 30 % de dégâts en moins", branch: "combat", tier: 2, cost: 1, requires: "brawler" },
  hunter: { name: "Chasseur", desc: "+2 viande par loup abattu", branch: "combat", tier: 3, cost: 2, requires: "thickskin" },
  handy: { name: "Habile", desc: "Construit 30 % plus vite", branch: "build", tier: 1, cost: 1 },
  carrier: { name: "Porteur", desc: "Piles de 30 au lieu de 20", branch: "build", tier: 2, cost: 1, requires: "handy" },
  thrifty: { name: "Économe", desc: "20 % des matériaux rendus à la fin d'un chantier", branch: "build", tier: 3, cost: 2, requires: "carrier" },
};

export const PERK_LIST = Object.keys(PERKS) as PerkId[];

/** Ce que fait un villageois quand il n'a pas d'ordre. */
export type Occupation = "wait" | "free" | "wood" | "stone" | "food" | "build" | "guard" | "farm" | "hunt" | "cook" | "smith" | "research" | "grow" | "explore";
export const OCCUPATIONS: { id: Occupation; name: string; desc: string }[] = [
  { id: "free", name: "Libre", desc: "Fait ce dont le village a le plus besoin" },
  { id: "wood", name: "Bûcheron", desc: "Coupe des arbres près du camp" },
  { id: "stone", name: "Mineur", desc: "Extrait de la pierre près du camp" },
  { id: "food", name: "Cueilleur", desc: "Cueille des baies près du camp" },
  { id: "build", name: "Bâtisseur", desc: "Termine les chantiers en attente" },
  { id: "guard", name: "Garde", desc: "Chasse les loups et ennemis près du camp" },
  { id: "farm", name: "Fermier", desc: "Entretient les champs" },
  { id: "hunt", name: "Chasseur", desc: "Chasse le gibier (viande, peaux)" },
  { id: "cook", name: "Cuisinier", desc: "Prépare des repas à la cuisine" },
  { id: "smith", name: "Forgeron", desc: "Fabrique les outils commandés à la forge" },
  { id: "research", name: "Érudit", desc: "Accélère la recherche en cours" },
  { id: "grow", name: "Druide", desc: "Fait pousser arbres et baies près du camp" },
  { id: "explore", name: "Éclaireur", desc: "Explore la carte le jour et signale ses découvertes" },
  { id: "wait", name: "Attente", desc: "Ne fait rien sans ordre" },
];
export const occupationName = (o: Occupation) => OCCUPATIONS.find((x) => x.id === o)!.name;
