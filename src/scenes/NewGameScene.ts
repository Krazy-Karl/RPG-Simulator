import Phaser from "phaser";
import { CLASS_LIST, CLASSES, type ClassId, EVOLUTIONS } from "../game/classes";

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const COL = { bg: 0x142017, card: 0x1c2a21, on: 0x2f5d2c, edge: 0x34463a, gold: 0xe9c46a, text: "#f1ede2", muted: "#aab5a6" };

/** Écran de création : classe du héros, vitesse d'évolution du monde, numéro de monde. */
export class NewGameScene extends Phaser.Scene {
  private heroClass: ClassId = "warrior";
  private evolution = 1;
  private seed = Math.floor(Math.random() * 1e9);
  private root!: Phaser.GameObjects.Container;
  private classCards: { id: ClassId; bg: Phaser.GameObjects.Rectangle }[] = [];
  private evoRows: { value: number; bg: Phaser.GameObjects.Rectangle }[] = [];
  private abilityText!: Phaser.GameObjects.Text;
  private seedText!: Phaser.GameObjects.Text;

  constructor() {
    super("newgame");
  }

  private text(x: number, y: number, s: string, size = 13, color = COL.text) {
    return this.add.text(x, y, s, { fontFamily: FONT, fontSize: `${size}px`, color });
  }

  private button(x: number, y: number, label: string, onTap: () => void, size = 14, bg = "#243329") {
    const t = this.add
      .text(x, y, label, { fontFamily: FONT, fontSize: `${size}px`, color: COL.text, backgroundColor: bg, padding: { x: 12, y: 7 } })
      .setInteractive({ useHandCursor: true });
    t.on("pointerdown", onTap);
    return t;
  }

  create() {
    this.classCards = [];
    this.evoRows = [];
    this.cameras.main.setBackgroundColor(COL.bg);
    const W = 820;
    const items: Phaser.GameObjects.GameObject[] = [];

    items.push(this.add.image(30, 34, "villager").setScale(1.2));
    items.push(this.text(56, 18, "Nouvelle partie", 22).setFontStyle("bold"));
    items.push(this.text(58, 46, "Un monde neuf, généré pour toi", 12, COL.muted));

    // Classe du héros : grille 2 × 3
    items.push(this.text(16, 78, "Classe du héros", 14, COL.muted));
    CLASS_LIST.forEach((id, i) => {
      const k = CLASSES[id];
      const x = 16 + (i % 2) * 222;
      const y = 100 + Math.floor(i / 2) * 64;
      const bg = this.add.rectangle(x, y, 214, 56, COL.card).setOrigin(0).setStrokeStyle(1, COL.edge).setInteractive({ useHandCursor: true });
      bg.on("pointerdown", () => {
        this.heroClass = id;
        this.refresh();
      });
      this.classCards.push({ id, bg });
      items.push(bg, this.text(x + 10, y + 7, `${k.symbol}  ${k.name}`, 14).setFontStyle("bold"), this.text(x + 10, y + 29, k.desc, 11, COL.muted).setWordWrapWidth(196));
    });
    this.abilityText = this.text(16, 296, "", 12).setWordWrapWidth(436);
    items.push(this.abilityText);

    // Évolution du monde
    const ex = 476;
    items.push(this.text(ex, 78, "Évolution du monde sans toi", 14, COL.muted));
    EVOLUTIONS.forEach((e, i) => {
      const y = 100 + i * 46;
      const bg = this.add.rectangle(ex, y, 328, 40, COL.card).setOrigin(0).setStrokeStyle(1, COL.edge).setInteractive({ useHandCursor: true });
      bg.on("pointerdown", () => {
        this.evolution = e.value;
        this.refresh();
      });
      this.evoRows.push({ value: e.value, bg });
      items.push(bg, this.text(ex + 10, y + 11, e.name, 14).setFontStyle("bold"), this.text(ex + 86, y + 13, e.desc, 11, COL.muted));
    });
    items.push(this.text(ex, 290, "Hameaux indépendants, tanières de loups et forêts\névoluent à ce rythme. Toi seul peux détruire une tanière.", 11, COL.muted).setLineSpacing(3));

    this.seedText = this.text(16, 334, "", 12, COL.muted);
    items.push(this.seedText);
    items.push(
      this.button(170, 326, "Autre monde", () => {
        this.seed = Math.floor(Math.random() * 1e9);
        this.refresh();
      }, 12),
    );
    const start = this.button(W - 16, 326, "Commencer ▶", () => this.start(), 16, "#3f7f3a").setOrigin(1, 0);
    items.push(start);

    this.root = this.add.container(0, 0, items);
    this.refresh();
    this.layout();
    this.scale.on("resize", this.layout, this);
    this.events.once("shutdown", () => this.scale.off("resize", this.layout, this));
  }

  private layout() {
    const W = 820;
    const H = 380;
    const sc = Math.min(1.4, (this.scale.width - 16) / W, (this.scale.height - 16) / H);
    this.root.setScale(sc).setPosition((this.scale.width - W * sc) / 2, (this.scale.height - H * sc) / 2);
  }

  private refresh() {
    for (const c of this.classCards) {
      const on = c.id === this.heroClass;
      c.bg.setFillStyle(on ? COL.on : COL.card).setStrokeStyle(on ? 2 : 1, on ? COL.gold : COL.edge);
    }
    for (const r of this.evoRows) {
      const on = r.value === this.evolution;
      r.bg.setFillStyle(on ? COL.on : COL.card).setStrokeStyle(on ? 2 : 1, on ? COL.gold : COL.edge);
    }
    const k = CLASSES[this.heroClass];
    this.abilityText.setText(`${k.ability} : ${k.abilityDesc}`);
    this.seedText.setText(`Monde n° ${this.seed}`);
  }

  private start() {
    this.scene.start("game", { fresh: true, seed: this.seed, opts: { evolution: this.evolution, heroClass: this.heroClass } });
  }
}
