import Phaser from "phaser";
import { BootScene } from "./scenes/BootScene";
import { GameScene } from "./scenes/GameScene";
import { NewGameScene } from "./scenes/NewGameScene";
import { UIScene } from "./scenes/UIScene";
import { DPR } from "./config";
import { Capacitor } from "@capacitor/core";
import { StatusBar } from "@capacitor/status-bar";

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  backgroundColor: "#1b2b1d",
  pixelArt: true,
  // Canevas en pixels réels de l'écran, affiché à la taille CSS (zoom 1/DPR) : tout reste net
  scale: {
    mode: Phaser.Scale.NONE,
    width: Math.round(window.innerWidth * DPR),
    height: Math.round(window.innerHeight * DPR),
    zoom: 1 / DPR,
  },
  input: { activePointers: 2 },
  scene: [BootScene, NewGameScene, GameScene, UIScene],
});

const fitScreen = () => {
  game.scale.resize(Math.round(window.innerWidth * DPR), Math.round(window.innerHeight * DPR));
  game.scale.updateBounds();
};
window.addEventListener("resize", fitScreen);
window.addEventListener("orientationchange", () => setTimeout(fitScreen, 200));
document.addEventListener("fullscreenchange", () => setTimeout(fitScreen, 200));
window.visualViewport?.addEventListener("resize", () => setTimeout(fitScreen, 50));
// La position de l'écran de jeu peut bouger sans événement (barre d'adresse, plein écran, appli) :
// on la recalcule régulièrement pour que le toucher tombe toujours au bon endroit.
setInterval(() => game.scale.updateBounds(), 1000);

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
