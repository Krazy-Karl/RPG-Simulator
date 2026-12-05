/**
 * Savoir-faire : ce qu'on tire d'une ressource dépend de l'expérience du récolteur.
 * Un débutant n'obtient que l'essentiel (bois, viande…) ; en progressant, il débloque
 * les sous-produits (peaux, crocs, résine, gemmes, cristaux de mana, herbes).
 * Les fiches (appui long) ne révèlent les détails que si quelqu'un au village sait.
 */
import type { Villager } from "./Villager";
import type { Item } from "./items";

export type LoreId = "skinning" | "fangs" | "sap" | "gems" | "mana" | "herbs" | "woodlore" | "stonelore" | "plantlore" | "beastlore";

export interface Lore {
  name: string;
  /** Ce que ça permet. */
  desc: string;
  /** Qui le maîtrise (métier à un niveau, ou compétence à un niveau). */
  how: string;
  test: (v: Villager) => boolean;
}

const job = (v: Villager, id: string, lvl: number) => v.job === id && v.jobLevel() >= lvl;

export const LORE: Record<LoreId, Lore> = {
  // Connaissances (fiches détaillées)
  woodlore: { name: "Connaissance du bois", desc: "Fiche détaillée des arbres", how: "Bûcheronnage niv. 2", test: (v) => v.level("wood") >= 2 || job(v, "lumberjack", 1) },
  stonelore: { name: "Connaissance de la roche", desc: "Fiche détaillée des rochers et filons", how: "Minage niv. 2", test: (v) => v.level("stone") >= 2 || job(v, "miner", 1) },
  plantlore: { name: "Connaissance des plantes", desc: "Fiche détaillée des buissons", how: "Cueillette niv. 2", test: (v) => v.level("food") >= 2 || job(v, "gatherer", 1) || job(v, "druid", 1) },
  beastlore: { name: "Connaissance des bêtes", desc: "Fiche détaillée des loups, cerfs, araignées…", how: "Combat niv. 2 ou Chasseur", test: (v) => v.level("combat") >= 2 || job(v, "hunter", 1) },
  // Savoir-faire (sous-produits)
  skinning: { name: "Dépeçage", desc: "Les loups et les cerfs donnent aussi leur peau", how: "Chasseur niv. 3 (ou Combat niv. 6)", test: (v) => job(v, "hunter", 3) || v.level("combat") >= 6 },
  fangs: { name: "Trophées", desc: "Les loups donnent aussi des crocs (amulettes)", how: "Chasseur niv. 6", test: (v) => job(v, "hunter", 6) },
  sap: { name: "Saignée", desc: "Les arbres donnent parfois de la résine (1 fois sur 3)", how: "Bûcheron niv. 4 (ou Bûcheronnage niv. 7)", test: (v) => job(v, "lumberjack", 4) || v.level("wood") >= 7 },
  gems: { name: "Œil du mineur", desc: "Rochers et filons donnent parfois des gemmes (1 fois sur 8)", how: "Mineur niv. 4 (ou Minage niv. 7)", test: (v) => job(v, "miner", 4) || v.level("stone") >= 7 },
  mana: { name: "Veines de mana", desc: "Les filons du sous-sol donnent parfois des cristaux de mana (1 fois sur 5)", how: "Mineur niv. 6", test: (v) => job(v, "miner", 6) },
  herbs: { name: "Herboristerie", desc: "Les buissons donnent aussi des herbes médicinales (1 fois sur 3)", how: "Cueilleur niv. 3 (ou Cueillette niv. 6)", test: (v) => job(v, "gatherer", 3) || job(v, "druid", 3) || v.level("food") >= 6 },
};
export const LORE_LIST = Object.keys(LORE) as LoreId[];

/** Sous-produits d'une récolte selon le savoir-faire du récolteur. */
export function byproducts(v: Villager, type: string, z: number): Partial<Record<Item, number>> {
  const out: Partial<Record<Item, number>> = {};
  const roll = (p: number) => Math.random() < p;
  if (type === "tree" && LORE.sap.test(v) && roll(1 / 3)) out.resin = 1;
  if ((type === "rock" || type === "iron" || type === "gold") && LORE.gems.test(v) && roll(1 / 8)) out.gem = 1;
  if ((type === "iron" || type === "gold") && z === 1 && LORE.mana.test(v) && roll(1 / 5)) out.mana = 1;
  if (type === "bush" && LORE.herbs.test(v) && roll(1 / 3)) out.herb = 1;
  return out;
}
