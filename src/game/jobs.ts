import type { BuildingType } from "./buildings";
import type { ClassId } from "./classes";
import type { ClassNode, Mods } from "./classtree";
import type { Occupation } from "./skills";

/** Métiers : spécialités non combattantes. */
export type JobId = "lumberjack" | "miner" | "gatherer" | "builder" | "farmer" | "hunter" | "cook" | "smith" | "scholar" | "druid";
export const JOB_LIST: JobId[] = ["lumberjack", "miner", "gatherer", "builder", "farmer", "hunter", "cook", "smith", "scholar", "druid"];

/** Outils (fabriqués à la Forge) : débloquent les rangs 3-4 des arbres. */
export type ToolId =
  | "axe" | "pickaxe" | "sickle" | "hammer" | "hoe" | "huntbow" | "pan" | "tongs" | "tome" | "sickleGold"
  | "sword" | "bow" | "staff" | "relic";

export interface Job {
  name: string;
  symbol: string;
  desc: string;
  /** Ce qu'il fait sans ordre. */
  occupation: Occupation;
  /** Atelier (débloque le rang 2). */
  workshop: BuildingType;
  /** Outil (débloque les rangs 3-4). */
  tool: ToolId;
  /** Classes liées (affinité). */
  affinity: ClassId[];
}

export const JOBS: Record<JobId, Job> = {
  lumberjack: { name: "Bûcheron", symbol: "🪓", desc: "Coupe le bois plus vite et en tire davantage", occupation: "wood", workshop: "sawmill", tool: "axe", affinity: ["warrior"] },
  miner: { name: "Mineur", symbol: "⛏", desc: "Pierre, fer et or ; creuse les galeries", occupation: "stone", workshop: "quarry", tool: "pickaxe", affinity: ["warrior"] },
  gatherer: { name: "Cueilleur", symbol: "🍓", desc: "Récolte baies et plantes", occupation: "food", workshop: "herbalist", tool: "sickle", affinity: ["cleric"] },
  builder: { name: "Bâtisseur", symbol: "🔨", desc: "Construit et répare plus vite", occupation: "build", workshop: "carpentry", tool: "hammer", affinity: ["warrior"] },
  farmer: { name: "Fermier", symbol: "🌾", desc: "Entretient les champs : plus de nourriture", occupation: "farm", workshop: "barn", tool: "hoe", affinity: ["cleric"] },
  hunter: { name: "Chasseur", symbol: "🏹", desc: "Chasse le gibier : viande et peaux", occupation: "hunt", workshop: "lodge", tool: "huntbow", affinity: ["ranger"] },
  cook: { name: "Cuisinier", symbol: "🍲", desc: "Prépare des repas plus nourrissants", occupation: "cook", workshop: "kitchen", tool: "pan", affinity: ["cleric"] },
  smith: { name: "Forgeron", symbol: "⚒", desc: "Fabrique les outils à la forge", occupation: "smith", workshop: "forge", tool: "tongs", affinity: ["warrior"] },
  scholar: { name: "Érudit", symbol: "📜", desc: "Accélère les recherches", occupation: "research", workshop: "library", tool: "tome", affinity: ["mage"] },
  druid: { name: "Druide", symbol: "❦", desc: "Fait pousser arbres et baies", occupation: "grow", workshop: "grove", tool: "sickleGold", affinity: ["mage", "cleric"] },
};

/** Vitesses de progression (à ajuster selon l'équilibrage). */
export const PROGRESSION = {
  /** Multiplicateur d'expérience de la spécialité principale. */
  main: 1,
  /** Spécialité secondaire. */
  sub: 0.5,
  /** Spécialité secondaire liée par une affinité. */
  subAffinity: 0.8,
  /** Rang maximal accessible dans l'arbre de la spécialité secondaire. */
  subMaxTier: 2,
  /** Puissance des capacités d'une classe secondaire. */
  subAbility: 0.7,
};

/** Synergie d'une paire liée : petit bonus cumulé aux deux. */
export const SYNERGY: Mods = { dmg: 0.1, harvest: 0.1, build: 0.1, hp: 0.05 };

export const hasAffinity = (job: JobId | null, cls: ClassId) => !!job && JOBS[job].affinity.includes(cls);

/** Métiers qui vont bien ensemble (deux métiers : progression du second plus rapide et synergie). */
export const JOB_PAIRS: [JobId, JobId][] = [
  ["farmer", "cook"], ["hunter", "cook"], ["miner", "smith"], ["lumberjack", "builder"], ["gatherer", "druid"],
  ["gatherer", "cook"], ["scholar", "druid"], ["builder", "smith"], ["lumberjack", "druid"], ["hunter", "gatherer"],
];
export const jobPair = (a: JobId | null, b: JobId | null) => !!a && !!b && JOB_PAIRS.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

