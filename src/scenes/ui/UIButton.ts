import Phaser from "phaser";

/** Couleurs « logiques » des anciens boutons texte → habillage graphique. */
export const BTN_ON = "#3f7f3a";
export const BTN_DANGER = "#7a2a22";

/**
 * Bouton habillé (pack Kenney « UI Pack : RPG Extension », CC0) : planche de bois, texte clair.
 * Même interface que l'ancien bouton texte (setText, setBackgroundColor, width…), pour ne rien casser.
 * Le fond est en double résolution puis réduit de moitié : net sur les écrans haute densité.
 */
export class UIButton extends Phaser.GameObjects.Container {
  readonly label: Phaser.GameObjects.Text;
  readonly bg: Phaser.GameObjects.NineSlice;
  private mode: "normal" | "on" | "danger" = "normal";
  private readonly padX: number;
  private readonly padY: number;

  constructor(scene: Phaser.Scene, x: number, y: number, text: string, style: Phaser.Types.GameObjects.Text.TextStyle, padX = 10, padY = 6) {
    super(scene, x, y);
    this.padX = padX;
    this.padY = padY;
    this.bg = scene.add.nineslice(0, 0, "ui-btn", undefined, 40, 40, 14, 14, 12, 16).setOrigin(0).setScale(0.5);
    this.label = scene.add.text(padX, padY - 1, text, { color: "#fbf3e2", fontStyle: "bold", ...style, stroke: "#3b2412", strokeThickness: 2 });
    this.add([this.bg, this.label]);
    scene.add.existing(this);
    this.relayout();
    this.setInteractive(new Phaser.Geom.Rectangle(0, 0, this.width, this.height), Phaser.Geom.Rectangle.Contains);
    if (this.input) this.input.cursor = "pointer";
    this.on("pointerdown", () => this.bg.setTexture(this.tex(true)));
    this.on("pointerup", () => this.bg.setTexture(this.tex(false)));
    this.on("pointerout", () => this.bg.setTexture(this.tex(false)));
  }

  private tex(pressed: boolean) {
    const base = this.mode === "on" ? "ui-btn-on" : this.mode === "danger" ? "ui-btn-grey" : "ui-btn";
    return pressed ? `${base}-down` : base;
  }

  /** Petite légende sous l'icône (barres d'outils). */
  caption?: Phaser.GameObjects.Text;

  setCaption(s: string) {
    if (!this.caption) {
      this.caption = this.scene.add.text(0, 0, s, { fontFamily: this.label.style.fontFamily, fontSize: "9px", color: "#f3e3c0", resolution: this.label.style.resolution, stroke: "#2b1a0c", strokeThickness: 2 }).setOrigin(0.5, 0);
      this.add(this.caption);
    } else this.caption.setText(s);
    this.relayout();
    return this;
  }

  private relayout() {
    const capW = this.caption ? this.caption.width + 8 : 0;
    const capH = this.caption ? this.caption.height - 2 : 0;
    const w = Math.ceil(Math.max(this.label.width + this.padX * 2, capW));
    const h = Math.ceil(this.label.height + this.padY * 2 + capH);
    this.label.setX((w - this.label.width) / 2);
    this.caption?.setPosition(w / 2, this.label.y + this.label.height - 3);
    this.bg.setSize(w * 2, h * 2);
    this.setSize(w, h);
    if (this.input?.hitArea) (this.input.hitArea as Phaser.Geom.Rectangle).setTo(0, 0, w, h);
  }

  get text() {
    return this.label.text;
  }

  setText(s: string) {
    this.label.setText(s);
    this.relayout();
    return this;
  }

  /** « Allumé » (vert dans l'ancienne interface) → planche claire ; « danger » → pierre grise teintée. */
  setBackgroundColor(c: string) {
    this.mode = c === BTN_ON ? "on" : c === BTN_DANGER ? "danger" : "normal";
    // Sélection : planche dorée bien visible
    this.bg.setTexture(this.tex(false)).setTint(this.mode === "danger" ? 0xff9a8a : this.mode === "on" ? 0xffc04a : 0xffffff);
    this.label.setColor(this.mode === "on" ? "#2b1a0c" : "#fbf3e2").setStroke(this.mode === "on" ? "#ffe3a0" : "#3b2412", 2);
    return this;
  }

  setColor(c: string) {
    this.label.setColor(c);
    return this;
  }

  setFontStyle(s: string) {
    this.label.setFontStyle(s);
    this.relayout();
    return this;
  }
}
