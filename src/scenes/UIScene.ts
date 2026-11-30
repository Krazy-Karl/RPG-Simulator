import Phaser from "phaser";
import { TILE } from "../config";
import { BLUEPRINTS, BUILD_ORDER, type BuildingType } from "../game/buildings";
import type { Colony } from "../game/colony";
import { bagToString, ITEM_LIST, ITEMS, type Item } from "../game/items";
import { evolutionName } from "../game/classes";
import { BRANCHES, levelOf, MAX_LEVEL, OCCUPATIONS, occupationName, PERK_LIST, PERKS, type PerkId, SKILL_LIST, SKILLS, XP_PER_LEVEL } from "../game/skills";
import { TRAITS, TRUST_TO_RECRUIT } from "../game/traits";
import { HUNGRY, TIRED, type Villager } from "../game/Villager";
import type { GameScene } from "./GameScene";

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const COL = {
  panel: 0x101813,
  edge: 0x34463a,
  text: "#f1ede2",
  muted: "#aab5a6",
  good: 0x7cc36b,
  warn: 0xe9a93c,
  bad: 0xe0604c,
  btn: "#243329",
  btnOn: "#3f7f3a",
};
const SPEEDS = [
  { label: "❚❚", value: 0 },
  { label: "▶", value: 1 },
  { label: "▶▶", value: 2 },
  { label: "▶▶▶", value: 3 },
];
const CARD_W = 262;
const CARD_H = 112;
const SLOT = 26;

type Text = Phaser.GameObjects.Text;
type Rect = Phaser.GameObjects.Rectangle;

/** Interface par-dessus le jeu. Lit l'état de la partie à chaque image, envoie des commandes via game.events. */
export class UIScene extends Phaser.Scene {
  private gs!: GameScene;
  private colony!: Colony;
  private night!: Phaser.GameObjects.RenderTexture;
  private brush!: Phaser.GameObjects.Image;

  private stockBg!: Rect;
  private stockIcons: Phaser.GameObjects.Image[] = [];
  private stockTexts: Text[] = [];
  private capText!: Text;
  private clockText!: Text;
  private speedBtns: Text[] = [];
  private gearBtn!: Text;

  private cardBg!: Rect;
  private nameText!: Text;
  private statusText!: Text;
  private bars: { label: Text; bg: Rect; fill: Rect }[] = [];
  private slots: { bg: Rect; icon: Phaser.GameObjects.Image; n: Text }[] = [];
  private heroBtns: Text[] = [];

  private buildBtn!: Text;
  private followBtn!: Text;
  private ordersText!: Text;

  private menu!: Phaser.GameObjects.Container;
  private menuRows: { bg: Rect; cost: Text; type: BuildingType }[] = [];
  private placeBar!: Phaser.GameObjects.Container;
  private placeText!: Text;
  private placeOk!: Text;
  private gearPanel!: Phaser.GameObjects.Container;
  private newGameBtn!: Text;
  private confirmNew = false;

  private traitsText!: Text;
  private tabs: Text[] = [];
  private tabKey = "";
  private npcPanel!: Phaser.GameObjects.Container;
  private npcId: number | null = null;
  private npcName!: Text;
  private npcSub!: Text;
  private npcTraits!: Text;
  private npcTrustFill!: Rect;
  private npcTrustText!: Text;
  private npcRecruit!: Text;

  private occBtn!: Text;
  private talentBtn!: Text;
  private occMenu!: Phaser.GameObjects.Container;
  private talents!: Phaser.GameObjects.Container;
  private talentTitle!: Text;
  private talentPoints!: Text;
  private skillRows: { lvl: Text; fill: Rect }[] = [];
  private perkCells: { id: PerkId; bg: Rect; name: Text; cost: Text }[] = [];

  private toastText!: Text;
  private toastTimer?: Phaser.Time.TimerEvent;
  private hint!: Text;

  constructor() {
    super("ui");
  }