type Branch = [string, [string, string, Mods][]];

const TREES: Record<JobId, Branch[]> = {
  lumberjack: [
    ["Abattage", [["Coup sec", "Coupe 15 % plus vite", { wood: 0.15 }], ["Rythme", "Coupe 20 % plus vite", { wood: 0.2 }], ["Bûcheron aguerri", "Coupe 25 % plus vite", { wood: 0.25 }], ["Tempête de copeaux", "Coupe 35 % plus vite", { wood: 0.35 }]]],
    ["Débitage", [["Bonne découpe", "20 % de chances de +1 bois", { yield: 0.2 }], ["Sans perte", "30 % de chances de +1 bois", { yield: 0.3 }], ["Grumes", "40 % de chances de +1 bois", { yield: 0.4 }], ["Maître scieur", "+1 bois à chaque arbre", { yield: 1 }]]],
    ["Forêt", [["Endurance", "Se fatigue 10 % moins vite", { energy: 0.1 }], ["Gros bras", "+10 % de PV", { hp: 0.1 }], ["Sylviculteur", "Se fatigue 15 % moins vite", { energy: 0.15 }], ["Cœur de chêne", "+15 % PV, +10 % dégâts", { hp: 0.15, dmg: 0.1 }]]],
  ],
  miner: [
    ["Extraction", [["Coup de pioche", "Extrait 15 % plus vite", { stone: 0.15 }], ["Cadence", "Extrait 20 % plus vite", { stone: 0.2 }], ["Galeries", "Creuse et extrait 25 % plus vite", { stone: 0.25 }], ["Foreur", "Extrait 35 % plus vite", { stone: 0.35 }]]],
    ["Filons", [["Œil du mineur", "20 % de chances de +1", { yield: 0.2 }], ["Veine", "30 % de chances de +1", { yield: 0.3 }], ["Pépites", "40 % de chances de +1", { yield: 0.4 }], ["Roi des filons", "+1 à chaque extraction", { yield: 1 }]]],
    ["Profondeurs", [["Lanterne", "+10 % de PV", { hp: 0.1 }], ["Peau de roche", "−10 % de dégâts reçus", { armor: 0.1 }], ["Souffle long", "Se fatigue 15 % moins vite", { energy: 0.15 }], ["Nain d'honneur", "+20 % PV, +10 % dégâts", { hp: 0.2, dmg: 0.1 }]]],
  ],
  gatherer: [
    ["Cueillette", [["Mains agiles", "Cueille 15 % plus vite", { food: 0.15 }], ["Panier", "Cueille 20 % plus vite", { food: 0.2 }], ["Glaneur", "Cueille 25 % plus vite", { food: 0.25 }], ["Moissonneur sauvage", "Cueille 35 % plus vite", { food: 0.35 }]]],
    ["Abondance", [["Baies mûres", "20 % de chances de +1", { yield: 0.2 }], ["Récolte riche", "30 % de chances de +1", { yield: 0.3 }], ["Corne d'abondance", "40 % de chances de +1", { yield: 0.4 }], ["Généreux", "+1 à chaque récolte", { yield: 1 }]]],
    ["Vagabond", [["Pas léger", "+10 % de vitesse", { move: 0.1 }], ["Plantes médicinales", "Récupère 30 % plus vite", { regen: 0.3 }], ["Sentiers", "+15 % de vitesse", { move: 0.15 }], ["Herboriste", "Récupère 50 % plus vite", { regen: 0.5 }]]],
  ],
  builder: [
    ["Chantier", [["Équerre", "Construit 15 % plus vite", { build: 0.15 }], ["Échafaudage", "Construit 20 % plus vite", { build: 0.2 }], ["Contremaître", "Construit 25 % plus vite", { build: 0.25 }], ["Grand architecte", "Construit 35 % plus vite", { build: 0.35 }]]],
    ["Entretien", [["Rafistolage", "Répare 25 % plus vite", { build: 0.1 }], ["Mortier", "Construit 10 % plus vite", { build: 0.1 }], ["Bâtisseur de remparts", "Construit 15 % plus vite", { build: 0.15 }], ["Murailles", "Construit 20 % plus vite", { build: 0.2 }]]],
    ["Robustesse", [["Dos solide", "Se fatigue 10 % moins vite", { energy: 0.1 }], ["Gros bras", "+10 % de PV", { hp: 0.1 }], ["Endurant", "Se fatigue 15 % moins vite", { energy: 0.15 }], ["Colosse", "+20 % de PV", { hp: 0.2 }]]],
  ],
  farmer: [
    ["Cultures", [["Semis", "Champs +20 %", { farm: 0.2 }], ["Engrais", "Champs +25 %", { farm: 0.25 }], ["Rotation", "Champs +30 %", { farm: 0.3 }], ["Grenier plein", "Champs +40 %", { farm: 0.4 }]]],
    ["Soin des champs", [["Binage", "Entretient 15 % plus vite", { farm: 0.1 }], ["Irrigation", "Entretient 20 % plus vite", { farm: 0.15 }], ["Fermier chevronné", "+10 % champs et cueillette", { farm: 0.1, food: 0.1 }], ["Terre nourricière", "+20 % champs", { farm: 0.2 }]]],
    ["Vie rurale", [["Lève-tôt", "Se fatigue 10 % moins vite", { energy: 0.1 }], ["Robuste", "+10 % de PV", { hp: 0.1 }], ["Paysan", "Se fatigue 15 % moins vite", { energy: 0.15 }], ["Sage des saisons", "+15 % PV et récupération", { hp: 0.15, regen: 0.15 }]]],
  ],
  hunter: [
    ["Traque", [["Pisteur", "+10 % de vitesse", { move: 0.1 }], ["Affût", "Chasse +20 %", { hunt: 0.2 }], ["Silencieux", "+15 % de vitesse", { move: 0.15 }], ["Grand veneur", "Chasse +35 %", { hunt: 0.35 }]]],
    ["Dépeçage", [["Couteau", "20 % de chances de +1 viande", { yield: 0.2 }], ["Peaux", "30 % de chances de +1", { yield: 0.3 }], ["Boucher", "40 % de chances de +1", { yield: 0.4 }], ["Trappeur", "+1 à chaque gibier", { yield: 1 }]]],
    ["Archerie", [["Tir", "+10 % de dégâts", { dmg: 0.1 }], ["Portée", "+1 de portée", { range: 1 }], ["Flèche barbelée", "+20 % de dégâts", { dmg: 0.2 }], ["Œil de lynx", "+15 % dégâts, +10 % vitesse d'attaque", { dmg: 0.15, atkSpeed: 0.1 }]]],
  ],
  cook: [
    ["Fourneaux", [["Mise en place", "Cuisine 20 % plus vite", { cook: 0.2 }], ["Coup de feu", "Cuisine 25 % plus vite", { cook: 0.25 }], ["Brigade", "Cuisine 30 % plus vite", { cook: 0.3 }], ["Chef", "Cuisine 40 % plus vite", { cook: 0.4 }]]],
    ["Recettes", [["Ragoût", "20 % de chances de +1 repas", { yield: 0.2 }], ["Épices", "30 % de chances de +1", { yield: 0.3 }], ["Festin", "40 % de chances de +1", { yield: 0.4 }], ["Gastronome", "+1 repas à chaque fournée", { yield: 1 }]]],
    ["Bon vivant", [["Goûteur", "Récupère 20 % plus vite", { regen: 0.2 }], ["Bien nourri", "+10 % de PV", { hp: 0.1 }], ["Sieste", "Se fatigue 15 % moins vite", { energy: 0.15 }], ["Bonne table", "+15 % PV et récupération", { hp: 0.15, regen: 0.15 }]]],
  ],
  smith: [
    ["Forge", [["Soufflet", "Forge 20 % plus vite", { smith: 0.2 }], ["Enclume", "Forge 25 % plus vite", { smith: 0.25 }], ["Trempe", "Forge 30 % plus vite", { smith: 0.3 }], ["Maître forgeron", "Forge 40 % plus vite", { smith: 0.4 }]]],
    ["Économie", [["Récupération", "20 % de chances d'économiser le fer", { yield: 0.2 }], ["Alliages", "30 % de chances", { yield: 0.3 }], ["Précision", "40 % de chances", { yield: 0.4 }], ["Sans chute", "Économise toujours 1 fer", { yield: 1 }]]],
    ["Bras de fer", [["Marteleur", "+10 % de PV", { hp: 0.1 }], ["Coup de marteau", "+15 % de dégâts", { dmg: 0.15 }], ["Cuir de forge", "−10 % de dégâts reçus", { armor: 0.1 }], ["Champion de la forge", "+15 % PV et dégâts", { hp: 0.15, dmg: 0.15 }]]],
  ],
  scholar: [
    ["Étude", [["Lecture", "Recherche +20 %", { research: 0.2 }], ["Notes", "Recherche +25 %", { research: 0.25 }], ["Méthode", "Recherche +30 %", { research: 0.3 }], ["Savant", "Recherche +40 %", { research: 0.4 }]]],
    ["Enseignement", [["Pédagogie", "+10 % de récolte et construction", { harvest: 0.1, build: 0.1 }], ["Conseils", "+10 % de récolte", { harvest: 0.1 }], ["Mentor", "+10 % de construction", { build: 0.1 }], ["Maître d'école", "+15 % de récolte et construction", { harvest: 0.15, build: 0.15 }]]],
    ["Esprit", [["Calme", "Se fatigue 10 % moins vite", { energy: 0.1 }], ["Méditation", "Récupère 25 % plus vite", { regen: 0.25 }], ["Clairvoyance", "Se fatigue 15 % moins vite", { energy: 0.15 }], ["Sagesse", "Récupère 40 % plus vite", { regen: 0.4 }]]],
  ],
  druid: [
    ["Croissance", [["Main verte", "Fait pousser 15 % plus souvent", { grow: 0.15 }], ["Printemps", "Fait pousser 20 % plus souvent", { grow: 0.2 }], ["Forêt vivante", "Fait pousser 25 % plus souvent", { grow: 0.25 }], ["Cœur de la forêt", "Fait pousser 35 % plus souvent", { grow: 0.35 }]]],
    ["Récoltes", [["Cueillette", "Cueille 15 % plus vite", { food: 0.15 }], ["Baies dorées", "20 % de chances de +1", { yield: 0.2 }], ["Bois sacré", "Coupe 15 % plus vite", { wood: 0.15 }], ["Don de la nature", "30 % de chances de +1", { yield: 0.3 }]]],
    ["Nature", [["Écorce", "−10 % de dégâts reçus", { armor: 0.1 }], ["Sève", "Récupère 30 % plus vite", { regen: 0.3 }], ["Chêne", "+20 % de PV", { hp: 0.2 }], ["Gardien", "+15 % PV, −10 % dégâts reçus", { hp: 0.15, armor: 0.1 }]]],
  ],
};

