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

export const levelOf = (xp: number) => Math.min(MAX_LEVEL, Math.floor(xp / XP_PER_LEVEL));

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
export type Occupation = "wait" | "free" | "wood" | "stone" | "food" | "build" | "guard" | "farm" | "hunt" | "cook" | "smith" | "research" | "grow";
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
  { id: "wait", name: "Attente", desc: "Ne fait rien sans ordre" },
];
export const occupationName = (o: Occupation) => OCCUPATIONS.find((x) => x.id === o)!.name;