  create() {
    this.gs = this.scene.get("game") as GameScene;
    this.colony = this.gs.colony;
    this.stockIcons = [];
    this.stockTexts = [];
    this.speedBtns = [];
    this.bars = [];
    this.slots = [];
    this.heroBtns = [];
    this.menuRows = [];
    this.tabs = [];
    this.tabKey = "";
    this.skillRows = [];
    this.perkCells = [];
    this.npcId = null;
    this.confirmNew = false;

    this.night = this.add.renderTexture(0, 0, this.scale.width, this.scale.height).setOrigin(0).setDepth(0);
    this.brush = this.make.image({ key: "light", add: false });

    this.createTopBar();
    this.createCard();
    this.createActions();
    this.createBuildMenu();
    this.createPlaceBar();
    this.createGearPanel();
    this.createNpcPanel();
    this.createOccupationMenu();
    this.createTalents();

    this.toastText = this.text(0, 0, "", 14).setOrigin(0.5, 0).setDepth(40).setBackgroundColor("#000000cc").setPadding(10, 6, 10, 6).setVisible(false);
    this.hint = this.text(0, 0, "Touche un arbre, un rocher ou un buisson : il va le récolter\nAppui long + glisser : toute une zone · Glisser : déplacer la vue", 13)
      .setOrigin(0.5)
      .setAlign("center")
      .setBackgroundColor("#000000aa")
      .setPadding(10, 6, 10, 6)
      .setDepth(30);
    this.time.delayedCall(12000, () => this.tweens.add({ targets: this.hint, alpha: 0, duration: 800 }));

    const ev = this.game.events;
    const onToast = (m: string) => this.toast(m);
    const onPlace = (s: { type: BuildingType; valid: boolean; set: boolean }) => this.showPlaceBar(s);
    const onPlaceEnd = () => this.placeBar.setVisible(false);
    const onNpcOpen = (id: number) => this.openNpc(id);
    const onNpcClose = () => this.closeNpc();
    ev.on("toast", onToast);
    ev.on("place:update", onPlace);
    ev.on("place:end", onPlaceEnd);
    ev.on("npc:open", onNpcOpen);
    ev.on("npc:close", onNpcClose);
    this.events.once("shutdown", () => {
      ev.off("toast", onToast);
      ev.off("place:update", onPlace);
      ev.off("place:end", onPlaceEnd);
      ev.off("npc:open", onNpcOpen);
      ev.off("npc:close", onNpcClose);
      this.scale.off("resize", this.layout, this);
    });

    this.layout();
    this.scale.on("resize", this.layout, this);
  }

  // ---------- Fabrication des éléments ----------

  private text(x: number, y: number, s: string, size = 14, color = COL.text): Text {
    return this.add.text(x, y, s, { fontFamily: FONT, fontSize: `${size}px`, color }).setDepth(21);
  }

  private panel(w: number, h: number, alpha = 0.85): Rect {
    return this.add.rectangle(0, 0, w, h, COL.panel, alpha).setOrigin(0).setStrokeStyle(1, COL.edge).setDepth(15).setInteractive();
  }

  private button(label: string, onTap: () => void, size = 15): Text {
    const t = this.add
      .text(0, 0, label, { fontFamily: FONT, fontSize: `${size}px`, color: COL.text, backgroundColor: COL.btn, padding: { x: 10, y: 6 } })
      .setDepth(22)
      .setInteractive({ useHandCursor: true });
    t.on("pointerdown", onTap);
    return t;
  }

  private createTopBar() {
    this.stockBg = this.panel(10, 30);
    for (const i of ITEM_LIST) {
      this.stockIcons.push(this.add.image(0, 0, ITEMS[i].icon).setDepth(21).setScale(1.1));
      this.stockTexts.push(this.text(0, 0, "0", 15));
    }
    this.capText = this.text(0, 0, "", 12, COL.muted);
    this.clockText = this.text(0, 0, "", 15).setOrigin(0.5, 0).setBackgroundColor("#101813d9").setPadding(10, 6, 10, 6).setInteractive();
    this.speedBtns = SPEEDS.map((s) => this.button(s.label, () => this.gs.registry.set("speed", s.value), 14));
    this.gearBtn = this.button("⚙", () => this.toggleGear(), 14);
  }