export function jobTree(job: JobId): ClassNode[] {
  return TREES[job].flatMap(([branch, nodes], b) =>
    nodes.map(([name, desc, mods], t) => ({ id: `job:${job}:${b}:${t}`, name, desc, branch, tier: (t + 1) as 1 | 2 | 3 | 4, cost: t >= 2 ? 2 : 1, mods })),
  );
}

export const jobBranches = (job: JobId) => TREES[job].map(([b]) => b);

export function jobNode(id: string): ClassNode | undefined {
  const job = id.split(":")[1] as JobId;
  return TREES[job] ? jobTree(job).find((n) => n.id === id) : undefined;
}

export const randomJob = () => JOB_LIST[Math.floor(Math.random() * JOB_LIST.length)];

/** Outils : fabriqués à la Forge par un Forgeron ; il en faut un au village pour les rangs 3-4 de l'arbre. */
export const TOOLS: Record<ToolId, { name: string; cost: Partial<Record<"wood" | "stone" | "iron" | "gold", number>>; workMs: number }> = {
  axe: { name: "Hache", cost: { iron: 2, wood: 2 }, workMs: 5000 },
  pickaxe: { name: "Pioche", cost: { iron: 3, wood: 2 }, workMs: 5000 },
  sickle: { name: "Faucille", cost: { iron: 2, wood: 1 }, workMs: 4000 },
  hammer: { name: "Marteau", cost: { iron: 2, wood: 2 }, workMs: 4000 },
  hoe: { name: "Houe", cost: { iron: 2, wood: 2 }, workMs: 4000 },
  huntbow: { name: "Arc de chasse", cost: { wood: 5, iron: 1 }, workMs: 5000 },
  pan: { name: "Ustensiles", cost: { iron: 3 }, workMs: 4000 },
  tongs: { name: "Pince de forge", cost: { iron: 4 }, workMs: 5000 },
  tome: { name: "Grimoire", cost: { wood: 3, gold: 1 }, workMs: 6000 },
  sickleGold: { name: "Serpe d'or", cost: { gold: 2, wood: 1 }, workMs: 6000 },
  sword: { name: "Épée", cost: { iron: 5 }, workMs: 7000 },
  bow: { name: "Arc long", cost: { wood: 6, iron: 1 }, workMs: 6000 },
  staff: { name: "Bâton runique", cost: { wood: 4, gold: 1 }, workMs: 7000 },
  relic: { name: "Relique", cost: { gold: 2, stone: 4 }, workMs: 7000 },
};
export const TOOL_LIST = Object.keys(TOOLS) as ToolId[];

/** Atelier et outil des classes de combat. */
export const CLASS_GEAR: Record<Exclude<ClassId, "commoner">, { workshop: BuildingType; tool: ToolId }> = {
  warrior: { workshop: "barracks", tool: "sword" },
  ranger: { workshop: "archery", tool: "bow" },
  mage: { workshop: "arcane", tool: "staff" },
  cleric: { workshop: "chapel", tool: "relic" },
};

/** Compétence générale qui fait aussi progresser le métier. */
export const JOB_SKILL: Partial<Record<JobId, "wood" | "stone" | "food" | "build">> = {
  lumberjack: "wood",
  miner: "stone",
  gatherer: "food",
  builder: "build",
  druid: "food",
};
