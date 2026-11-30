import Phaser from "phaser";

const SPEEDS: { label: string; value: number }[] = [
  { label: "⏸", value: 0 },
  { label: "▶", value: 1 },
  { label: "▶▶", value: 2 },
  { label: "▶▶▶", value: 3 },
];

/** Interface par-dessus le jeu : ressources, heure, vitesse, aide, et voile de nuit. */
export class UIScene extends Phaser.Scene {
  private night!: Phaser.GameObjects.Rectangle;
  private wood!: Phaser.GameObjects.Text;
  private queue!: Phaser.GameObjects.Text;
  private time_!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;
  private buttons: Phaser.GameObjects.Text[] = [];
  private game_!: Phaser.Scene;

  constructor() {
    super("ui");
  }

  create() {
    this.game_ = this.scene.get("game");
    const base = { fontFamily: "sans-serif", color: "#ffffff", backgroundColor: "#000000aa", padding: { x: 10, y: 6 } };

    // Voile sombre : plus la nuit est noire, plus il est opaque (sous l'interface)
    this.night = this.add.rectangle(0, 0, 10, 10, 0x0a1230, 0).setOrigin(0).setDepth(0);

    this.wood = this.add.text(12, 12, "", { ...base, fontSize: "18px" }).setDepth(10);
    this.queue = this.add.text(12, 52, "", { ...base, fontSize: "14px" }).setDepth(10);
    this.time_ = this.add.text(0, 12, "", { ...base, fontSize: "16px" }).setOrigin(0.5, 0).setDepth(10);
    this.hint = this.add
      .text(
        0,
        0,
        "Touche le sol : aller là · touche un arbre : l'ajouter à la file\nAppui long + glisser : ramasser toute une zone",
        { ...base, fontSize: "13px", align: "center" },
      )
      .setOrigin(0.5, 1)
      .setDepth(10);

    this.buttons = SPEEDS.map((s) =>
      this.add
        .text(0, 12, s.label, { ...base, fontSize: "18px" })
        .setOrigin(1, 0)
        .setDepth(10)
        .setInteractive({ useHandCursor: true })
        .on("pointerdown", () => this.game_.registry.set("speed", s.value)),
    );

    this.layout();
    this.scale.on("resize", () => this.layout());
    this.time.delayedCall(10000, () => this.tweens.add({ targets: this.hint, alpha: 0, duration: 800 }));
  }

  private layout() {
    const { width, height } = this.scale;
    this.night.setSize(width, height);
    this.time_.setPosition(width / 2, 12);
    this.hint.setPosition(width / 2, height - 10);
    let right = width - 12;
    const rects: { x: number; y: number; w: number; h: number }[] = [];
    for (const b of [...this.buttons].reverse()) {
      b.setPosition(right, 12);
      right -= b.width + 8;
    }
    for (const b of this.buttons) rects.push({ x: b.x - b.width, y: b.y, w: b.width, h: b.height });
    this.game_.registry.set("uiRects", rects);
  }

  update() {
    const r = this.game_.registry;
    this.wood.setText(`🪵 Bois : ${r.get("wood") ?? 0}`);
    const q = (r.get("queueLength") as number) ?? 0;
    this.queue.setText(q > 0 ? `Ordres en cours : ${q}` : "Aucun ordre");
    this.time_.setText((r.get("timeLabel") as string) ?? "");
    this.night.setFillStyle(0x0a1230, ((r.get("darkness") as number) ?? 0) * 0.62);

    const speed = r.get("speed") as number;
    this.buttons.forEach((b, i) => b.setBackgroundColor(SPEEDS[i].value === speed ? "#2e7d3aff" : "#000000aa"));
  }
}
