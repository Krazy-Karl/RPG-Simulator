export const TILE = 32;
/**
 * Densité de pixels de l'écran : on dessine en vraie résolution (texte net sur téléphone).
 * Plafonnée à 2 pour garder de la fluidité.
 */
export const DPR = Math.min(2, Math.max(1, typeof window === "undefined" ? 1 : window.devicePixelRatio || 1));
/** Taille de la carte (choisie à la création ; liaison « vivante » : à fixer avant de créer la colonie). */
export let MAP_W = 80;
export let MAP_H = 60;
export const MAP_SIZES = { normal: { w: 80, h: 60, name: "Normal" }, large: { w: 128, h: 96, name: "Grand" } } as const;
export type MapSize = keyof typeof MAP_SIZES;
export function setMapSize(w: number, h: number) {
  MAP_W = w;
  MAP_H = h;
}
