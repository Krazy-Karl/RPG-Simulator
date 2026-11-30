import type { ClassId } from "./classes";

/** Effets d'un talent de classe (cumulés) : pourcentages en fraction (0.1 = +10 %). */
export interface Mods {
  dmg?: number;
  atkSpeed?: number;
  hp?: number;
  armor?: number;
  range?: number;
  abilityCd?: number;
  abilityPower?: number;
  move?: number;
  build?: number;
  harvest?: number;
  regen?: number;
}

export interface ClassNode {
  id: string;
  name: string;
  desc: string;
  branch: string;
  tier: 1 | 2 | 3 | 4;
  cost: number;
  mods: Mods;
}

/** Une branche : 4 rangs, chacun exige le précédent. */
type Branch = [string, [string, string, Mods][]];

const TREES: Record<ClassId, Branch[]> = {
  warrior: [
    ["Épée", [["Taille", "+10 % de dégâts", { dmg: 0.1 }], ["Enchaînement", "Frappe 15 % plus vite", { atkSpeed: 0.15 }], ["Coup puissant", "+20 % de dégâts", { dmg: 0.2 }], ["Maître d'armes", "+15 % dégâts et vitesse", { dmg: 0.15, atkSpeed: 0.15 }]]],
    ["Bouclier", [["Garde", "−10 % de dégâts reçus", { armor: 0.1 }], ["Robuste", "+15 % de PV", { hp: 0.15 }], ["Rempart vivant", "−15 % de dégâts reçus", { armor: 0.15 }], ["Inébranlable", "+25 % de PV", { hp: 0.25 }]]],
    ["Berserker", [["Rage", "+15 % de vitesse d'attaque", { atkSpeed: 0.15 }], ["Sang chaud", "+10 % dégâts, +10 % vitesse", { dmg: 0.1, move: 0.1 }], ["Furie", "+25 % de vitesse d'attaque", { atkSpeed: 0.25 }], ["Massacre", "+30 % de dégâts", { dmg: 0.3 }]]],
    ["Commandement", [["Endurci", "Récupère 25 % plus vite", { regen: 0.25 }], ["Meneur", "+10 % de PV et de dégâts", { hp: 0.1, dmg: 0.1 }], ["Second souffle", "Récupère 50 % plus vite", { regen: 0.5 }], ["Héros", "+15 % PV, dégâts et armure", { hp: 0.15, dmg: 0.15, armor: 0.1 }]]],
  ],
  ranger: [
    ["Arc long", [["Visée", "+10 % de dégâts", { dmg: 0.1 }], ["Portée", "+1 case de portée", { range: 1 }], ["Tir perçant", "+20 % de dégâts", { dmg: 0.2 }], ["Œil de faucon", "+1 portée, +15 % dégâts", { range: 1, dmg: 0.15 }]]],
    ["Tir rapide", [["Doigts agiles", "Tire 15 % plus vite", { atkSpeed: 0.15 }], ["Rafale", "Tire 20 % plus vite", { atkSpeed: 0.2 }], ["Carquois sans fond", "+10 % vitesse et dégâts", { atkSpeed: 0.1, dmg: 0.1 }], ["Pluie de flèches", "Tire 30 % plus vite", { atkSpeed: 0.3 }]]],
    ["Pistage", [["Pas léger", "+10 % de vitesse", { move: 0.1 }], ["Chasseur-cueilleur", "Récolte 15 % plus vite", { harvest: 0.15 }], ["Course", "+15 % de vitesse", { move: 0.15 }], ["Maître de la traque", "+10 % vitesse et récolte", { move: 0.1, harvest: 0.1 }]]],
    ["Survie", [["Cuir épais", "−10 % de dégâts reçus", { armor: 0.1 }], ["Résistant", "+15 % de PV", { hp: 0.15 }], ["Soins de fortune", "Récupère 40 % plus vite", { regen: 0.4 }], ["Increvable", "+20 % PV, −10 % dégâts reçus", { hp: 0.2, armor: 0.1 }]]],
  ],
  mage: [
    ["Feu", [["Étincelle", "Boule de feu +15 %", { abilityPower: 0.15 }], ["Brasier", "Boule de feu +20 %", { abilityPower: 0.2 }], ["Embrasement", "Boule de feu +25 %", { abilityPower: 0.25 }], ["Météore", "Boule de feu +40 %", { abilityPower: 0.4 }]]],
    ["Arcanes", [["Concentration", "Capacité 10 % plus fréquente", { abilityCd: 0.1 }], ["Flux", "Capacité 15 % plus fréquente", { abilityCd: 0.15 }], ["Canalisation", "+10 % fréquence et puissance", { abilityCd: 0.1, abilityPower: 0.1 }], ["Archimage", "Capacité 20 % plus fréquente", { abilityCd: 0.2 }]]],
    ["Bouclier de mana", [["Aura", "−10 % de dégâts reçus", { armor: 0.1 }], ["Égide", "+15 % de PV", { hp: 0.15 }], ["Barrière", "−15 % de dégâts reçus", { armor: 0.15 }], ["Invulnérable", "+20 % PV, −10 % dégâts reçus", { hp: 0.2, armor: 0.1 }]]],
    ["Bâton", [["Coup de bâton", "+20 % de dégâts au corps à corps", { dmg: 0.2 }], ["Lévitation", "+10 % de vitesse", { move: 0.1 }], ["Bâton runique", "+25 % dégâts, +10 % vitesse d'attaque", { dmg: 0.25, atkSpeed: 0.1 }], ["Sage", "Récupère 50 % plus vite", { regen: 0.5 }]]],
  ],
  druid: [
    ["Croissance", [["Main verte", "Récolte 15 % plus vite", { harvest: 0.15 }], ["Printemps", "Croissance 15 % plus fréquente", { abilityCd: 0.15 }], ["Abondance", "Récolte 20 % plus vite", { harvest: 0.2 }], ["Cœur de la forêt", "Croissance 25 % plus fréquente", { abilityCd: 0.25 }]]],
    ["Nature", [["Écorce", "−10 % de dégâts reçus", { armor: 0.1 }], ["Sève", "Récupère 40 % plus vite", { regen: 0.4 }], ["Chêne", "+20 % de PV", { hp: 0.2 }], ["Gardien", "+15 % PV, −10 % dégâts reçus", { hp: 0.15, armor: 0.1 }]]],
    ["Bêtes", [["Griffes", "+15 % de dégâts", { dmg: 0.15 }], ["Instinct", "+10 % de vitesse", { move: 0.1 }], ["Morsure", "+20 % de dégâts", { dmg: 0.2 }], ["Forme sauvage", "+15 % dégâts et vitesse d'attaque", { dmg: 0.15, atkSpeed: 0.15 }]]],
  ],
  cleric: [
    ["Soins", [["Imposition", "Soins +20 %", { abilityPower: 0.2 }], ["Grâce", "Soins +25 %", { abilityPower: 0.25 }], ["Miracle", "Soins +30 %", { abilityPower: 0.3 }], ["Saint", "Soins +40 %", { abilityPower: 0.4 }]]],
    ["Prière", [["Recueillement", "Soigne 10 % plus souvent", { abilityCd: 0.1 }], ["Ferveur", "Soigne 15 % plus souvent", { abilityCd: 0.15 }], ["Litanie", "+10 % fréquence et soins", { abilityCd: 0.1, abilityPower: 0.1 }], ["Béatitude", "Soigne 20 % plus souvent", { abilityCd: 0.2 }]]],
    ["Protection", [["Bénédiction", "−10 % de dégâts reçus", { armor: 0.1 }], ["Foi", "+15 % de PV", { hp: 0.15 }], ["Sanctuaire", "−15 % de dégâts reçus", { armor: 0.15 }], ["Paladin", "+20 % dégâts et PV", { dmg: 0.2, hp: 0.2 }]]],
  ],
  artisan: [
    ["Forge", [["Marteau", "Construit 15 % plus vite", { build: 0.15 }], ["Plans", "Construit 20 % plus vite", { build: 0.2 }], ["Ingénieur", "Construit 25 % plus vite", { build: 0.25 }], ["Maître bâtisseur", "Construit 30 % plus vite", { build: 0.3 }]]],
    ["Mine", [["Pioche", "Récolte 15 % plus vite", { harvest: 0.15 }], ["Filon", "Récolte 20 % plus vite", { harvest: 0.2 }], ["Galeries", "Récolte 25 % plus vite", { harvest: 0.25 }], ["Roi sous la montagne", "Récolte 30 % plus vite", { harvest: 0.3 }]]],
    ["Robustesse", [["Barbe tressée", "+15 % de PV", { hp: 0.15 }], ["Cuir de nain", "−10 % de dégâts reçus", { armor: 0.1 }], ["Hache de guerre", "+20 % de dégâts", { dmg: 0.2 }], ["Forteresse", "+20 % PV, −15 % dégâts reçus", { hp: 0.2, armor: 0.15 }]]],
  ],
};

/** Arbre de talents d'une classe (branches de 4 rangs ; rangs 3 et 4 coûtent 2 points). */
export function classTree(cls: ClassId): ClassNode[] {
  return TREES[cls].flatMap(([branch, nodes], b) =>
    nodes.map(([name, desc, mods], t) => ({ id: `${cls}:${b}:${t}`, name, desc, branch, tier: (t + 1) as 1 | 2 | 3 | 4, cost: t >= 2 ? 2 : 1, mods })),
  );
}

export const classBranches = (cls: ClassId) => TREES[cls].map(([b]) => b);

export function nodeById(id: string): ClassNode | undefined {
  const cls = id.split(":")[0] as ClassId;
  return TREES[cls] ? classTree(cls).find((n) => n.id === id) : undefined;
}