  private createCard() {
    this.cardBg = this.panel(CARD_W, CARD_H);
    this.cardBg.on("pointerdown", () => this.game.events.emit("cam:follow"));
    this.nameText = this.text(0, 0, "", 15).setFontStyle("bold");
    this.traitsText = this.text(0, 0, "", 11, COL.muted);
    this.statusText = this.text(0, 0, "", 12, COL.muted);
    for (const label of ["Faim", "Énergie", "Santé"]) {
      this.bars.push({
        label: this.text(0, 0, label, 11, COL.muted),
        bg: this.add.rectangle(0, 0, 74, 7, 0x000000, 0.6).setOrigin(0).setDepth(20),
        fill: this.add.rectangle(0, 0, 74, 7, COL.good).setOrigin(0).setDepth(21),
      });
    }
    for (let i = 0; i < 11; i++) {
      this.slots.push({
        bg: this.add.rectangle(0, 0, SLOT, SLOT, 0x000000, 0.45).setOrigin(0).setStrokeStyle(1, COL.edge).setDepth(20),
        icon: this.add.image(0, 0, "icon-wood").setDepth(21).setVisible(false),
        n: this.text(0, 0, "", 10).setOrigin(1, 1).setDepth(22),
      });
    }
    this.heroBtns = [
      this.button("Manger", () => this.game.events.emit("hero:eat"), 13),
      this.button("Dormir", () => this.game.events.emit("hero:sleep"), 13),
      this.button("Annuler", () => this.game.events.emit("hero:cancel"), 13),
    ];
    this.talentBtn = this.button("Talents", () => this.openTalents(), 13);
    this.occBtn = this.button("Métier : Libre", () => this.toggleOccMenu(), 13);
  }

  private createActions() {
    this.buildBtn = this.button("Construire", () => this.openMenu(), 15);
    this.followBtn = this.button("◎", () => this.game.events.emit("cam:follow"), 15);
    this.ordersText = this.text(0, 0, "", 12, COL.muted).setOrigin(1, 1);
  }

  private createBuildMenu() {
    const rowH = 52;
    const w = 330;
    const h = 46 + BUILD_ORDER.length * (rowH + 6);
    const bg = this.panel(w, h);
    const title = this.text(14, 12, "Construire", 16).setFontStyle("bold");
    const close = this.button("✕", () => this.menu.setVisible(false), 14).setPosition(w - 40, 8);
    const items: Phaser.GameObjects.GameObject[] = [bg, title, close];
    BUILD_ORDER.forEach((type, i) => {
      const bp = BLUEPRINTS[type];
      const y = 44 + i * (rowH + 6);
      const row = this.add.rectangle(10, y, w - 20, rowH, 0x1c2a21, 1).setOrigin(0).setStrokeStyle(1, COL.edge).setInteractive({ useHandCursor: true });
      row.on("pointerdown", () => {
        this.menu.setVisible(false);
        this.game.events.emit("build:choose", type);
      });
      const icon = this.add.image(36, y + rowH / 2, bp.texture).setScale(bp.w > 1 ? 0.55 : 0.9);
      const name = this.text(62, y + 7, `${bp.name}${bp.w > 1 ? "  (2×2)" : ""}`, 14).setFontStyle("bold");
      const desc = this.text(62, y + 28, bp.desc, 12, COL.muted);
      const cost = this.text(w - 22, y + 8, "", 12).setOrigin(1, 0);
      this.menuRows.push({ bg: row, cost, type });
      items.push(row, icon, name, desc, cost);
    });
    this.menu = this.add.container(0, 0, items).setDepth(50).setVisible(false).setSize(w, h);
  }

  private createPlaceBar() {
    const bg = this.panel(360, 44);
    this.placeText = this.text(12, 13, "", 13);
    this.placeOk = this.button("✓ Construire", () => this.game.events.emit("build:confirm"), 13).setPosition(196, 7);
    const cancel = this.button("✕", () => this.game.events.emit("build:cancel"), 13).setPosition(318, 7);
    this.placeBar = this.add.container(0, 0, [bg, this.placeText, this.placeOk, cancel]).setDepth(50).setVisible(false).setSize(360, 44);
  }

