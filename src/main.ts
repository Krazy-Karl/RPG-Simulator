import Phaser from "phaser";
import { BootScene } from "./scenes/BootScene";
import { GameScene } from "./scenes/GameScene";
import { NewGameScene } from "./scenes/NewGameScene";
import { UIScene } from "./scenes/UIScene";

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  backgroundColor: "#1b2b1d",
  pixelArt: true,
  scale: {
    mode: Phaser.Scale.RESIZE,
    width: window.innerWidth,
    height: window.innerHeight,
  },
  input: { activePointers: 2 },
  scene: [BootScene, NewGameScene, GameScene, UIScene],
});

// Accès de debug (tests automatisés, console du navigateur)
(window as unknown as { __game: Phaser.Game }).__game = game;
