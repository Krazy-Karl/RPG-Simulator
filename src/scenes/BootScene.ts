import Phaser from "phaser";
import { TILE } from "../config";

/**
 * Génère des textures provisoires en code : le jeu tourne sans aucun fichier image.
 * À remplacer plus tard par de vrais assets (ex. Kenney.nl, licence CC0).
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super("boot");
  }

  create() {
    this.makeTiles();
    this.makeLight();
    this.makeObjects();
    this.makeBuildings();
    this.makeIcons();
    this.scene.start("game");
  }

  /** Tuiles de terrain dans une seule image : 0 herbe, 1 herbe fleurie, 2 sable, 3 eau, 4 rocaille. */
  private makeTiles() {
    const tex = this.textures.createCanvas("tiles", TILE * 5, TILE)!;
    const ctx = tex.getContext();
    const tile = (i: number, base: string, dots: [string, number, number, number][]) => {
      ctx.fillStyle = base;
      ctx.fillRect(i * TILE, 0, TILE, TILE);
      for (const [c, x, y, s] of dots) {
        ctx.fillStyle = c;
        ctx.fillRect(i * TILE + x, y, s, s);
      }
    };
    tile(0, "#4a8f4a", [["#3f8140", 4, 6, 3], ["#3f8140", 20, 4, 3], ["#3f8140", 12, 18, 3], ["#3f8140", 26, 24, 3], ["#5aa05a", 14, 8, 2], ["#5aa05a", 24, 14, 2], ["#5aa05a", 3, 26, 2]]);
    tile(1, "#4d924b", [["#3f8140", 8, 22, 3], ["#3f8140", 22, 8, 3], ["#e8e2a0", 6, 8, 2], ["#e8e2a0", 24, 22, 2], ["#d98fb0", 16, 14, 2], ["#5aa05a", 28, 2, 2]]);
    tile(2, "#d8c38c", [["#c6ae74", 5, 7, 2], ["#c6ae74", 22, 12, 2], ["#c6ae74", 12, 24, 2], ["#e6d4a2", 26, 26, 2], ["#e6d4a2", 9, 15, 2]]);
    tile(3, "#3b7fc4", [["#5a9ae0", 4, 8, 6], ["#5a9ae0", 20, 20, 6], ["#5a9ae0", 12, 27, 5], ["#3270b0", 24, 4, 4]]);
    tile(4, "#7c8770", [["#6a7460", 5, 5, 4], ["#6a7460", 20, 18, 4], ["#909b84", 14, 10, 3], ["#909b84", 26, 27, 3], ["#6a7460", 9, 25, 3]]);
    tex.refresh();
  }

  /** Halo de lumière (dégradé radial) utilisé pour éclairer la nuit. */
  private makeLight() {
    const s = 256;
    const tex = this.textures.createCanvas("light", s, s)!;
    const ctx = tex.getContext();
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.55, "rgba(255,255,255,0.75)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    tex.refresh();
  }

  private tex(key: string, w: number, h: number, draw: (g: Phaser.GameObjects.Graphics) => void) {
    const g = this.make.graphics({ x: 0, y: 0 }, false);
    draw(g);
    g.generateTexture(key, w, h);
    g.destroy();
  }

  private makeObjects() {
    this.tex("tree", 32, 44, (g) => {
      g.fillStyle(0x000000, 0.2).fillEllipse(16, 42, 20, 5);
      g.fillStyle(0x6b4423).fillRect(13, 28, 6, 14);
      g.fillStyle(0x2d6a2f).fillCircle(16, 17, 13);
      g.fillStyle(0x3c8a3f).fillCircle(11, 12, 7);
      g.fillStyle(0x1f5222).fillCircle(21, 21, 6);
    });
    this.tex("rock", 32, 32, (g) => {
      g.fillStyle(0x000000, 0.2).fillEllipse(16, 27, 26, 6);
      g.fillStyle(0x7f858b).fillEllipse(16, 20, 24, 16);
      g.fillStyle(0x9ba1a7).fillEllipse(13, 16, 13, 8);
      g.fillStyle(0x666b70).fillEllipse(21, 24, 10, 5);
    });
    const bush = (berries: boolean) => (g: Phaser.GameObjects.Graphics) => {
      g.fillStyle(0x000000, 0.2).fillEllipse(16, 27, 24, 5);
      const c = berries ? 0x3f8a3a : 0x5f7d44;
      g.fillStyle(c).fillCircle(10, 20, 8).fillCircle(22, 20, 8).fillCircle(16, 13, 9);
      g.fillStyle(berries ? 0x4f9e48 : 0x6f8c52).fillCircle(13, 11, 4);
      if (berries) {
        g.fillStyle(0xd9343a);
        for (const [x, y] of [[9, 16], [19, 11], [23, 21], [13, 22], [17, 18], [26, 15]]) g.fillCircle(x, y, 2);
      }
    };
    this.tex("bush", 32, 32, bush(true));
    this.tex("bush-empty", 32, 32, bush(false));
    this.tex("villager", 32, 32, (g) => {
      g.fillStyle(0x000000, 0.25).fillEllipse(16, 28, 14, 5);
      g.fillStyle(0xc0392b).fillRect(11, 14, 10, 12);
      g.fillStyle(0x8e2a20).fillRect(11, 22, 10, 2);
      g.fillStyle(0xf1c27d).fillCircle(16, 10, 6);
      g.fillStyle(0x4a2c17).fillRect(10, 4, 12, 4);
      g.fillStyle(0x2c3e50).fillRect(11, 26, 4, 3).fillRect(17, 26, 4, 3);
    });
    this.tex("wolf", 32, 32, (g) => {
      g.fillStyle(0x000000, 0.25).fillEllipse(16, 27, 22, 5);
      g.fillStyle(0x5d6168).fillRect(7, 15, 17, 8).fillRect(8, 22, 3, 5).fillRect(20, 22, 3, 5);
      g.fillStyle(0x6e737b).fillRect(21, 10, 8, 8);
      g.fillStyle(0x5d6168).fillTriangle(22, 10, 24, 5, 26, 10).fillTriangle(25, 10, 27, 5, 29, 10);
      g.fillStyle(0x4a4e54).fillTriangle(2, 13, 8, 16, 8, 19);
      g.fillStyle(0xff3b30).fillRect(26, 12, 2, 2);
    });
    this.tex("tomb", 32, 32, (g) => {
      g.fillStyle(0x000000, 0.25).fillEllipse(16, 28, 16, 5);
      g.fillStyle(0x8a8f94).fillRoundedRect(10, 8, 12, 20, 5);
      g.fillStyle(0x5f6469).fillRect(15, 11, 2, 10).fillRect(12, 14, 8, 2);
    });
  }

  private makeBuildings() {
    this.tex("b-stock", 32, 40, (g) => {
      g.fillStyle(0x000000, 0.25).fillEllipse(16, 38, 28, 5);
      g.fillStyle(0x8b5a2b).fillRect(4, 14, 24, 24);
      g.fillStyle(0x6b4423).fillRect(4, 21, 24, 2).fillRect(4, 29, 24, 2).fillRect(4, 14, 2, 24).fillRect(26, 14, 2, 24);
      g.fillStyle(0xa06a35).fillRect(2, 10, 28, 6);
      g.fillStyle(0xd8c38c).fillRect(7, 5, 9, 6);
      g.fillStyle(0x7f858b).fillRect(18, 6, 8, 5);
    });
    this.tex("b-campfire", 32, 32, (g) => {
      g.fillStyle(0x6f747a);
      for (const [x, y] of [[8, 22], [16, 26], [24, 22], [10, 15], [22, 15]]) g.fillCircle(x, y, 3);
      g.fillStyle(0x6b4423).fillRect(9, 20, 14, 3);
      g.fillStyle(0x5a3a1e).fillRect(11, 17, 10, 3);
      g.fillStyle(0xf08a24).fillTriangle(10, 20, 16, 5, 22, 20);
      g.fillStyle(0xffd34d).fillTriangle(13, 20, 16, 11, 19, 20);
    });
    this.tex("b-hut", 64, 72, (g) => {
      g.fillStyle(0x000000, 0.25).fillEllipse(32, 70, 60, 6);
      g.fillStyle(0x9b6b3d).fillRect(6, 30, 52, 40);
      g.fillStyle(0x845a32);
      for (let y = 36; y < 70; y += 7) g.fillRect(6, y, 52, 1);
      g.fillStyle(0x7a3b2e).fillTriangle(0, 34, 32, 4, 64, 34);
      g.fillStyle(0x93493a).fillTriangle(8, 31, 32, 10, 56, 31);
      g.fillStyle(0x5a3a1e).fillRect(26, 48, 12, 22);
      g.fillStyle(0xf3d27a).fillRect(44, 42, 8, 8);
      g.fillStyle(0xf3d27a).fillRect(12, 42, 8, 8);
    });
  }

  private makeIcons() {
    this.tex("icon-wood", 16, 16, (g) => {
      g.fillStyle(0x8b5a2b).fillRect(1, 5, 12, 7);
      g.fillStyle(0xc89a62).fillCircle(13, 8.5, 3.5);
      g.fillStyle(0x8b5a2b).fillCircle(13, 8.5, 1.2);
    });
    this.tex("icon-stone", 16, 16, (g) => {
      g.fillStyle(0x7f858b).fillEllipse(8, 10, 14, 10);
      g.fillStyle(0xa3a9af).fillEllipse(6, 8, 6, 4);
    });
    this.tex("icon-food", 16, 16, (g) => {
      g.fillStyle(0x3f8a3a).fillEllipse(9, 3, 6, 3);
      g.fillStyle(0xd9343a).fillCircle(5, 9, 3.5).fillCircle(11, 10, 3.5).fillCircle(8, 5.5, 3);
    });
  }
}