  private createGearPanel() {
    const bg = this.panel(230, 96);
    const seed = this.text(12, 10, `Monde n° ${this.colony.seed}`, 12, COL.muted);
    this.newGameBtn = this.button("Nouvelle partie", () => {
      if (!this.confirmNew) {
        this.confirmNew = true;
        this.newGameBtn.setText("Sûr ? Toucher encore");
        return;
      }
      this.game.events.emit("game:new");
    }, 13).setPosition(12, 32);
    const saved = this.text(12, 72, `Évolution du monde : ${evolutionName(this.colony.evolution)} · sauvegarde auto`, 11, COL.muted);
    bg.setSize(260, 96);
    this.gearPanel = this.add.container(0, 0, [bg, seed, this.newGameBtn, saved]).setDepth(50).setVisible(false).setSize(260, 96);
  }

  private createNpcPanel() {
    const w = 330;
    const h = 236;
    const bg = this.panel(w, h);
    this.npcName = this.text(14, 10, "", 16).setFontStyle("bold");
    const close = this.button("✕", () => this.closeNpc(), 13).setPosition(w - 38, 8);
    this.npcSub = this.text(14, 32, "", 11, COL.muted);
    const sub = this.npcSub;
    this.npcTraits = this.text(14, 54, "", 12).setLineSpacing(5).setWordWrapWidth(w - 28);
    const trustLabel = this.text(14, 142, "Confiance", 11, COL.muted);
    const trustBg = this.add.rectangle(84, 146, 180, 8, 0x000000, 0.6).setOrigin(0).setDepth(20);
    this.npcTrustFill = this.add.rectangle(84, 146, 0, 8, COL.warn).setOrigin(0).setDepth(21);
    const mark = this.add.rectangle(84 + 180 * (TRUST_TO_RECRUIT / 100), 143, 2, 14, 0xffffff, 0.8).setOrigin(0.5, 0).setDepth(22);
    this.npcTrustText = this.text(272, 140, "", 12);
    const doIt = (what: "chat" | "gift" | "recruit") => {
      if (this.npcId !== null) this.game.events.emit("npc:do", this.npcId, what);
    };
    const chat = this.button("Discuter", () => doIt("chat"), 13).setPosition(14, 172);
    const gift = this.button("Cadeau", () => doIt("gift"), 13).setPosition(chat.x + chat.width + 6, 172);
    this.npcRecruit = this.button("Recruter", () => doIt("recruit"), 13);
    this.npcRecruit.setPosition(w - 14 - this.npcRecruit.width, 172);
    const help = this.text(14, 212, `1 discussion par jour · Cadeau = 3 nourriture · Recruter dès ${TRUST_TO_RECRUIT} %`, 10, COL.muted);
    this.npcPanel = this.add
      .container(0, 0, [bg, this.npcName, close, sub, this.npcTraits, trustLabel, trustBg, this.npcTrustFill, mark, this.npcTrustText, chat, gift, this.npcRecruit, help])
      .setDepth(50)
      .setVisible(false)
      .setSize(w, h);
  }

  private createOccupationMenu() {
    const w = 300;
    const rowH = 30;
    const h = 44 + OCCUPATIONS.length * rowH + 6;
    const bg = this.panel(w, h, 0.97);
    const title = this.text(14, 12, "Sans ordre, il…", 15).setFontStyle("bold");
    const close = this.button("✕", () => this.occMenu.setVisible(false), 13).setPosition(w - 38, 8);
    const items: Phaser.GameObjects.GameObject[] = [bg, title, close];
    OCCUPATIONS.forEach((o, i) => {
      const y = 42 + i * rowH;
      const row = this.add.rectangle(8, y, w - 16, rowH - 3, 0x1c2a21, 1).setOrigin(0).setInteractive({ useHandCursor: true });
      row.on("pointerdown", () => {
        this.occMenu.setVisible(false);
        this.game.events.emit("hero:occupation", o.id);
      });
      items.push(row, this.text(16, y + 6, o.name, 13).setFontStyle("bold"), this.text(100, y + 7, o.desc, 11, COL.muted));
    });
    this.occMenu = this.add.container(0, 0, items).setDepth(55).setVisible(false).setSize(w, h);
  }

