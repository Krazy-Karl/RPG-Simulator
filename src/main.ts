import Phaser from "phaser";
import { BootScene } from "./scenes/BootScene";
import { GameScene } from "./scenes/GameScene";
import { NewGameScene } from "./scenes/NewGameScene";
import { UIScene } from "./scenes/UIScene";
import { DPR } from "./config";
import { Capacitor } from "@capacitor/core";
import { StatusBar } from "@capacitor/status-bar";

/** Taille réelle (CSS) de la zone de jeu. */
function parentSize() {
  const el = document.getElementById("game");
  return { w: el?.clientWidth || window.innerWidth, h: el?.clientHeight || window.innerHeight };
}

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  backgroundColor: "#1b2b1d",
  pixelArt: true,
  // Canevas en pixels réels de l'écran (taille du conteneur × DPR), ajusté par Phaser (mode FIT) :
  // net sur téléphone, et Phaser fait lui-même la correspondance entre le doigt et le jeu.
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: Math.round(parentSize().w * DPR),
    height: Math.round(parentSize().h * DPR),
  },
  input: { activePointers: 2 },
  scene: [BootScene, NewGameScene, GameScene, UIScene],
});

const fitScreen = () => {
  const { w, h } = parentSize();
  const W = Math.round(w * DPR);
  const H = Math.round(h * DPR);
  if (W !== game.scale.gameSize.width || H !== game.scale.gameSize.height) game.scale.setGameSize(W, H);
  game.scale.refresh();
};
window.addEventListener("resize", fitScreen);
window.addEventListener("orientationchange", () => setTimeout(fitScreen, 200));
document.addEventListener("fullscreenchange", () => setTimeout(fitScreen, 200));
window.visualViewport?.addEventListener("resize", () => setTimeout(fitScreen, 50));
// La position de l'écran de jeu peut bouger sans événement (barre d'adresse, plein écran, appli) :
// on la recalcule régulièrement pour que le toucher tombe toujours au bon endroit.
setInterval(fitScreen, 1000);

// Nombre réel de doigts posés (vérité du navigateur) : évite qu'un « doigt fantôme » transforme un glissement en zoom.
const w = window as unknown as { __touches?: number };
for (const ev of ["touchstart", "touchmove", "touchend", "touchcancel"]) {
  window.addEventListener(ev, (e) => (w.__touches = (e as TouchEvent).touches.length), { capture: true, passive: true });
}
window.addEventListener("blur", () => (w.__touches = 0));

// Accès de debug (tests automatisés, console du navigateur)
(window as unknown as { __game: Phaser.Game }).__game = game;

// Dans l'appli Android : barre d'état masquée (le plein écran immersif est géré côté Android)
if (Capacitor.isNativePlatform()) StatusBar.hide().catch(() => {});
