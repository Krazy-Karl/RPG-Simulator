import Phaser from "phaser";
import { TILE } from "../config";

/**
 * Génère des textures simples en code, pour avoir un jeu qui tourne sans aucun fichier image.
 * Plus tard : remplacer par de vrais assets (ex. Kenney.nl, licence CC0) via this.load.image(...).
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super("boot");
  }

  create() {
    this.makeGrass();
    this.makeWater();
    this.makeTree();
    this.makeVillager();
    this.scene.start("game");
    this.scene.launch("ui");
  }

  private tex(key: string, draw: (g: Phaser.GameObjects.Graphics) => void) {
    const g = this.make.graphics({ x: 0, y: 0 }, false);
    draw(g);
    g.generateTexture(key, TILE, TILE);
    g.destroy();
  }

  private makeGrass() {
    this.tex("grass", (g) => {
      g.fillStyle(0x4a8f4a).fillRect(0, 0, TILE, TILE);
      g.fillStyle(0x3f8140);
      for (const [x, y] of [[4, 6], [20, 4], [12, 18], [26, 24], [6, 26]]) g.fillRect(x, y, 3, 3);
      g.fillStyle(0x5aa05a);
      for (const [x, y] of [[14, 8], [24, 14], [3, 15], [18, 27]]) g.fillRect(x, y, 2, 2);
    });
  }

  private makeWater() {
    this.tex("water", (g) => {
      g.fillStyle(0x3b7fc4).fillRect(0, 0, TILE, TILE);
      g.fillStyle(0x5a9ae0);
      for (const [x, y] of [[4, 8], [20, 20], [10, 26]]) g.fillRect(x, y, 8, 2);
    });
  }

  private makeTree() {
    this.tex("tree", (g) => {
      g.fillStyle(0x6b4423).fillRect(13, 18, 6, 12);
      g.fillStyle(0x2d6a2f).fillCircle(16, 12, 11);
      g.fillStyle(0x3c8a3f).fillCircle(12, 9, 6);
      g.fillStyle(0x1f5222).fillCircle(21, 15, 5);
    });
  }

  private makeVillager() {
    this.tex("villager", (g) => {
      g.fillStyle(0x000000, 0.25).fillEllipse(16, 28, 14, 5);
      g.fillStyle(0xc0392b).fillRect(11, 14, 10, 12); // tunique
      g.fillStyle(0xf1c27d).fillCircle(16, 10, 6); // tête
      g.fillStyle(0x4a2c17).fillRect(10, 4, 12, 4); // cheveux
      g.fillStyle(0x2c3e50).fillRect(11, 26, 4, 3).fillRect(17, 26, 4, 3); // pieds
    });
  }
}