  private toggleOccMenu() {
    this.occMenu.setVisible(!this.occMenu.visible);
  }

  /** Panneau des compétences (niveaux) et de l'arbre de talents. */
  private createTalents() {
    const left = 170;
    const cellW = 104;
    const cellH = 62;
    const gx = 14 + left + 10;
    const w = gx + BRANCHES.length * (cellW + 6) + 8;
    const h = 46 + 22 + 3 * (cellH + 8) + 26;
    const bg = this.panel(w, h, 0.97);
    this.talentTitle = this.text(14, 12, "", 16).setFontStyle("bold");
    this.talentPoints = this.text(0, 14, "", 13).setOrigin(1, 0);
    const close = this.button("✕", () => this.talents.setVisible(false), 13).setPosition(w - 38, 8);
    this.talentPoints.setPosition(w - 48, 15);
    const items: Phaser.GameObjects.GameObject[] = [bg, this.talentTitle, this.talentPoints, close];

    items.push(this.text(14, 48, "Compétences", 12, COL.muted));
    SKILL_LIST.forEach((sk, i) => {
      const y = 70 + i * 38;
      const name = this.text(14, y, SKILLS[sk].name, 12);
      const lvl = this.text(14 + left, y, "", 12).setOrigin(1, 0);
      const barBg = this.add.rectangle(14, y + 19, left, 6, 0x000000, 0.6).setOrigin(0);
      const fill = this.add.rectangle(14, y + 19, 0, 6, COL.good).setOrigin(0);
      this.skillRows.push({ lvl, fill });
      items.push(name, lvl, barBg, fill);
    });
    items.push(this.text(14, h - 22, "Progressent en pratiquant · 1 point de talent tous les 2 niveaux", 10, COL.muted));

    BRANCHES.forEach((br, col) => {
      const x = gx + col * (cellW + 6);
      items.push(this.text(x + cellW / 2, 48, br.name, 12, COL.muted).setOrigin(0.5, 0));
      for (const id of PERK_LIST.filter((p) => PERKS[p].branch === br.id)) {
        const perk = PERKS[id];
        const y = 70 + (perk.tier - 1) * (cellH + 8);
        const cell = this.add.rectangle(x, y, cellW, cellH, 0x1c2a21, 1).setOrigin(0).setStrokeStyle(1, COL.edge).setInteractive({ useHandCursor: true });
        cell.on("pointerdown", () => this.game.events.emit("hero:perk", id));
        const name = this.text(x + 6, y + 5, perk.name, 11).setFontStyle("bold");
        const desc = this.text(x + 6, y + 21, perk.desc, 10, COL.muted).setWordWrapWidth(cellW - 12).setLineSpacing(1);
        const cost = this.text(x + cellW - 5, y + 5, `${perk.cost}`, 11).setOrigin(1, 0);
        this.perkCells.push({ id, bg: cell, name, cost });
        items.push(cell, name, desc, cost);
        if (perk.tier > 1) items.push(this.add.rectangle(x + cellW / 2, y - 8, 2, 8, COL.edge).setOrigin(0.5, 0));
      }
    });
    this.talents = this.add.container(0, 0, items).setDepth(60).setVisible(false).setSize(w, h);
  }

  private openTalents() {
    this.occMenu.setVisible(false);
    this.talents.setVisible(true);
    this.layout();
  }

