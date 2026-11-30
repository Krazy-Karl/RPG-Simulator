import Phaser from "phaser";

/** Interface par-dessus le jeu (ressources, aide). Caméra séparée, non zoomée. */
export class UIScene extends Phaser.Scene {
  private woodText!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;

  constructor() {
    super("ui");
  }

  create() {
    const style = { fontFamily: "sans-serif", color: "#ffffff", backgroundColor: "#00000088", padding: { x: 10, y: 6 } };
    this.woodText = this.add.text(12, 12, "", { ...style, fontSize: "20px" }).setDepth(10);
    this.hint = this.add
      .text(0, 0, "Touche le sol pour déplacer · touche un arbre pour le couper", { ...style, fontSize: "14px" })
      .setOrigin(0.5, 1);

    const place = () => this.hint.setPosition(this.scale.width / 2, this.scale.height - 12);
    place();
    this.scale.on("resize", place);

    const game = this.scene.get("game");
    const refresh = () => this.woodText.setText(`🪵 Bois : ${game.registry.get("wood") ?? 0}`);
    refresh();
    game.registry.events.on("changedata-wood", refresh);

    // L'aide disparaît après quelques secondes
    this.time.delayedCall(8000, () => this.tweens.add({ targets: this.hint, alpha: 0, duration: 800 }));
  }
}