  private refreshTalents() {
    const v = this.gs.sel;
    this.talentTitle.setText(`Talents de ${v.name}`);
    const pts = v.skillPoints;
    this.talentPoints.setText(pts > 0 ? `${pts} point${pts > 1 ? "s" : ""} à dépenser` : "Aucun point").setColor(pts > 0 ? "#a8e39a" : COL.muted);
    SKILL_LIST.forEach((sk, i) => {
      const lvl = levelOf(v.xp[sk]);
      const into = lvl >= MAX_LEVEL ? 1 : (v.xp[sk] % XP_PER_LEVEL) / XP_PER_LEVEL;
      this.skillRows[i].lvl.setText(lvl >= MAX_LEVEL ? "niv. max" : `niv. ${lvl}`);
      this.skillRows[i].fill.setSize(170 * into, 6);
    });
    for (const c of this.perkCells) {
      const st = v.perkState(c.id);
      c.bg.setFillStyle(st === "owned" ? 0x2f5d2c : st === "available" ? 0x2a3a26 : 0x151c17, 1).setStrokeStyle(st === "available" ? 2 : 1, st === "available" ? 0xe9c46a : COL.edge);
      c.name.setColor(st === "locked" ? COL.muted : COL.text);
      c.cost.setText(st === "owned" ? "✓" : `${PERKS[c.id].cost}`);
    }
  }

  private openNpc(id: number) {
    const v = this.colony.villagerById(id);
    if (!v || v.recruited) return;
    this.npcId = id;
    this.npcName.setText(v.name);
    const k = v.klass;
    const lines = [`${k.symbol} ${k.name} — ${k.ability} : ${k.abilityDesc}`, ...v.traits.map((t) => `${TRAITS[t].good ? "+" : "−"} ${TRAITS[t].name} : ${TRAITS[t].desc}`)];
    this.npcTraits.setText(lines.join("\n"));
    const ham = this.colony.hamlet(v.hamletId);
    this.npcSub.setText(ham ? `Habitant du hameau de ${ham.name}` : "Voyageur · il repartira s'il est ignoré");
    this.npcPanel.setVisible(true);
  }

  private closeNpc() {
    this.npcId = null;
    this.npcPanel.setVisible(false);
  }

  /** Onglets pour passer d'un personnage du village à l'autre. */
  private refreshTabs(recruits: Villager[], selId: number) {
    const key = recruits.map((v) => v.id).join(",");
    if (key !== this.tabKey) {
      this.tabKey = key;
      this.tabs.forEach((t) => t.destroy());
      this.tabs = recruits.length > 1 ? recruits.map((v) => this.button(v.name, () => this.game.events.emit("select", v.id), 12)) : [];
      this.layout();
    }
    this.tabs.forEach((t, i) => t.setBackgroundColor(recruits[i].id === selId ? COL.btnOn : COL.btn));
  }

  // ---------- Actions ----------

  private toggleGear() {
    this.confirmNew = false;
    this.newGameBtn.setText("Nouvelle partie");
    this.gearPanel.setVisible(!this.gearPanel.visible);
  }

  private openMenu() {
    if (this.gs.placing) return;
    const stock = this.colony.stock;
    for (const r of this.menuRows) {
      const cost = BLUEPRINTS[r.type].cost;
      const ok = stock.has(cost);
      r.cost.setText(bagToString(cost)).setColor(ok ? "#a8e39a" : "#f08a7a");
    }
    this.menu.setVisible(true);
  }

  private showPlaceBar(s: { type: BuildingType; valid: boolean; set: boolean }) {
    const name = BLUEPRINTS[s.type].name;
    this.placeText.setText(!s.set ? `${name} : touche le sol` : s.valid ? `${name} : ici ?` : "Emplacement occupé");
    this.placeOk.setAlpha(s.valid ? 1 : 0.4);
    this.placeBar.setVisible(true);
  }

  toast(msg: string) {
    this.toastText.setText(msg).setVisible(true).setAlpha(1);
    this.toastTimer?.remove();
    this.toastTimer = this.time.delayedCall(3200, () => this.tweens.add({ targets: this.toastText, alpha: 0, duration: 400 }));
  }

  // ---------- Mise en page ----------

  private layout() {
    const { width: W, height: H } = this.scale;
    this.night.resize(W, H);

    this.clockText.setPosition(W / 2, 8);
    let right = W - 8;
    for (const b of [...this.speedBtns].reverse()) {
      right -= b.width;
      b.setPosition(right, 8);
      right -= 4;
    }
    right -= 6 + this.gearBtn.width;
    this.gearBtn.setPosition(right, 8);
    this.gearPanel.setPosition(Math.max(8, W - 8 - 260), 46);

    const cx = 8;
    const cy = H - CARD_H - 8;
    this.cardBg.setPosition(cx, cy);
    this.nameText.setPosition(cx + 10, cy + 7);
    let tx = cx;
    for (const t of this.tabs) {
      t.setPosition(tx, cy - t.height - 6);
      tx += t.width + 4;
    }
    this.statusText.setPosition(cx + 10, cy + 27);
    this.bars.forEach((b, i) => {
      const x = cx + 10 + i * 84;
      b.label.setPosition(x, cy + 43);
      b.bg.setPosition(x, cy + 58);
      b.fill.setPosition(x, cy + 58);
    });
    this.layoutSlots(this.gs.sel.inv.slots.length);
    const bx = cx + CARD_W + 6;
    const [eat, sleep, cancel] = this.heroBtns;
    const rowH = eat.height + 6;
    eat.setPosition(bx, cy);
    sleep.setPosition(bx + eat.width + 4, cy);
    cancel.setPosition(bx, cy + rowH);
    this.talentBtn.setPosition(bx + cancel.width + 4, cy + rowH);
    this.occBtn.setPosition(bx, cy + rowH * 2);
    this.occMenu.setPosition(Math.min(bx, W - this.occMenu.width - 8), Math.max(8, H - this.occMenu.height - 8));
    const sc = Math.min(1, (W - 16) / this.talents.width, (H - 16) / this.talents.height);
    this.talents.setScale(sc).setPosition((W - this.talents.width * sc) / 2, (H - this.talents.height * sc) / 2);

    this.followBtn.setPosition(W - 8 - this.followBtn.width, H - 8 - this.followBtn.height);
    this.buildBtn.setPosition(this.followBtn.x - 6 - this.buildBtn.width, H - 8 - this.buildBtn.height);
    this.ordersText.setPosition(W - 10, this.buildBtn.y - 6);

    this.menu.setPosition((W - this.menu.width) / 2, Math.max(8, (H - this.menu.height) / 2));
    this.npcPanel.setPosition(Math.max(8, W - this.npcPanel.width - 8), Math.max(46, (H - this.npcPanel.height) / 2 - 10));
    this.placeBar.setPosition((W - 360) / 2, 50);
    this.toastText.setPosition(W / 2, 50);
    this.hint.setPosition(W / 2, H * 0.36);
  }

  /** Emplacements d'inventaire : 8 normalement, 11 avec le talent Sac à dos (plus petits). */
  private slotCount = 8;
  private layoutSlots(n: number) {
    this.slotCount = n;
    const size = Math.min(SLOT, Math.floor((CARD_W - 20) / n) - 4);
    const cx = this.cardBg.x;
    const cy = this.cardBg.y;
    this.slots.forEach((s, i) => {
      const x = cx + 10 + i * (size + 4);
      const y = cy + 74 + (SLOT - size);
      const show = i < n;
      s.bg.setPosition(x, y).setSize(size, size).setVisible(show);
      s.icon.setPosition(x + size / 2, y + size / 2 - 2).setScale(size / SLOT);
      s.n.setPosition(x + size - 1, y + size).setVisible(show);
      if (!show) s.icon.setVisible(false);
    });
  }

  // ---------- Rafraîchissement ----------

  update() {
    const c = this.colony;
    const hero = this.gs.sel;
    this.refreshTabs(c.villagers.filter((v) => v.recruited), hero.id);

    // Stocks
    let x = 16;
    ITEM_LIST.forEach((i: Item, k) => {
      this.stockIcons[k].setPosition(x + 8, 23);
      this.stockTexts[k].setText(String(c.stock.items[i])).setPosition(x + 19, 14);
      x += 19 + this.stockTexts[k].width + 12;
    });
    this.capText.setText(`${c.stock.total()}/${c.stock.cap()}`).setPosition(x, 16);
    this.capText.setColor(c.stock.free() === 0 ? "#f08a7a" : COL.muted);
    this.stockBg.setPosition(8, 8).setSize(x + this.capText.width + 10 - 8, 30);

    this.clockText.setText(c.clock.label());
    const speed = this.gs.registry.get("speed") as number;
    this.speedBtns.forEach((b, i) => b.setBackgroundColor(SPEEDS[i].value === speed ? COL.btnOn : COL.btn));

    // Carte du personnage
    const mal = hero.maluses;
    this.nameText.setText(hero.name);
    this.traitsText.setText([`${hero.klass.symbol} ${hero.klass.name}`, ...hero.traits.map((t) => TRAITS[t].name)].join(" · ")).setPosition(this.nameText.x + this.nameText.width + 8, this.nameText.y + 3);
    this.statusText.setText(hero.status + (mal.length && !hero.dead ? ` · ${mal.join(", ")}` : ""));
    const vals = [hero.hunger, hero.energy, (hero.health / hero.maxHealth) * 100];
    const lows = [HUNGRY, TIRED, 30];
    this.bars.forEach((b, i) => {
      const v = vals[i];
      b.fill.setSize(Math.max(0, 74 * (v / 100)), 7).setFillStyle(v < lows[i] * 0.6 ? COL.bad : v < lows[i] ? COL.warn : COL.good);
    });
    if (hero.inv.slots.length !== this.slotCount) this.layoutSlots(hero.inv.slots.length);
    hero.inv.slots.forEach((sl, i) => {
      const s = this.slots[i];
      if (!s) return;
      if (sl) {
        s.icon.setTexture(ITEMS[sl.item].icon).setVisible(true);
        s.n.setText(String(sl.n));
      } else {
        s.icon.setVisible(false);
        s.n.setText("");
      }
    });
    const n = hero.orderCount;
    this.ordersText.setText(n > 0 ? `${n} ordre${n > 1 ? "s" : ""} en file` : "");

    this.occBtn.setText(`Métier : ${occupationName(hero.occupation)}`);
    const pts = hero.skillPoints;
    this.talentBtn.setText(pts > 0 ? `Talents (${pts})` : "Talents").setBackgroundColor(pts > 0 ? COL.btnOn : COL.btn);
    if (this.talents.visible) this.refreshTalents();

    if (this.npcId !== null) {
      const v = c.villagerById(this.npcId);
      if (!v || v.recruited) this.closeNpc();
      else {
        this.npcTrustFill.setSize(150 * (v.trust / 100), 8).setFillStyle(v.trust >= TRUST_TO_RECRUIT ? COL.good : COL.warn);
        this.npcTrustText.setText(`${v.trust} %`);
        this.npcRecruit.setAlpha(v.canRecruit ? 1 : 0.45);
      }
    }

    this.drawNight();
  }

  /** Voile de nuit, percé par la lumière des feux de camp. */
  private drawNight() {
    const dark = this.colony.clock.darkness();
    this.night.clear();
    if (dark <= 0) return;
    this.night.fill(0x0a1230, dark * 0.66);
    const cam = this.gs.cameras.main;
    const sources = [
      ...this.colony.lights().map((b) => ({ x: b.x, y: b.y, r: BLUEPRINTS[b.type].light ?? 0 })),
      ...this.colony.mageLights().map((v) => ({ x: v.tile.x, y: v.tile.y, r: 3.5 })),
    ];
    for (const b of sources) {
      const r = b.r * TILE * cam.zoom;
      const sx = ((b.x + 0.5) * TILE - cam.worldView.x) * cam.zoom;
      const sy = ((b.y + 0.5) * TILE - cam.worldView.y) * cam.zoom;
      this.brush.setScale((r * 2) / 256);
      this.night.erase(this.brush, sx, sy);
    }
  }
}
