import Phaser from "phaser";
import { UIButton } from "./ui/UIButton";
import { Audio, type SfxId } from "./audio";
import { DPR, TILE } from "../config";
import { BLUEPRINTS, bedsOf, WORKSHOPS, type BuildingType, buildingName, canAddFloor, comfortOf, floorCost, floorsOf, FURNITURE, FURNITURE_LIST, furnitureOf, isHouse, maxHp, remaining, repairCost, slotsPerFloor } from "../game/buildings";
import { relationColor, relationLabel } from "../game/factions";
import { CLASSES, evolutionName } from "../game/classes";
import { classBranches, classTree } from "../game/classtree";
import { JOBS, jobBranches, jobTree, TOOL_LIST, TOOLS } from "../game/jobs";
import type { Colony } from "../game/colony";
import { HAMLET_TIERS } from "../game/evolution";
import { bagIsEmpty, bagToString, type Item, ITEM_LIST, ITEMS } from "../game/items";
import { LEADER_ROLES, leaderLevel, LEADERS } from "../game/leaders";
import { ARMOR_LIST, ARMORS, type ArmorId, BAG_LIST, type BagId, BAGS, craftName, type Enchant, ENCHANTS, GEAR_LIST, type GearId, gearInfo, TRINKET_LIST, type TrinketId, TRINKETS, WARD, weaponAffinity, WEAPON_LIST, type WeaponId, WEAPONS } from "../game/gear";
import { LORE, LORE_LIST } from "../game/lore";
import { PEOPLES } from "../game/peoples";
import { buyPrice, GEAR_VALUE, sellPrice, VALUE } from "../game/economy";
import type { Hamlet } from "../game/evolution";
import { BRANCHES, levelOf, levelProgress, MAX_LEVEL, OCCUPATIONS, occupationName, PERK_LIST, PERKS, type PerkId, SKILL_LIST, SKILLS } from "../game/skills";
import { TECH_LIST, TECHS, type TechId, TIERS } from "../game/tech";
import { TRAITS, TRUST_TO_RECRUIT } from "../game/traits";
import { HUNGRY, MS_PER_GAME_HOUR, TIRED, type Villager } from "../game/Villager";
import type { GameScene } from "./GameScene";

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const COL = {
  panel: 0x101813,
  edge: 0x8a6239,
  card: 0x3b2a1c,
  text: "#f1ede2",
  muted: "#e2cba4",
  good: 0x7cc36b,
  warn: 0xe9a93c,
  bad: 0xe0604c,
  gold: 0xe9c46a,
  btn: "#243329",
  btnOn: "#3f7f3a",
};
const SPEEDS = [
  { label: "❚❚", value: 0 },
  { label: "▶", value: 1 },
  { label: "▶▶", value: 2 },
  { label: "▶▶▶", value: 3 },
];

type Text = Phaser.GameObjects.Text;
type Rect = Phaser.GameObjects.Rectangle;
type Panel = Phaser.GameObjects.NineSlice;
type Btn = UIButton;
type Img = Phaser.GameObjects.Image;
type Box = Phaser.GameObjects.Container;
type Bar = { bg: Rect; fill: Rect };

/**
 * Interface. HUD compact (masquable), fiche de personnage, village (rangs, technologies),
 * menus. Lit l'état à chaque image, envoie des commandes via game.events.
 */
export class UIScene extends Phaser.Scene {
  private gs!: GameScene;
  private colony!: Colony;
  private night!: Phaser.GameObjects.RenderTexture;
  private brush!: Img;
  private hudVisible = true;
  private hud: Phaser.GameObjects.GameObject[] = [];

  // HUD
  private stockBg!: Panel;
  private stockIcons: Img[] = [];
  private stockTexts: Text[] = [];
  private capText!: Text;
  private clockText!: Text;
  private speedBtns: Btn[] = [];
  private gearBtn!: Btn;
  private eyeBtn!: Btn;
  private chipBg!: Panel;
  private chipFace!: Img;
  private chipName!: Text;
  private chipStatus!: Text;
  private chipBars: Bar[] = [];
  private team: { id: number; bg: Rect; face: Img }[] = [];
  private allBtn: Btn | null = null;
  private teamKey = "";
  private buildBtn!: Btn;
  private villageBtn!: Btn;
  private followBtn!: Btn;
  private zoomOut!: Btn;
  private zoomIn!: Btn;
  private ordersText!: Text;

  // Fenêtres
  private modals: Box[] = [];
  private sheet!: Box;
  private sh!: {
    face: Img; name: Text; cls: Text; ability: Text; traits: Text; status: Text;
    stats: { bar: Bar; val: Text }[]; slots: { bg: Rect; icon: Img; n: Text }[];
    occ: Btn; talents: Btn; skills: { lvl: Text; bar: Bar }[]; perks: Text;
  };
  private village!: Box;
  private vl!: {
    title: Text; team: Text; next: Text; reqs: Text; cost: Text; upgrade: Btn; hint: Text; neighbors: Text; research: Text;
    cells: { id: TechId; bg: Rect; state: Text; name: Text }[];
  };
  private menu!: Box;

  private bldPanel: Box | null = null;
  private placeBar!: Box;
  private placeText!: Text;
  private placeOk!: Btn;
  private placeAgain!: Btn;
  private gearPanel!: Box;
  private newGameBtn!: Btn;
  private confirmNew = false;
  private npcPanel!: Box;
  private npcId: number | null = null;
  private npcName!: Text;
  private npcSub!: Text;
  private npcTraits!: Text;
  private npcTrustFill!: Rect;
  private npcTrustText!: Text;
  private npcRecruit!: Btn;
  private npcFight!: Btn;
  private npcChat!: Btn;
  private npcGift!: Btn;
  private confirmFight = false;
  private factionsBox!: Box;
  private factionsText!: Text;
  private occMenu!: Box;
  private talents!: Box;
  private talentTitle!: Text;
  private sheetGear!: Text;
  private talentMainBtn!: Btn;
  private talentSubBtn!: Btn;
  private talentPoints!: Text;
  private skillRows: { lvl: Text; fill: Rect }[] = [];
  private perkCells: { id: PerkId; bg: Rect; name: Text; cost: Text }[] = [];
  private classBox: Box | null = null;
  private classCells: { id: string; bg: Rect; name: Text; cost: Text; n: number }[] = [];
  private classOf = "";

  private toastText!: Text;
  private toastTimer?: Phaser.Time.TimerEvent;
  private hint!: Text;

  constructor() {
    super("ui");
  }

  /** Taille de l'écran en pixels CSS (la caméra est zoomée ×DPR). */
  private view() {
    return { W: this.scale.width / DPR, H: this.scale.height / DPR };
  }

  create() {
    this.cameras.main.setZoom(DPR).setOrigin(0, 0);
    this.setupScroll();
    this.gs = this.scene.get("game") as GameScene;
    this.colony = this.gs.colony;
    Object.assign(this, {
      hud: [], stockIcons: [], stockTexts: [], speedBtns: [], chipBars: [], team: [], teamKey: "",
      modals: [], bldPanel: null, npcId: null, confirmNew: false, skillRows: [], perkCells: [], classBox: null, classCells: [], classOf: "",
    });
    try {
      this.hudVisible = localStorage.getItem("rpg-hud-hidden") !== "1";
    } catch {
      this.hudVisible = true;
    }

    this.night = this.add.renderTexture(0, 0, this.view().W, this.view().H).setOrigin(0).setDepth(0);
    this.brush = this.make.image({ key: "light", add: false });

    this.createHud();
    this.createSheet();
    this.createVillage();
    this.createBuildMenu();
    this.createPlaceBar();
    this.createGearPanel();
    this.createNpcPanel();
    this.createOccupationMenu();
    this.createTalents();
    this.createFactions();

    this.toastText = this.text(0, 0, "", 13).setOrigin(0.5, 0).setDepth(90).setBackgroundColor("#1e120ae0").setPadding(10, 6, 10, 6).setVisible(false).setInteractive({ useHandCursor: true });
    this.onTap(this.toastText, () => this.openLog()); // toucher un message : le journal
    this.hint = this.text(0, 0, "Touche un arbre, un rocher, un buisson : il le récolte · Appui long + glisser : une zone\nGlisser : déplacer la vue · Pincer ou − / + : zoom · Appui long sur un portrait : groupe · 👁 : masquer l'interface", 12)
      .setOrigin(0.5)
      .setAlign("center")
      .setBackgroundColor("#1e120ab8")
      .setPadding(10, 6, 10, 6)
      .setDepth(30);
    this.time.delayedCall(12000, () => this.tweens.add({ targets: this.hint, alpha: 0, duration: 800 }));

    const ev = this.game.events;
    const handlers: [string, (...a: never[]) => void][] = [
      ["toast", (m: string) => this.toast(m)],
      ["trade:open", (id: number) => {
        const hm = this.colony.hamlet(id);
        if (hm) (this.colony.traderAt(hm) ? this.openTrade(hm) : this.openTradeList());
      }],
      ["place:update", (s: { type: BuildingType; valid: boolean; set: boolean; moving?: boolean; unreachable?: boolean }) => this.showPlaceBar(s)],
      ["place:end", () => this.placeBar.setVisible(false)],
      ["npc:open", (id: number) => this.openNpc(id)],
      ["npc:close", () => this.npcPanel.setVisible(false)],
      ["sheet:open", () => this.openModal(this.sheet)],
      ["bld:open", (id: number) => this.openBuilding(id)],
    ];
    for (const [n, f] of handlers) ev.on(n, f);
    this.events.once("shutdown", () => {
      handlers.forEach(([n, f]) => ev.off(n, f));
      this.scale.off("resize", this.layout, this);
    });

    this.applyHud();
    this.layout();
    this.scale.on("resize", this.layout, this);
  }

  // ---------- Briques ----------

  private text(x: number, y: number, s: string, size = 13, color = COL.text): Text {
    // Légère ombre portée : texte plus lisible sur le bois et la carte
    return this.add.text(x, y, s, { fontFamily: FONT, fontSize: `${size}px`, color, resolution: DPR }).setDepth(21).setShadow(1, 1, "#000000", 2, false, true);
  }

  /** Panneau en bois (pack Kenney RPG, CC0), en double résolution réduite de moitié. */
  private panel(w: number, h: number, alpha = 0.9): Panel {
    const p = this.add.nineslice(0, 0, "ui-panel-dark", undefined, w * 2, h * 2, 28, 28, 28, 28).setOrigin(0).setScale(0.5).setAlpha(Math.min(1, alpha + 0.05)).setDepth(15);
    p.setInteractive(new Phaser.Geom.Rectangle(0, 0, w * 2, h * 2), Phaser.Geom.Rectangle.Contains);
    return p;
  }

  /** Redimensionner un panneau (taille à l'écran). */
  private sizePanel(p: Panel, w: number, h: number) {
    p.setSize(w * 2, h * 2);
    (p.input?.hitArea as Phaser.Geom.Rectangle | undefined)?.setTo(0, 0, w * 2, h * 2);
    return p;
  }

  private button(label: string, onTap: () => void, size = 14, x = 0, y = 0): Btn {
    const t = new UIButton(this, x, y, label, { fontFamily: FONT, fontSize: `${size}px`, resolution: DPR }).setDepth(22);
    this.onTap(t, onTap);
    return t;
  }

  /** Une fenêtre (ou le volet) est ouverte : la carte ne doit plus réagir au doigt. */
  isModalOpen() {
    return this.modals.some((m) => m.visible) || this.talents.visible || this.occMenu.visible || !!this.classBox?.visible || !!this.interior || !!this.toolsBox || !!this.gearBox || !!this.strangersBox || !!this.drawer || !!this.peopleBox || !!this.councilBox || !!this.bldPanel || !!this.logBox || !!this.tradeBox;
  }

  /** Un « tap » : appui puis relâché sans glisser (on peut faire défiler une liste sans rien sélectionner). */
  private onTap(obj: Phaser.GameObjects.GameObject, fn: () => void) {
    let down: { x: number; y: number } | null = null;
    obj.on("pointerdown", (p: Phaser.Input.Pointer) => (down = { x: p.x, y: p.y }));
    obj.on("pointerup", (p: Phaser.Input.Pointer) => {
      if (down && Math.hypot(p.x - down.x, p.y - down.y) < 12 * DPR) {
        Audio.play(this, "click", 0.7);
        fn();
      }
      down = null;
    });
    obj.on("pointerout", () => (down = null));
  }

  private bar(x: number, y: number, w: number, h: number): Bar {
    return { bg: this.add.rectangle(x, y, w, h, 0x000000, 0.6).setOrigin(0).setDepth(20), fill: this.add.rectangle(x, y, 0, h, COL.good).setOrigin(0).setDepth(21) };
  }

  private setBar(b: Bar, ratio: number, color: number) {
    b.fill.setSize(b.bg.width * Phaser.Math.Clamp(ratio, 0, 1), b.bg.height).setFillStyle(color);
  }

  /** Fenêtre centrée, mise à l'échelle pour tenir à l'écran. */
  private modal(items: Phaser.GameObjects.GameObject[], w: number, h: number, depth = 60): Box {
    const box = this.add.container(0, 0, items).setDepth(depth).setVisible(false).setSize(w, h);
    this.modals.push(box);
    return box;
  }

  private fit(box: Box) {
    const { W, H } = this.view();
    let sc = Math.min(1, (W - 16) / box.width, (H - 16) / box.height);
    // Trop haute pour l'écran : on garde une taille lisible et on fait défiler au doigt
    const scroll = sc < 0.85 && (W - 16) / box.width >= 0.85;
    if (scroll) sc = Math.min(1, (W - 16) / box.width, 0.95);
    box.setData("scroll", scroll);
    box.setScale(sc).setPosition((W - box.width * sc) / 2, scroll ? 8 : (H - box.height * sc) / 2);
  }

  /** Défilement vertical des fenêtres trop hautes (glisser le doigt). */
  private setupScroll() {
    let drag: { box: Box; y: number; startY: number; moved: boolean } | null = null;
    this.input.on("pointerdown", (p: Phaser.Input.Pointer) => {
      const x = p.x / DPR;
      const y = p.y / DPR;
      const boxes = this.children.list.filter((o) => o instanceof Phaser.GameObjects.Container && o.visible && o.getData("scroll")) as Box[];
      const box = boxes.sort((a, b) => b.depth - a.depth).find((b) => x >= b.x && x <= b.x + b.width * b.scale && y >= b.y && y <= b.y + b.height * b.scale);
      drag = box ? { box, y, startY: box.y, moved: false } : null;
    });
    this.input.on("pointermove", (p: Phaser.Input.Pointer) => {
      if (!drag || !p.isDown) return;
      const dy = p.y / DPR - drag.y;
      if (!drag.moved && Math.abs(dy) < 8) return;
      drag.moved = true;
      const { H } = this.view();
      const min = Math.min(8, H - drag.box.height * drag.box.scale - 8);
      drag.box.y = Phaser.Math.Clamp(drag.startY + dy, min, 8);
    });
    this.input.on("pointerup", () => (drag = null));
  }

  private openModal(box: Box) {
    this.closeWindows(box);
    this.fit(box);
    box.setVisible(true);
  }

  /** Une seule fenêtre à la fois : en ouvrir une ferme toutes les autres (plus de fenêtres superposées). */
  private closeWindows(keep?: Phaser.GameObjects.GameObject) {
    Audio.play(this, "open", 0.6);
    for (const m of this.modals) if (m !== keep) m.setVisible(false);
    for (const b of [this.occMenu, this.talents, this.classBox]) if (b && b !== keep) b.setVisible(false);
    const dyn: (keyof this)[] = ["bldPanel", "interior", "toolsBox", "gearBox", "strangersBox", "peopleBox", "councilBox", "logBox", "tradeBox", "drawer"] as (keyof this)[];
    for (const k of dyn) {
      const b = this[k] as unknown as Box | null;
      if (b && b !== keep) {
        b.destroy();
        (this as unknown as Record<string, unknown>)[k as string] = null;
      }
    }
  }

  private closeBtn(w: number, box: () => Box) {
    return this.button("✕", () => box().setVisible(false), 13, w - 36, 8);
  }

  // ---------- HUD compact ----------

  private createHud() {
    this.stockBg = this.panel(10, 28);
    for (const i of ITEM_LIST) {
      this.stockIcons.push(this.add.image(0, 0, ITEMS[i].icon).setDepth(21));
      this.stockTexts.push(this.text(0, 0, "0", 14));
    }
    this.capText = this.text(0, 0, "", 11, COL.muted);
    this.clockText = this.text(0, 0, "", 13).setOrigin(0.5, 0).setBackgroundColor("#2a1a0edd").setPadding(9, 5, 9, 5);
    this.speedBtns = SPEEDS.map((s) => this.button(s.label, () => this.gs.registry.set("speed", s.value), 12));
    this.gearBtn = this.button("⚙", () => this.toggleGear(), 12);
    this.eyeBtn = this.button("👁", () => this.toggleHud(), 12);

    this.chipBg = this.panel(236, 48);
    this.onTap(this.chipBg, () => this.openModal(this.sheet));
    this.chipFace = this.add.image(0, 0, "villager").setDepth(21);
    this.chipName = this.text(0, 0, "", 13).setFontStyle("bold");
    this.chipStatus = this.text(0, 0, "", 11, COL.muted);
    for (let i = 0; i < 3; i++) this.chipBars.push(this.bar(0, 0, 56, 5));

    this.buildBtn = this.button("🔨", () => this.openMenu(), 16).setCaption("Construire");
    this.villageBtn = this.button("🏛", () => this.openModal(this.village), 16).setCaption("Village");
    this.drawerBtn = this.button("☰", () => this.toggleDrawer(), 16).setCaption("Menu");
    this.peopleBtn = this.button("👥", () => this.openPeople(), 16).setCaption("Équipe");
    this.followBtn = this.button("◎", () => this.game.events.emit("cam:follow"), 14);
    this.zoomOut = this.button("−", () => this.game.events.emit("cam:zoom", 1 / 1.25), 14);
    this.zoomIn = this.button("+", () => this.game.events.emit("cam:zoom", 1.25), 14);
    this.ordersText = this.text(0, 0, "", 11, COL.muted).setOrigin(1, 1);

    this.hud = [
      this.stockBg, ...this.stockIcons, ...this.stockTexts, this.capText, this.clockText, this.gearBtn,
      this.chipBg, this.chipFace, this.chipName, this.chipStatus, ...this.chipBars.flatMap((b) => [b.bg, b.fill]),
      this.buildBtn, this.villageBtn, this.drawerBtn, this.peopleBtn, this.followBtn, this.zoomOut, this.zoomIn, this.ordersText,
    ];
  }

  private toggleHud() {
    this.hudVisible = !this.hudVisible;
    try {
      localStorage.setItem("rpg-hud-hidden", this.hudVisible ? "0" : "1");
    } catch {
      /* rien */
    }
    this.applyHud();
  }

  private applyHud() {
    for (const o of this.hud) (o as unknown as Phaser.GameObjects.Components.Visible).setVisible(this.hudVisible);
    for (const t of this.team) {
      t.bg.setVisible(this.hudVisible);
      t.face.setVisible(this.hudVisible);
    }
    this.allBtn?.setVisible(this.hudVisible);
    this.eyeBtn.setAlpha(this.hudVisible ? 1 : 0.7);
    if (!this.hudVisible) this.gearPanel.setVisible(false);
  }

  /** Portraits des membres de l'équipe (au-dessus de la puce) pour changer de personnage. */
  private refreshTeam(recruits: Villager[], selId: number) {
    const key = recruits.map((v) => `${v.id}:${v.texture}`).join(",");
    if (key !== this.teamKey) {
      this.teamKey = key;
      this.team.forEach((t) => {
        t.bg.destroy();
        t.face.destroy();
      });
      this.allBtn?.destroy();
      this.allBtn = null;
      // Toucher un portrait : ce personnage seul · appui long : l'ajouter au groupe ou l'en retirer
      this.team = recruits.length > 1
        ? recruits.map((v) => {
            const bg = this.add.rectangle(0, 0, 34, 34, COL.card, 0.95).setOrigin(0).setStrokeStyle(1, COL.edge).setDepth(20).setInteractive({ useHandCursor: true });
            let downAt = 0;
            let held: Phaser.Time.TimerEvent | null = null;
            bg.on("pointerdown", () => {
              downAt = this.time.now;
              held = this.time.delayedCall(400, () => {
                held = null;
                this.game.events.emit("select:toggle", v.id);
              });
            });
            bg.on("pointerup", () => {
              if (held) {
                held.remove();
                held = null;
                if (this.time.now - downAt < 400) this.game.events.emit("select", v.id);
              }
            });
            bg.on("pointerout", () => {
              held?.remove();
              held = null;
            });
            return { id: v.id, bg, face: this.add.image(0, 0, v.texture).setDepth(21) };
          })
        : [];
      if (this.team.length) this.allBtn = this.button("Tous", () => this.game.events.emit("select:all"), 11);
      this.applyHud();
      this.layout();
    }
    for (const t of this.team) {
      const inGroup = this.gs.group.has(t.id);
      t.bg.setStrokeStyle(t.id === selId ? 3 : inGroup ? 2 : 1, inGroup || t.id === selId ? COL.gold : COL.edge);
      t.bg.setFillStyle(inGroup ? 0x2a3a26 : COL.card, 0.95);
    }
  }

  // ---------- Fiche de personnage ----------

  private createSheet() {
    const w = 600;
    const h = 384;
    const items: Phaser.GameObjects.GameObject[] = [this.panel(w, h, 0.97)];
    const face = this.add.image(62, 78, "villager").setScale(3);
    const name = this.text(124, 18, "", 18).setFontStyle("bold");
    const cls = this.text(124, 44, "", 11).setWordWrapWidth(186).setMaxLines(2);
    const ability = this.text(124, 74, "", 10, COL.muted).setWordWrapWidth(186).setMaxLines(3);
    const traits = this.text(124, 112, "", 11).setLineSpacing(2).setWordWrapWidth(180).setMaxLines(2);
    const status = this.text(16, 146, "", 11, COL.muted).setWordWrapWidth(290).setMaxLines(1);
    this.sheetGear = this.text(16, 234, "", 11);
    items.push(face, name, cls, ability, traits, status, this.sheetGear);
    const stats = ["Faim", "Énergie", "Santé"].map((label, i) => {
      const y = 170 + i * 22;
      items.push(this.text(16, y - 3, label, 11, COL.muted));
      const bar = this.bar(76, y, 160, 7);
      const val = this.text(244, y - 4, "", 11);
      items.push(bar.bg, bar.fill, val);
      return { bar, val };
    });
    items.push(this.text(16, 256, "Inventaire", 11, COL.muted));
    const slots = Array.from({ length: 18 }, (_, i) => {
      const x = 16 + (i % 6) * 34;
      const y = 272 + Math.floor(i / 6) * 34;
      const bg = this.add.rectangle(x, y, 30, 30, 0x000000, 0.45).setOrigin(0).setStrokeStyle(1, COL.edge);
      const icon = this.add.image(x + 15, y + 13, "icon-wood").setVisible(false);
      const n = this.text(x + 28, y + 30, "", 10).setOrigin(1, 1);
      items.push(bg, icon, n);
      return { bg, icon, n };
    });

    const rx = 320;
    items.push(this.text(rx, 20, "Métier", 11, COL.muted));
    const occ = this.button("", () => this.openOccupations(), 12, rx + 50, 14);
    // Actions en icônes (légende en dessous)
    const eat = this.button("🍖", () => this.game.events.emit("hero:eat"), 16, rx, 46);
    const sleep = this.button("💤", () => this.game.events.emit("hero:sleep"), 16, rx + eat.width + 6, 46);
    const cancel = this.button("✖", () => this.game.events.emit("hero:cancel"), 16, sleep.x + sleep.width + 6, 46);
    const talents = this.button("★", () => this.openTalents(), 16, cancel.x + cancel.width + 6, 46);
    const gearBtn = this.button("🎒", () => this.openGear(), 16, talents.x + talents.width + 6, 46);
    items.push(this.text(rx, 86, "Manger · Dormir · Annuler · Aptitudes · Équipement", 9, COL.muted));
    items.push(occ, eat, sleep, cancel, talents, gearBtn);
    items.push(this.text(rx, 124, "Compétences", 11, COL.muted));
    const skills = SKILL_LIST.map((sk, i) => {
      const y = 144 + i * 26;
      items.push(this.text(rx, y, SKILLS[sk].name, 12));
      const lvl = this.text(rx + 264, y, "", 11).setOrigin(1, 0);
      const bar = this.bar(rx, y + 17, 264, 4);
      items.push(lvl, bar.bg, bar.fill);
      return { lvl, bar };
    });
    const perks = this.text(rx, 280, "", 11, COL.muted).setWordWrapWidth(264);
    items.push(perks, this.closeBtn(w, () => this.sheet));
    this.sh = { face, name, cls, ability, traits, status, stats, slots, occ, talents, skills, perks };
    this.sheet = this.modal(items, w, h);
  }

  private refreshSheet(v: Villager) {
    const s = this.sh;
    const k = v.klass;
    s.face.setTexture(v.dead ? "tomb" : v.texture);
    s.name.setText(v.name);
    const main = v.specLabel(v.mainKind);
    const sub = v.subLabel();
    s.cls.setText(`${PEOPLES[v.race].name}${v.gender === "f" ? " (femme)" : ""} · ${main}${sub ? `  ·  ${sub} (secondaire)` : ""}`);
    s.ability.setText(`${v.affinity ? "Affinité ✓ (progression et synergie) · " : ""}${v.hasClass ? `${k.ability} : ${k.abilityDesc}` : v.job ? JOBS[v.job].desc : ""}`);
    s.traits.setText(v.traits.map((t) => `${TRAITS[t].good ? "+" : "−"} ${TRAITS[t].name}`).join("\n") || "Aucun trait particulier");
    const mal = v.maluses;
    const gearTxt = `⚔ ${v.weapon ? WEAPONS[v.weapon].name : "mains nues"} · 🛡 ${v.armor ? ARMORS[v.armor].name : "aucune"}`;
    s.status.setText(`${v.status}${mal.length && !v.dead ? ` · ${mal.join(", ")}` : ""} · ${v.orderCount} ordre(s)`);
    this.sheetGear.setText(`${gearTxt}${v.bag ? ` · 🎒 ${BAGS[v.bag].name}` : ""}${v.trinket ? ` · 💍 ${TRINKETS[v.trinket].name}` : ""}`);
    const vals: [number, number, number][] = [
      [v.hunger, 100, HUNGRY],
      [v.energy, 100, TIRED],
      [v.health, v.maxHealth, v.maxHealth * 0.3],
    ];
    s.stats.forEach((st, i) => {
      const [val, max, low] = vals[i];
      this.setBar(st.bar, val / max, val < low * 0.6 ? COL.bad : val < low ? COL.warn : COL.good);
      st.val.setText(`${Math.round(val)}/${max}`);
    });
    s.slots.forEach((sl, i) => {
      const slot = v.inv.slots[i];
      const exists = i < v.inv.slots.length;
      sl.bg.setVisible(exists);
      sl.icon.setVisible(!!slot);
      if (slot) sl.icon.setTexture(ITEMS[slot.item].icon);
      sl.n.setText(slot ? String(slot.n) : "");
    });
    s.occ.setText(occupationName(v.occupation));
    const pts = v.skillPoints;
    s.talents.setText(pts > 0 ? `★${pts}` : "★").setBackgroundColor(pts > 0 ? COL.btnOn : COL.btn);
    SKILL_LIST.forEach((sk, i) => {
      const lvl = levelOf(v.xp[sk]);
      s.skills[i].lvl.setText(lvl >= MAX_LEVEL ? "niv. max" : `niv. ${lvl}`);
      this.setBar(s.skills[i].bar, levelProgress(v.xp[sk]), COL.good);
    });
    const learned = [...v.perks.map((p) => PERKS[p].name), ...[...v.classPerks, ...v.jobPerks].map((id) => v.specNode(id)?.name ?? "")].filter(Boolean);
    s.perks.setText(learned.length ? `Talents : ${learned.join(", ")}` : "Aucun talent appris");
  }

  // ---------- Village : rangs et technologies ----------

  private createVillage() {
    const w = 600;
    const h = 340;
    const items: Phaser.GameObjects.GameObject[] = [this.panel(w, h, 0.97)];
    const title = this.text(16, 12, "", 18).setFontStyle("bold");
    const team = this.text(16, 40, "", 12, COL.muted).setWordWrapWidth(266);
    const next = this.text(16, 72, "", 13).setFontStyle("bold");
    const reqs = this.text(16, 94, "", 12).setLineSpacing(5);
    const cost = this.text(16, 160, "", 11, COL.muted).setWordWrapWidth(260);
    const upgrade = this.button("", () => this.game.events.emit("village:upgrade"), 13, 16, 182);
    const hint = this.text(16, 186, "", 11, COL.muted).setWordWrapWidth(260);
    const neighbors = this.text(16, 224, "", 11, COL.muted).setLineSpacing(3).setWordWrapWidth(260);
    items.push(title, team, next, reqs, cost, upgrade, hint, neighbors);

    const rx = 296;
    items.push(this.text(rx, 14, "Technologies", 13).setFontStyle("bold"));
    const research = this.text(rx, 36, "", 11, COL.muted);
    items.push(research);
    const cells: { id: TechId; bg: Rect; state: Text; name: Text }[] = [];
    for (const tier of [1, 2] as const) {
      items.push(this.text(rx + (tier - 1) * 146, 54, tier === 1 ? "Rang Village" : "Rang Bourg", 10, COL.muted));
      TECH_LIST.filter((id) => TECHS[id].tier === tier).forEach((id, row) => {
        const x = rx + (tier - 1) * 146;
        const y = 70 + row * 66;
        const t = TECHS[id];
        const bg = this.add.rectangle(x, y, 140, 60, COL.card).setOrigin(0).setStrokeStyle(1, COL.edge).setInteractive({ useHandCursor: true });
        this.onTap(bg, () => this.game.events.emit("tech:start", id));
        const name = this.text(x + 6, y + 4, t.name, 12).setFontStyle("bold");
        const desc = this.text(x + 6, y + 21, t.desc, 10, COL.muted).setWordWrapWidth(128);
        const state = this.text(x + 134, y + 46, "", 10).setOrigin(1, 0);
        cells.push({ id, bg, state, name });
        items.push(bg, name, desc, state);
      });
    }
    const relBtn = this.button("Relations", () => this.openFactions(), 12, 16, h - 40);
    const eqBtn = this.button("Équipement & forge", () => this.openTools(), 12, relBtn.x + relBtn.width + 8, h - 40);
    const coBtn = this.button("Conseil", () => this.openCouncil(), 12, eqBtn.x + eqBtn.width + 8, h - 40);
    items.push(relBtn, eqBtn, coBtn);
    items.push(this.closeBtn(w, () => this.village));
    this.vl = { title, team, next, reqs, cost, upgrade, hint, neighbors, research, cells };
    this.village = this.modal(items, w, h);
  }

  private refreshVillage() {
    const c = this.colony;
    const v = this.vl;
    v.title.setText(`Ton village · ${TIERS[c.tier].name}`);
    v.team.setText(`Équipe ${c.teamSize()}/${c.teamCap()} · ${c.houses()} maison(s) · ${c.techs.length} techno(s)`);
    const nextTier = c.tier + 1;
    if (nextTier < TIERS.length) {
      const st = c.tierStatus(nextTier);
      v.next.setText(`Prochain rang : ${st.tier.name} (équipe max ${st.tier.cap})`);
      v.reqs.setText(st.items.map((i) => `${i.have >= i.need ? "✓" : "✗"}  ${i.label} : ${i.have}/${i.need}`).join("\n"));
      v.cost.setText(`Coût : ${bagToString(st.cost)}`).setColor(c.canAfford(st.cost) ? COL.muted : "#f08a7a");
      const hall = c.hall();
      if (nextTier === 1) {
        v.upgrade.setVisible(false);
        v.hint.setVisible(true).setText(hall ? "Hôtel de ville en construction…" : "Construis l'hôtel de ville (menu Construire) pour devenir un village.");
      } else {
        v.hint.setVisible(false);
        v.upgrade.setVisible(true).setText(`Devenir un ${st.tier.name}`).setAlpha(st.ok && c.canAfford(st.cost) ? 1 : 0.45);
      }
    } else {
      v.next.setText("Rang maximal atteint");
      v.reqs.setText("");
      v.cost.setText("");
      v.upgrade.setVisible(false);
      v.hint.setVisible(false);
    }
    const ham = c.hamlets.slice(0, 3).map((h) => `• ${h.name} — ${HAMLET_TIERS[h.tier ?? 0]}, ${relationLabel(h.rel ?? 0)}`);
    v.neighbors.setText(ham.length ? `Voisins :\n${ham.join("\n")}` : "Aucun village voisin connu");
    const r = c.research;
    v.research.setText(!c.hall()?.built ? "Nécessite un hôtel de ville terminé" : r ? `En cours : ${TECHS[r.id].name} (${Math.ceil(r.left / MS_PER_GAME_HOUR)} h)` : "Touche une technologie pour la rechercher");
    for (const cell of v.cells) {
      const st = c.techState(cell.id);
      const t = TECHS[cell.id];
      cell.bg.setFillStyle(st === "done" ? 0x2f5d2c : st === "running" ? 0x2a3a26 : COL.card).setStrokeStyle(st === "available" ? 2 : 1, st === "available" ? COL.gold : COL.edge);
      cell.name.setColor(st === "locked" ? COL.muted : COL.text);
      if (st === "done") cell.state.setText("✓ connu").setColor("#a8e39a");
      else if (st === "running") cell.state.setText(`${Math.round(100 * (1 - r!.left / (t.hours * MS_PER_GAME_HOUR)))} %`).setColor("#e9c46a");
      else if (st === "locked") cell.state.setText(t.requires && !c.has(t.requires) ? `🔒 ${TECHS[t.requires].name}` : `🔒 ${TIERS[t.tier].name}`).setColor(COL.muted);
      else cell.state.setText(bagToString(t.cost)).setColor(c.canAfford(t.cost) ? "#a8e39a" : "#f08a7a");
    }
  }

  // ---------- Intérieur d'une maison : meubles ----------

  private interior: Box | null = null;
  private interiorFloor = 0;

  /** Plan de l'étage : une case par emplacement ; toucher une case vide pour meubler, un meuble pour le retirer. */
  openInterior(id: number, floor = this.interiorFloor) {
    const b = this.colony.building(id);
    if (!b) return;
    this.interior?.destroy();
    const floors = floorsOf(b);
    this.interiorFloor = Math.min(floor, floors - 1);
    const cell = 58;
    const gw = b.w * cell;
    const gh = b.h * cell;
    const w = Math.max(360, gw + 230);
    const h = Math.max(250, gh + 110);
    const items: Phaser.GameObjects.GameObject[] = [this.panel(w, h, 0.98)];
    items.push(this.text(14, 12, `${buildingName(b)} — intérieur`, 16).setFontStyle("bold"));
    const f = furnitureOf(b);
    for (let i = 0; i < floors; i++) {
      const t = this.button(`Étage ${i + 1}`, () => this.openInterior(id, i), 11, 14 + i * 74, 40);
      if (i === this.interiorFloor) t.setBackgroundColor(COL.btnOn);
      items.push(t);
    }
    const gx = 14;
    const gy = 76;
    // Plancher
    items.push(this.add.rectangle(gx - 4, gy - 4, gw + 8, gh + 8, 0x3e2d3c).setOrigin(0));
    const start = this.interiorFloor * slotsPerFloor(b);
    let chooser: Phaser.GameObjects.Container | null = null;
    for (let k = 0; k < slotsPerFloor(b); k++) {
      const slot = start + k;
      const x = gx + (k % b.w) * cell;
      const y = gy + Math.floor(k / b.w) * cell;
      const tile = this.add.rectangle(x, y, cell - 2, cell - 2, (k + Math.floor(k / b.w)) % 2 ? 0xa87645 : 0x9b6b3d).setOrigin(0).setInteractive({ useHandCursor: true });
      items.push(tile);
      const fid = f[slot];
      if (fid) items.push(this.add.image(x + cell / 2 - 1, y + cell / 2 - 1, FURNITURE[fid].texture).setScale(1.5));
      else items.push(this.text(x + cell / 2 - 1, y + cell / 2 - 1, "+", 18, "#e8d9bf").setOrigin(0.5));
      this.onTap(tile, () => {
        if (fid) {
          this.game.events.emit("furn:remove", b.id, slot);
          this.time.delayedCall(30, () => this.openInterior(id, this.interiorFloor));
          return;
        }
        // Choisir un meuble
        chooser?.destroy();
        const cw = 200;
        const rows = FURNITURE_LIST.map((fi, r) => {
          const fd = FURNITURE[fi];
          const ok = this.colony.canAfford(fd.cost);
          const btn = this.button(`${fd.name} · ${bagToString(fd.cost)}`, () => {
            this.game.events.emit("furn:place", b.id, slot, fi);
            this.time.delayedCall(30, () => this.openInterior(id, this.interiorFloor));
          }, 11, 0, r * 30);
          btn.setAlpha(ok ? 1 : 0.45);
          return btn;
        });
        chooser = this.add.container(gw + 34, 76, [this.add.rectangle(-6, -6, cw, FURNITURE_LIST.length * 30 + 8, COL.panel, 1).setOrigin(0).setStrokeStyle(1, COL.edge), ...rows]);
        this.interior?.add(chooser);
      });
    }
    const info = `Lits ${b.sleepers?.length ?? 0}/${bedsOf(b)} · confort +${Math.round(comfortOf(b) * 100)} %`;
    items.push(this.text(gw + 34, 44, info, 12, COL.muted));
    items.push(this.text(14, h - 24, FURNITURE_LIST.map((fi) => `${FURNITURE[fi].name} : ${FURNITURE[fi].desc}`).join(" · "), 10, COL.muted).setWordWrapWidth(w - 28));
    items.push(this.button("✕", () => {
      this.interior?.destroy();
      this.interior = null;
    }, 13, w - 36, 8));
    const box = this.add.container(0, 0, items).setDepth(66).setSize(w, h);
    this.interior = box;
    this.fit(box);
  }

  // ---------- Outils (forge) ----------

  private toolsBox: Box | null = null;

  /** Outils du village : nombre, coût, commande à la forge (fabriqués par un Forgeron). */
  openTools() {
    this.closeWindows();
    this.toolsBox?.destroy();
    const c = this.colony;
    const w = 600;
    const rowH = 34;
    const toolRows = Math.ceil(TOOL_LIST.length / 2);
    const gearRows = Math.ceil(GEAR_LIST.length / 2);
    const h = 110 + (toolRows + gearRows) * rowH + 30;
    const forge = c.buildings.some((b) => b.type === "forge" && b.built && b.owner === undefined);
    const smiths = c.villagers.filter((v) => v.recruited && v.occupation === "smith").length;
    const items: Phaser.GameObjects.GameObject[] = [this.panel(w, h, 0.98), this.text(14, 12, "Équipement, outils & forge", 16).setFontStyle("bold")];
    const queue = c.craftQueue.map((t) => craftName(t)).join(", ");
    items.push(this.text(14, 38, `${forge ? "Forge ✓" : "Forge : à construire (atelier du Forgeron)"} · forgerons au travail : ${smiths} · commandes : ${queue || "aucune"}`, 11, forge ? COL.muted : "#f08a7a").setWordWrapWidth(w - 28));
    // Équipement : le village le distribue tout seul (gardes et combattants d'abord)
    const team = c.villagers.filter((v) => v.recruited);
    const worn = (g: GearId) => team.filter((v) => v.weapon === g || v.armor === g || v.bag === g || v.trinket === g).length;
    items.push(this.text(14, 58, "Équipement — sans arme, on fuit les bêtes. ⚒ = à la forge · ✦ = Tour arcanique ou Chapelle · sinon fabriqué tout de suite", 10, COL.muted));
    GEAR_LIST.forEach((g, i) => {
      const x = 14 + (i % 2) * 290;
      const y = 76 + Math.floor(i / 2) * rowH;
      const d = gearInfo(g);
      const stat = "dmg" in d ? `${d.dmg} dég.${d.range > 1 ? ` · portée ${d.range}` : ""}` : "slots" in d || "mods" in d ? d.desc : `−${Math.round(d.armor * 100)} %`;
      const wInfo = "dmg" in d ? (d as { only?: string[]; where?: string; magic?: boolean }) : {};
      const tag = d.forge ? "⚒ " : wInfo.where ? "✦ " : "";
      const who = wInfo.only ? ` (${wInfo.only.map((k) => ({ warrior: "guerrier", ranger: "rôdeur", mage: "mage", cleric: "clerc" } as Record<string, string>)[k]).join(", ")})` : "";
      items.push(this.text(x, y, `${tag}${d.name}${who} · ${worn(g)} porté(s), ${c.armory[g]} en réserve`, 11).setWordWrapWidth(240).setMaxLines(1));
      items.push(this.text(x, y + 15, `${stat} · ${bagToString(d.cost)}`, 9, c.canAfford(d.cost) ? "#a8e39a" : "#f08a7a").setWordWrapWidth(240).setMaxLines(1));
      items.push(this.button("+", () => {
        this.toast(c.orderTool(g));
        this.openTools();
      }, 12, x + 248, y + 2));
    });
    const ty = 82 + gearRows * rowH;
    items.push(this.text(14, ty, "Outils — débloquent les rangs 3-4 de l'arbre et +10 % dans l'activité du métier", 10, COL.muted));
    TOOL_LIST.forEach((t, i) => {
      const x = 14 + (i % 2) * 290;
      const y = ty + 18 + Math.floor(i / 2) * rowH;
      const d = TOOLS[t];
      items.push(this.text(x, y, `⚒ ${d.name} ×${c.tools[t]}`, 11));
      items.push(this.text(x, y + 15, bagToString(d.cost), 9, c.canAfford(d.cost) ? "#a8e39a" : "#f08a7a"));
      items.push(this.button("+", () => {
        this.toast(c.orderTool(t));
        this.openTools();
      }, 12, x + 248, y + 2));
    });
    items.push(this.button("✕", () => {
      this.toolsBox?.destroy();
      this.toolsBox = null;
    }, 13, w - 36, 8));
    this.toolsBox = this.add.container(0, 0, items).setDepth(67).setSize(w, h);
    this.fit(this.toolsBox);
  }

  // ---------- Équipement d'un villageois ----------

  private gearBox: Box | null = null;

  /** Équipement du personnage choisi : changer à la main (verrouille), enchanter, et ses savoir-faire. */
  openGear() {
    this.closeWindows();
    this.gearBox?.destroy();
    const c = this.colony;
    const v = this.gs.sel;
    const w = 600;
    const h = 360;
    const items: Phaser.GameObjects.GameObject[] = [this.panel(w, h, 0.98), this.text(14, 12, `Équipement de ${v.name}`, 16).setFontStyle("bold")];
    items.push(this.text(14, 36, v.gearLock ? "Choisi à la main (la répartition automatique ne le touche plus)" : "Réparti automatiquement par le village", 10, COL.muted));
    const slots: { label: string; part: "weapon" | "armor" | "bag" | "trinket"; list: string[]; name: (id: string) => string; extra: string }[] = [
      { label: "Arme", part: "weapon", list: WEAPON_LIST, name: (id) => WEAPONS[id as WeaponId].name, extra: v.weapon ? `${weaponAffinity(v.cls, v.job, v.weapon) ? " · affinité ✓ (+15 %)" : ""} · usure ${Math.round(v.weaponWear)} %${v.enchant ? ` · ✦ ${ENCHANTS[v.enchant].name}` : ""}` : "" },
      { label: "Armure", part: "armor", list: ARMOR_LIST, name: (id) => ARMORS[id as ArmorId].name, extra: v.armor ? ` · usure ${Math.round(v.armorWear)} %${v.ward ? " · ✦ Garde runique" : ""}` : "" },
      { label: "Sac", part: "bag", list: BAG_LIST, name: (id) => BAGS[id as BagId].name, extra: v.bag ? ` · ${BAGS[v.bag].desc}` : "" },
      { label: "Bijou", part: "trinket", list: TRINKET_LIST, name: (id) => TRINKETS[id as TrinketId].name, extra: v.trinket ? ` · ${TRINKETS[v.trinket].desc}` : "" },
    ];
    slots.forEach((sl, i) => {
      const y = 58 + i * 30;
      const cur = v[sl.part] as string | null;
      items.push(this.text(14, y + 4, `${sl.label} : ${cur ? sl.name(cur) : "—"}${sl.extra}`, 12).setWordWrapWidth(440));
      items.push(this.button("Changer ▸", () => {
        // Faire défiler : rien → chaque pièce disponible (la pièce rangée garde son usure)
        const allowed = (id: string) => sl.part !== "weapon" || !WEAPONS[id as WeaponId].only || WEAPONS[id as WeaponId].only!.includes(v.cls);
        const states: (string | null)[] = [null, ...sl.list.filter((id) => id === cur || (c.armory[id as GearId] > 0 && allowed(id)))];
        const next = states[(states.indexOf(cur) + 1) % states.length];
        c.stow(v, sl.part);
        if (next) c.equip(v, sl.part, next as GearId);
        v.gearLock = true;
        v.applyPerks();
        this.openGear();
      }, 11, w - 110, y));
    });
    const auto = this.button("Répartition automatique", () => {
      v.gearLock = false;
      c.distributeGear();
      this.openGear();
    }, 11, 14, 182);
    items.push(auto);
    // Enchantement : un mage au village et une Tour arcanique
    const canEnchant = c.villagers.some((x) => x.recruited && x.cls === "mage") && c.buildings.some((b) => b.type === "arcane" && b.built && b.owner === undefined);
    const ey = 216;
    items.push(this.text(14, ey, canEnchant ? "Enchanter (un mage, à la Tour arcanique) :" : "Enchantement : il faut un mage et une Tour arcanique", 11, canEnchant ? COL.text : COL.muted));
    let ex = 14;
    for (const e of Object.keys(ENCHANTS) as Enchant[]) {
      const b = this.button(`${ENCHANTS[e].name} (${bagToString(ENCHANTS[e].cost)})`, () => {
        if (!canEnchant || !v.weapon) return this.toast(v.weapon ? "Il faut un mage et une Tour arcanique" : "Pas d'arme à enchanter");
        if (!c.spend(ENCHANTS[e].cost)) return this.toast(`Il manque ${bagToString(c.missingAll(ENCHANTS[e].cost))}`);
        v.enchant = e;
        this.toast(`Arme de ${v.name} enchantée : ${ENCHANTS[e].name} (${ENCHANTS[e].desc})`);
        this.openGear();
      }, 11, ex, ey + 18);
      b.setAlpha(canEnchant && v.weapon ? 1 : 0.45);
      items.push(b);
      ex += b.width + 6;
    }
    const wb = this.button(`${WARD.name} (${bagToString(WARD.cost)})`, () => {
      if (!canEnchant || !v.armor) return this.toast(v.armor ? "Il faut un mage et une Tour arcanique" : "Pas d'armure à enchanter");
      if (!c.spend(WARD.cost)) return this.toast(`Il manque ${bagToString(c.missingAll(WARD.cost))}`);
      v.ward = true;
      this.toast(`Armure de ${v.name} : ${WARD.name} (${WARD.desc})`);
      this.openGear();
    }, 11, 14, ey + 46);
    wb.setAlpha(canEnchant && v.armor ? 1 : 0.45);
    items.push(wb);
    // Savoir-faire du personnage
    const known = LORE_LIST.filter((id) => LORE[id].test(v));
    items.push(this.text(14, 294, `Savoirs : ${known.length ? known.map((id) => LORE[id].name).join(", ") : "aucun pour l'instant"}`, 11).setWordWrapWidth(w - 28));
    const next = LORE_LIST.filter((id) => !LORE[id].test(v)).slice(0, 3);
    if (next.length) items.push(this.text(14, 318, `À apprendre : ${next.map((id) => `${LORE[id].name} (${LORE[id].how})`).join(" · ")}`, 10, COL.muted).setWordWrapWidth(w - 28));
    items.push(this.button("✕", () => {
      this.gearBox?.destroy();
      this.gearBox = null;
    }, 13, w - 36, 8));
    this.gearBox = this.add.container(0, 0, items).setDepth(68).setSize(w, h);
    this.fit(this.gearBox);
  }

  // ---------- Conseil (leaders) ----------

  private councilBox: Box | null = null;

  /** Nommer les leaders : un appui fait défiler les villageois (puis « personne »). */
  openCouncil() {
    this.closeWindows();
    this.councilBox?.destroy();
    const c = this.colony;
    const w = 520;
    const rowH = 46;
    const h = 70 + LEADER_ROLES.length * rowH + 20;
    const items: Phaser.GameObjects.GameObject[] = [this.panel(w, h, 0.98), this.text(14, 12, "Conseil du village", 16).setFontStyle("bold")];
    items.push(this.text(14, 38, c.hall()?.built ? "Les leaders décident seuls, environ une fois par heure ; plus ils sont expérimentés, plus ils agissent." : "Il faut un hôtel de ville terminé pour réunir un conseil.", 10, COL.muted).setWordWrapWidth(w - 28));
    const team = c.villagers.filter((v) => v.recruited);
    LEADER_ROLES.forEach((role, i) => {
      const y = 62 + i * rowH;
      const v = c.council.leader(role);
      items.push(this.text(14, y, LEADERS[role].name, 13).setFontStyle("bold"));
      items.push(this.text(14, y + 18, LEADERS[role].desc, 10, COL.muted).setWordWrapWidth(300));
      items.push(this.button(v ? `${v.name} (niv. ${leaderLevel(v, role)})` : "Personne", () => {
        const order = [...team.map((x) => x.id), null];
        const cur = order.indexOf(c.council.leaders[role] ?? null);
        c.council.appoint(role, order[(cur + 1) % order.length]);
        this.openCouncil();
      }, 12, 330, y + 4));
    });
    items.push(this.button("✕", () => {
      this.councilBox?.destroy();
      this.councilBox = null;
    }, 13, w - 36, 8));
    this.councilBox = this.add.container(0, 0, items).setDepth(67).setSize(w, h);
    this.fit(this.councilBox);
  }

  // ---------- Relations avec les factions ----------

  private createFactions() {
    const w = 520;
    const h = 320;
    this.factionsText = this.text(16, 44, "", 12).setLineSpacing(4).setWordWrapWidth(w - 32);
    this.factionsBox = this.modal(
      [this.panel(w, h, 0.98), this.text(16, 12, "Relations avec les factions", 16).setFontStyle("bold"), this.factionsText, this.closeBtn(w, () => this.factionsBox)],
      w,
      h,
      66,
    );
  }

  private openFactions() {
    const c = this.colony;
    const lines: string[] = [];
    for (const h of c.hamlets) {
      const rel = h.rel ?? 0;
      lines.push(`${h.name} (${HAMLET_TIERS[h.tier ?? 0].toLowerCase()}, ${h.pop} hab.) — ${relationLabel(rel)} (${rel > 0 ? "+" : ""}${rel})`);
      const mem = (h.memory ?? []).slice(0, 3).map((m) => `    jour ${m.day + 1} : ${m.text} (${m.delta > 0 ? "+" : ""}${m.delta})`);
      lines.push(...(mem.length ? mem : ["    Aucun souvenir de toi"]));
    }
    lines.push("", `Pillards — toujours hostiles · prochain raid vers le jour ${c.nextRaidDay + 1}${c.evolution > 0 ? "" : " (monde figé : pas de raids)"}`);
    this.factionsText.setText(c.hamlets.length ? lines.join("\n") : `Aucun village voisin pour l'instant.\n\n${lines.slice(-1)[0]}`);
    this.openModal(this.factionsBox);
  }

  // ---------- Construire ----------

  private buildTab = 0;
  private static BUILD_TABS: { name: string; types: BuildingType[] }[] = [
    { name: "Base", types: ["campfire", "hall", "field", "mine", "stairs"] },
    { name: "Stocks", types: ["stock", "bigstock", "woodpile", "stoneyard", "granary", "vault"] },
    { name: "Maisons", types: ["hut", "stonehouse", "longhouse", "manor"] },
    { name: "Défense", types: ["palisade", "stonewall", "gate", "tower"] },
    { name: "Ateliers", types: [...WORKSHOPS] },
  ];

  /** Menu Construire : onglets, cartes reconstruites à chaque ouverture (état des conditions à jour). */
  private createBuildMenu() {
    this.menu = this.modal([this.panel(10, 10)], 10, 10);
  }

  private openMenu(tab = this.buildTab) {
    if (this.gs.placing) return;
    this.buildTab = tab;
    const c = this.colony;
    const wasModal = this.modals.indexOf(this.menu);
    this.menu.destroy();
    const cols = 4;
    const cw = 150;
    const ch = 60;
    const types = UIScene.BUILD_TABS[tab].types;
    const rows = Math.max(2, Math.ceil(types.length / cols));
    const w = cols * (cw + 6) + 14;
    const h = 80 + rows * (ch + 6) + 6;
    const items: Phaser.GameObjects.GameObject[] = [this.panel(w, h, 0.97), this.text(14, 12, "Construire", 16).setFontStyle("bold")];
    UIScene.BUILD_TABS.forEach((t, i) => {
      const b = this.button(t.name, () => this.openMenu(i), 12, 120 + i * 84, 9);
      if (i === tab) b.setBackgroundColor(COL.btnOn);
      items.push(b);
    });
    items.push(this.text(14, 46, tab === 3 ? "Atelier : débloque le rang 2 de l'arbre de sa spécialité (il faut un personnage niveau 2)" : "Choisis un plan puis glisse-le à l'endroit voulu", 11, COL.muted));
    types.forEach((type, i) => {
      const bp = BLUEPRINTS[type];
      const x = 10 + (i % cols) * (cw + 6);
      const y = 68 + Math.floor(i / cols) * (ch + 6);
      const can = c.canBuild(type);
      const bg = this.add.rectangle(x, y, cw, ch, COL.card).setOrigin(0).setStrokeStyle(1, COL.edge).setInteractive({ useHandCursor: true }).setAlpha(can.ok ? 1 : 0.55);
      this.onTap(bg, () => {
        this.menu.setVisible(false);
        this.game.events.emit("build:choose", type);
      });
      const tex = this.textures.get(bp.texture).getSourceImage() as HTMLCanvasElement;
      const icon = this.add.image(x + 22, y + ch / 2, bp.texture).setScale(Math.min(36 / tex.width, 46 / tex.height)).setAlpha(can.ok ? 1 : 0.4);
      const name = this.text(x + 44, y + 5, bp.name, 11, can.ok ? COL.text : COL.muted).setFontStyle("bold").setWordWrapWidth(cw - 48);
      const cost = this.text(x + 44, y + 24, bagToString(bp.cost), 10, c.canAfford(bp.cost) ? "#a8e39a" : "#f08a7a").setWordWrapWidth(cw - 48);
      const reason = this.text(x + 44, y + 40, can.ok ? (bp.houses ? `Maison (${bp.houses})` : "") : can.reason ?? "", 9, can.ok ? COL.muted : "#f08a7a").setWordWrapWidth(cw - 48);
      items.push(bg, icon, name, cost, reason);
    });
    items.push(this.closeBtn(w, () => this.menu));
    this.menu = this.add.container(0, 0, items).setDepth(60).setVisible(false).setSize(w, h);
    if (wasModal >= 0) this.modals[wasModal] = this.menu;
    this.openModal(this.menu);
  }

  private createPlaceBar() {
    const w = 470;
    const bg = this.panel(w, 42);
    this.placeText = this.text(12, 13, "", 12).setWordWrapWidth(190);
    this.placeOk = this.button("✓ Valider", () => this.game.events.emit("build:confirm"), 12, 210, 8);
    this.placeAgain = this.button("+ Encore", () => this.game.events.emit("build:again"), 12, 296, 8);
    const undo = this.button("↶", () => this.game.events.emit("build:undo"), 12, 378, 8);
    const cancel = this.button("✕", () => this.game.events.emit("build:cancel"), 12, 420, 8);
    this.placeBar = this.add.container(0, 0, [bg, this.placeText, this.placeOk, this.placeAgain, undo, cancel]).setDepth(70).setVisible(false).setSize(w, 42);
  }

  private showPlaceBar(s: { type: BuildingType; valid: boolean; set: boolean; moving?: boolean; unreachable?: boolean }) {
    const name = BLUEPRINTS[s.type].name;
    this.placeText.setText(s.valid ? `${s.moving ? "Déplacer" : name} : glisse, valide` : s.unreachable ? `${name} : inaccessible` : `${name} : occupé`);
    this.placeOk.setAlpha(s.valid ? 1 : 0.4);
    this.placeAgain.setVisible(!s.moving).setAlpha(s.valid ? 1 : 0.4);
    this.placeBar.setVisible(true);
  }

  /** Panneau contextuel quand on touche un de ses bâtiments. */
  private openBuilding(id: number) {
    const b = this.colony.building(id);
    if (!b) return;
    for (const m of this.modals) m.setVisible(false);
    this.bldPanel?.destroy();
    const bp = BLUEPRINTS[b.type];
    const w = 400;
    const h = 92;
    const close = () => {
      this.bldPanel?.destroy();
      this.bldPanel = null;
    };
    const act = (label: string, ev: string) => this.button(label, () => {
      this.game.events.emit(ev, b.id);
      close();
    }, 12);
    const btns: Btn[] = [];
    let info = bp.desc;
    const floors = floorsOf(b);
    const maxF = bp.maxFloors ?? 1;
    const floorInfo = maxF > 1 ? ` · ${floors}/${maxF} étage${floors > 1 ? "s" : ""}` : "";
    if (b.upgrading) {
      const need = remaining(b);
      info = `Étage en construction${bagIsEmpty(need) ? " : il reste à bâtir" : ` · reste à livrer : ${bagToString(need)}`}`;
      btns.push(act("Construire l'étage", "bld:build"), act("Annuler l'étage", "bld:cancel"));
    } else if (!b.built) {
      const need = remaining(b);
      info = bagIsEmpty(need) ? "Matériaux livrés : il reste à construire" : `Reste à livrer : ${bagToString(need)}`;
      btns.push(act("Construire", "bld:build"), act("Déplacer", "bld:move"), act("Annuler le chantier", "bld:cancel"));
    } else {
      if (b.storage > 0) btns.push(act("Déposer ici", "bld:deposit"));
      if (isHouse(b)) btns.push(act("Dormir ici", "bld:sleep"));
      if (b.type === "hall") btns.push(this.button("Ouvrir le village", () => {
        close();
        this.openModal(this.village);
      }, 12));
      if (bp.movable) btns.push(act("Déplacer", "bld:move"));
      if (canAddFloor(b)) btns.push(act(`+ Étage (${bagToString(floorCost(b))})`, "bld:floor"));
      const up = this.colony.upgradeInfo(b);
      if (up) btns.push(act(`Améliorer → ${BLUEPRINTS[up.target].name} (${bagToString(up.cost)})`, "bld:upgrade"));
      if (b.hp !== undefined && maxHp(b)) {
        info = `${bp.desc} · durabilité ${Math.ceil(b.hp)}/${maxHp(b)}`;
        if (b.hp < maxHp(b)) btns.push(act(`Réparer (${bagToString(repairCost(b))})`, "bld:repair"));
      }
      if (b.storage > 0) info = `${bp.desc} · ${b.storage} places · stock : ${this.colony.stock.total()}/${this.colony.stock.cap()}`;
      if (isHouse(b)) {
        info = `${bp.desc} · lits ${b.sleepers?.length ?? 0}/${bedsOf(b)} · confort +${Math.round(comfortOf(b) * 100)} %`;
        btns.push(this.button("Intérieur", () => {
          close();
          this.openInterior(b.id);
        }, 12));
      }
      if (b.type === "hall") info = `${bp.desc} · +${(floors - 1) * 2} places d'équipe grâce aux étages`;
      info += floorInfo;
    }
    let x = 12;
    for (const t of btns) {
      t.setPosition(x, 54);
      x += t.width + 6;
    }
    const items: Phaser.GameObjects.GameObject[] = [
      this.panel(Math.max(w, x + 6), h, 0.97),
      this.text(12, 8, `${buildingName(b)}${b.built ? "" : " (chantier)"}`, 14).setFontStyle("bold"),
      this.text(12, 30, info, 11, COL.muted).setWordWrapWidth(Math.max(w, x) - 24),
      ...btns,
      this.button("✕", close, 12, Math.max(w, x + 6) - 34, 6),
    ];
    const box = this.add.container(0, 0, items).setDepth(65).setSize(Math.max(w, x + 6), h);
    const { W, H } = this.view();
    const sc = Math.min(1, (W - 16) / box.width);
    box.setScale(sc).setPosition((W - box.width * sc) / 2, H - h * sc - 64);
    this.bldPanel = box;
  }

  // ---------- Options ----------

  private createGearPanel() {
    const w = 270;
    const bg = this.panel(w, 132, 0.97);
    const seed = this.text(12, 10, `Monde n° ${this.colony.seed}`, 12, COL.muted);
    this.newGameBtn = this.button("Nouvelle partie", () => {
      if (!this.confirmNew) {
        this.confirmNew = true;
        this.newGameBtn.setText("Sûr ? Toucher encore");
        return;
      }
      this.game.events.emit("game:new");
    }, 13, 12, 32);
    const saved = this.text(12, 72, `Évolution du monde : ${evolutionName(this.colony.evolution)} · sauvegarde auto`, 11, COL.muted);
    const musicBtn = this.button(Audio.musicOn ? "🎵 Musique : oui" : "🎵 Musique : non", () => {
      Audio.setMusic(!Audio.musicOn, this);
      musicBtn.setText(Audio.musicOn ? "🎵 Musique : oui" : "🎵 Musique : non");
    }, 12, 12, 96);
    const sfxBtn = this.button(Audio.sfxOn ? "🔊 Sons : oui" : "🔊 Sons : non", () => {
      Audio.setSfx(!Audio.sfxOn);
      sfxBtn.setText(Audio.sfxOn ? "🔊 Sons : oui" : "🔊 Sons : non");
    }, 12, 150, 96);
    this.gearPanel = this.add.container(0, 0, [bg, seed, this.newGameBtn, saved, musicBtn, sfxBtn]).setDepth(80).setVisible(false).setSize(w, 132);
  }

  private toggleGear() {
    this.confirmNew = false;
    this.newGameBtn.setText("Nouvelle partie");
    this.gearPanel.setVisible(!this.gearPanel.visible);
  }

  // ---------- Inconnus ----------

  private npcNeeds!: Text;
  private npcMark!: Rect;
  private npcHint!: Text;

  private createNpcPanel() {
    const w = 540;
    const h = 236;
    const items: Phaser.GameObjects.GameObject[] = [this.panel(w, h, 0.97)];
    this.npcName = this.text(14, 10, "", 16).setFontStyle("bold");
    this.npcSub = this.text(14, 32, "", 11, COL.muted);
    this.npcTraits = this.text(14, 54, "", 12).setLineSpacing(5).setWordWrapWidth(300);
    this.npcNeeds = this.text(330, 34, "", 11).setLineSpacing(4).setWordWrapWidth(w - 344);
    const trustBg = this.add.rectangle(84, 146, 180, 8, 0x000000, 0.6).setOrigin(0);
    this.npcTrustFill = this.add.rectangle(84, 146, 0, 8, COL.warn).setOrigin(0);
    const mark = this.add.rectangle(84 + 180 * (TRUST_TO_RECRUIT / 100), 143, 2, 14, 0xffffff, 0.8).setOrigin(0.5, 0);
    this.npcMark = mark;
    this.npcHint = this.text(14, 212, "", 10, COL.muted);
    this.npcTrustText = this.text(272, 140, "", 12);
    const doIt = (what: "chat" | "gift" | "recruit") => {
      if (this.npcId !== null) this.game.events.emit("npc:do", this.npcId, what);
    };
    const chat = this.button("Discuter", () => doIt("chat"), 13, 14, 172);
    const gift = this.button("Cadeau", () => doIt("gift"), 13, chat.x + chat.width + 6, 172);
    this.npcRecruit = this.button("Recruter", () => doIt("recruit"), 13);
    this.npcRecruit.setPosition(gift.x + gift.width + 6, 172);
    this.npcFight = this.button("Attaquer", () => {
      if (this.npcId === null) return;
      if (!this.confirmFight) {
        this.confirmFight = true;
        this.npcFight.setText("Sûr ?").setBackgroundColor("#7a2a22");
        return;
      }
      this.game.events.emit("npc:fight", this.npcId);
      this.npcPanel.setVisible(false);
    }, 13);
    this.npcFight.setPosition(w - 14 - this.npcFight.width, 172);
    this.npcChat = chat;
    this.npcGift = gift;
    items.push(
      this.npcName, this.npcSub, this.npcTraits, this.text(14, 142, "Confiance", 11, COL.muted), trustBg, this.npcTrustFill, mark, this.npcTrustText,
      chat, gift, this.npcRecruit, this.npcFight, this.npcHint, this.npcNeeds,
      this.closeBtn(w, () => this.npcPanel),
    );
    this.npcPanel = this.modal(items, w, h, 62);
  }

  private openNpc(id: number) {
    const v = this.colony.villagerById(id);
    if (!v || v.recruited) return;
    this.npcId = id;
    this.npcName.setText(v.name);
    const main = v.specLabel(v.mainKind).replace(/ niv\. \d+/, "");
    const sub = v.subLabel().replace(/ niv\. \d+/, "");
    this.npcTraits.setText([`${main}${sub ? ` · ${sub} (secondaire)` : ""}${v.affinity ? " · affinité ✓" : ""}`, ...v.traits.map((t) => `${TRAITS[t].good ? "+" : "−"} ${TRAITS[t].name} : ${TRAITS[t].desc}`)].join("\n"));
    const ham = this.colony.hamlet(v.hamletId);
    const lv = SKILL_LIST.reduce((n, s) => n + v.level(s), 0);
    const rel = ham ? ` · ${ham.name} : ${relationLabel(ham.rel ?? 0)}` : "";
    this.npcSub.setText(`${ham ? "Habitant" : "Voyageur · repartira s'il est ignoré"}${rel} · niveaux : ${lv}`).setColor(ham ? relationColor(ham.rel ?? 0) : COL.muted);
    this.confirmFight = false;
    this.npcFight.setText("Attaquer").setBackgroundColor(COL.btn);
    this.openModal(this.npcPanel);
    const { W, H } = this.view();
    const sc = this.npcPanel.scale;
    this.npcPanel.setPosition(Math.max(8, W - this.npcPanel.width * sc - 8), Math.max(44, (H - this.npcPanel.height * sc) / 2));
  }

  // ---------- Métiers ----------

  private createOccupationMenu() {
    const colW = 280;
    const w = colW * 2 + 24;
    const rowH = 38;
    const rows = Math.ceil(OCCUPATIONS.length / 2);
    const h = 44 + rows * rowH + 6;
    const items: Phaser.GameObjects.GameObject[] = [this.panel(w, h, 0.98), this.text(14, 12, "Sans ordre, il…", 15).setFontStyle("bold")];
    OCCUPATIONS.forEach((o, i) => {
      const x = 8 + (i % 2) * (colW + 8);
      const y = 42 + Math.floor(i / 2) * rowH;
      const row = this.add.rectangle(x, y, colW, rowH - 4, COL.card, 1).setOrigin(0).setInteractive({ useHandCursor: true });
      this.onTap(row, () => {
        this.occMenu.setVisible(false);
        this.sheet.setVisible(true);
        this.game.events.emit("hero:occupation", o.id);
      });
      items.push(row, this.text(x + 8, y + 3, o.name, 13).setFontStyle("bold"), this.text(x + 8, y + 19, o.desc, 10, COL.muted).setWordWrapWidth(colW - 16));
    });
    items.push(this.closeBtn(w, () => this.occMenu));
    this.occMenu = this.add.container(0, 0, items).setDepth(75).setVisible(false).setSize(w, h);
  }

  private openOccupations() {
    this.closeWindows(this.occMenu);
    this.fit(this.occMenu);
    this.occMenu.setVisible(true);
  }

  // ---------- Talents ----------

  private createTalents() {
    const left = 170;
    const cellW = 104;
    const cellH = 62;
    const gx = 14 + left + 10;
    const w = gx + BRANCHES.length * (cellW + 6) + 8;
    const h = 46 + 22 + 3 * (cellH + 8) + 26;
    this.talentTitle = this.text(14, 12, "", 16).setFontStyle("bold");
    this.talentPoints = this.text(w - 48, 15, "", 13).setOrigin(1, 0);
    const items: Phaser.GameObjects.GameObject[] = [this.panel(w, h, 0.98), this.talentTitle, this.talentPoints, this.text(14, 48, "Compétences", 12, COL.muted)];
    SKILL_LIST.forEach((sk, i) => {
      const y = 70 + i * 38;
      const lvl = this.text(14 + left, y, "", 12).setOrigin(1, 0);
      const barBg = this.add.rectangle(14, y + 19, left, 6, 0x000000, 0.6).setOrigin(0);
      const fill = this.add.rectangle(14, y + 19, 0, 6, COL.good).setOrigin(0);
      this.skillRows.push({ lvl, fill });
      items.push(this.text(14, y, SKILLS[sk].name, 12), lvl, barBg, fill);
    });
    items.push(this.text(14, h - 22, "Aptitudes : pour tous, 1 point tous les 2 niveaux de compétence · Classe / Métier (en haut) : arbres de spécialité (points de spécialité, atelier puis outil requis)", 10, COL.muted).setWordWrapWidth(w - 28));
    BRANCHES.forEach((br, col) => {
      const x = gx + col * (cellW + 6);
      items.push(this.text(x + cellW / 2, 48, br.name, 12, COL.muted).setOrigin(0.5, 0));
      for (const id of PERK_LIST.filter((p) => PERKS[p].branch === br.id)) {
        const perk = PERKS[id];
        const y = 70 + (perk.tier - 1) * (cellH + 8);
        const cell = this.add.rectangle(x, y, cellW, cellH, COL.card, 1).setOrigin(0).setStrokeStyle(1, COL.edge).setInteractive({ useHandCursor: true });
        this.onTap(cell, () => this.game.events.emit("hero:perk", id));
        const name = this.text(x + 6, y + 5, perk.name, 11).setFontStyle("bold");
        const desc = this.text(x + 6, y + 21, perk.desc, 10, COL.muted).setWordWrapWidth(cellW - 12).setLineSpacing(1);
        const cost = this.text(x + cellW - 5, y + 5, `${perk.cost}`, 11).setOrigin(1, 0);
        this.perkCells.push({ id, bg: cell, name, cost });
        items.push(cell, name, desc, cost);
        if (perk.tier > 1) items.push(this.add.rectangle(x + cellW / 2, y - 8, 2, 8, COL.edge).setOrigin(0.5, 0));
      }
    });
    this.talentMainBtn = this.button("Classe ›", () => this.openClassTree("main"), 12, w - 270, 8);
    this.talentSubBtn = this.button("Métier ›", () => this.openClassTree("sub"), 12, w - 160, 8);
    items.push(this.talentMainBtn, this.talentSubBtn);
    items.push(this.closeBtn(w, () => this.talents));
    this.talents = this.add.container(0, 0, items).setDepth(75).setVisible(false).setSize(w, h);
  }

  /** Arbre de la spécialité principale ou secondaire (classe ou métier). */
  private openClassTree(which: "main" | "sub" = "main") {
    const v = this.gs.sel;
    const kind: "class" | "job" | "job2" = which === "main" ? v.mainKind : v.job2 ? "job2" : v.mainKind === "class" ? "job" : "class";
    if (kind === "class" && !v.hasClass) return this.toast(`${v.name} n'a pas de classe`);
    if (kind === "job" && !v.job) return this.toast(`${v.name} n'a pas de métier`);
    const treeJob = kind === "job2" ? v.job2! : v.job!;
    const key = `${v.id}:${kind}:${v.cls}:${v.job}:${v.job2}`;
    if (!this.classBox || this.classOf !== key) {
      this.classBox?.destroy();
      this.classCells = [];
      this.classOf = key;
      const branches = kind === "class" ? classBranches(v.cls) : jobBranches(treeJob);
      const nodes = kind === "class" ? classTree(v.cls) : jobTree(treeJob);
      const cw = 132;
      const ch = 54;
      const w = 16 + branches.length * (cw + 6) + 10;
      const h = 70 + 4 * (ch + 8) + 30;
      const items: Phaser.GameObjects.GameObject[] = [this.panel(w, h, 0.98)];
      const title = this.text(14, 12, "", 16).setFontStyle("bold");
      title.setData("title", true);
      items.push(title, this.button("‹ Général", () => this.classBox?.setVisible(false), 12, w - 130, 8), this.closeBtn(w, () => {
        this.classBox?.setVisible(false);
        this.talents.setVisible(false);
        return this.classBox!;
      }));
      branches.forEach((br, col) => {
        const x = 14 + col * (cw + 6);
        items.push(this.text(x + cw / 2, 46, br, 12, COL.muted).setOrigin(0.5, 0));
        for (const n of nodes.filter((nd) => nd.branch === br)) {
          const y = 66 + (n.tier - 1) * (ch + 8);
          const cell = this.add.rectangle(x, y, cw, ch, COL.card, 1).setOrigin(0).setStrokeStyle(1, COL.edge).setInteractive({ useHandCursor: true });
          this.onTap(cell, () => this.game.events.emit("hero:classperk", n.id));
          const name = this.text(x + 6, y + 5, n.name, 11).setFontStyle("bold");
          const desc = this.text(x + 6, y + 22, n.desc, 10, COL.muted).setWordWrapWidth(cw - 12);
          const cost = this.text(x + cw - 5, y + 5, `${n.cost}`, 11).setOrigin(1, 0);
          this.classCells.push({ id: n.id, bg: cell, name, cost, n: n.cost });
          items.push(cell, name, desc, cost);
          if (n.tier > 1) items.push(this.add.rectangle(x + cw / 2, y - 8, 2, 8, COL.edge).setOrigin(0.5, 0));
        }
      });
      items.push(this.text(14, h - 22, `Rang 2 : atelier · rangs 3-4 : outil (2 points)${kind === "job2" || v.isSub(kind) ? " · secondaire : rangs 1-2 seulement" : ""}`, 10, COL.muted));
      this.classBox = this.add.container(0, 0, items).setDepth(78).setVisible(false).setSize(w, h);
    }
    this.fit(this.classBox);
    this.classBox.setVisible(true);
  }

  private refreshClassTree(v: Villager) {
    const box = this.classBox;
    if (!box) return;
    const title = box.list.find((o) => (o as Phaser.GameObjects.Text).getData?.("title")) as Text | undefined;
    const kind = this.classOf.split(":")[1] as "class" | "job" | "job2";
    const pts = v.specPoints(kind);
    const jb = kind === "job2" ? v.job2 : v.job;
    if (kind !== "class" && !jb) return;
    const label = kind === "class" ? `${CLASSES[v.cls].symbol} ${CLASSES[v.cls].name}` : `${JOBS[jb!].symbol} ${JOBS[jb!].name}`;
    title?.setText(`${label} — ${v.name} · ${pts} point${pts > 1 ? "s" : ""}${kind === "job2" || v.isSub(kind) ? " (secondaire)" : ""}`);
    for (const c of this.classCells) {
      const st = v.classNodeState(c.id);
      c.bg.setFillStyle(st === "owned" ? 0x2f5d2c : st === "available" ? 0x2a3a26 : 0x151c17, 1).setStrokeStyle(st === "available" ? 2 : 1, st === "available" ? COL.gold : COL.edge);
      c.name.setColor(st === "locked" ? COL.muted : COL.text);
      c.cost.setText(st === "owned" ? "✓" : `${c.n}`);
    }
  }

  private openTalents() {
    this.closeWindows(this.talents);
    this.fit(this.talents);
    this.talents.setVisible(true);
  }

  private refreshTalents(v: Villager) {
    this.talentTitle.setText(`Aptitudes de ${v.name}`);
    // Onglets des arbres de spécialité : nommés d'après la classe et le métier du personnage
    const lab = (k: "class" | "job") => v.specLabel(k).replace(/ niv\. \d+/, "");
    const subKind = v.mainKind === "class" ? "job" : "class";
    const subName = v.job2 ? v.subLabel().replace(/ niv\. \d+/, "") : lab(subKind);
    this.talentMainBtn.setText(`${lab(v.mainKind) || "Spécialité"} ›`);
    this.talentSubBtn.setText(subName ? `${subName} ›` : "— ›").setX(this.talentMainBtn.x + this.talentMainBtn.width + 6);
    const pts = v.skillPoints;
    this.talentPoints.setText(pts > 0 ? `${pts} point${pts > 1 ? "s" : ""} à dépenser` : "Aucun point").setColor(pts > 0 ? "#a8e39a" : COL.muted);
    SKILL_LIST.forEach((sk, i) => {
      const lvl = levelOf(v.xp[sk]);
      this.skillRows[i].lvl.setText(lvl >= MAX_LEVEL ? "niv. max" : `niv. ${lvl}`);
      this.skillRows[i].fill.setSize(170 * (levelProgress(v.xp[sk])), 6);
    });
    for (const c of this.perkCells) {
      const st = v.perkState(c.id);
      c.bg.setFillStyle(st === "owned" ? 0x2f5d2c : st === "available" ? 0x2a3a26 : 0x151c17, 1).setStrokeStyle(st === "available" ? 2 : 1, st === "available" ? COL.gold : COL.edge);
      c.name.setColor(st === "locked" ? COL.muted : COL.text);
      c.cost.setText(st === "owned" ? "✓" : `${PERKS[c.id].cost}`);
    }
  }

  // ---------- Messages ----------

  /** Journal des notifications (les 150 dernières, avec l'heure du jeu). */
  private log: { at: string; msg: string }[] = [];

  toast(msg: string) {
    // Un son selon le message
    const sfx: SfxId | null = /^(Il manque|Impossible|Pas de place|Pas assez|Personne du village|.*refuse)/.test(msg) ? "error"
      : /niveau \d+|débloqué|apprend |reprend connaissance/.test(msg) ? "levelup"
      : /^(Vendu|Acheté)|pièces récupérées|ont volé/.test(msg) ? "coins"
      : /Recherche lancée|Technologie découverte|grimoire/.test(msg) ? "book"
      : /^✝|est à terre/.test(msg) ? "hurt"
      : /🌕/.test(msg) ? "werewolf"
      : /Fabriqué|Forgé|Amélioration terminée|Meuble installé/.test(msg) ? "confirm" : null;
    if (sfx) Audio.play(this, sfx, 0.8);
    this.log.unshift({ at: this.colony?.clock.label().replace(/ \S+$/, "") ?? "", msg });
    if (this.log.length > 150) this.log.length = 150;
    if (this.logBox) this.openLog();
    this.toastText.setText(msg).setVisible(true).setAlpha(1);
    this.toastTimer?.remove();
    this.toastTimer = this.time.delayedCall(Math.max(3200, msg.length * 55), () => this.tweens.add({ targets: this.toastText, alpha: 0, duration: 400 }));
  }

  // ---------- Mise en page ----------

  private layout() {
    const { W, H } = this.view();
    this.night.resize(W, H);
    this.clockText.setPosition(W / 2, 8);
    let right = W - 8;
    for (const b of [...this.speedBtns].reverse()) {
      right -= b.width;
      b.setPosition(right, 8);
      right -= 3;
    }
    right -= 6 + this.gearBtn.width;
    this.gearBtn.setPosition(right, 8);
    right -= 3 + this.eyeBtn.width;
    this.eyeBtn.setPosition(right, 8);
    this.gearPanel.setPosition(Math.max(8, W - 8 - this.gearPanel.width), 42);

    const cy = H - 56;
    this.chipBg.setPosition(8, cy);
    this.chipFace.setPosition(8 + 24, cy + 24);
    this.chipName.setPosition(48, cy + 4);
    this.chipStatus.setPosition(48, cy + 21);
    this.chipBars.forEach((b, i) => {
      b.bg.setPosition(48 + i * 62, cy + 38);
      b.fill.setPosition(48 + i * 62, cy + 38);
    });
    this.team.forEach((t, i) => {
      t.bg.setPosition(8 + i * 38, cy - 40);
      t.face.setPosition(8 + i * 38 + 17, cy - 40 + 17);
    });
    this.allBtn?.setPosition(8 + this.team.length * 38 + 2, cy - 40 + 6).setVisible(this.hudVisible);

    this.followBtn.setPosition(W - 8 - this.followBtn.width, H - 8 - this.followBtn.height);
    this.zoomIn.setPosition(this.followBtn.x - 3 - this.zoomIn.width, this.followBtn.y);
    this.zoomOut.setPosition(this.zoomIn.x - 3 - this.zoomOut.width, this.followBtn.y);
    // Barre du bas : alignée sur le bas de l'écran (les boutons à légende sont plus hauts)
    const bottom = this.followBtn.y + this.followBtn.height;
    this.drawerBtn.setPosition(this.zoomOut.x - 8 - this.drawerBtn.width, bottom - this.drawerBtn.height);
    this.peopleBtn.setPosition(this.drawerBtn.x - 4 - this.peopleBtn.width, bottom - this.peopleBtn.height);
    this.villageBtn.setPosition(this.peopleBtn.x - 4 - this.villageBtn.width, bottom - this.villageBtn.height);
    this.buildBtn.setPosition(this.villageBtn.x - 4 - this.buildBtn.width, bottom - this.buildBtn.height);
    this.ordersText.setPosition(W - 10, this.buildBtn.y - 5);

    for (const m of this.modals) if (m.visible) this.fit(m);
    const psc = Math.min(1, (W - 16) / this.placeBar.width);
    this.placeBar.setScale(psc).setPosition((W - this.placeBar.width * psc) / 2, 44);
    this.toastText.setPosition(W / 2, 44);
    this.hint.setPosition(W / 2, H * 0.4);
  }

  // ---------- Rafraîchissement ----------

  private musicTimer = 0;

  update() {
    const c = this.colony;
    if (this.time.now > this.musicTimer) {
      this.musicTimer = this.time.now + 1000;
      Audio.updateMusic(this, c.clock.isNight());
    }
    const v = this.gs.sel;

    // Ressources
    let x = 14;
    const avail = c.available(); // stock + sacs des villageois
    ITEM_LIST.forEach((i, k) => {
      const carried = (avail[i] ?? 0) - c.stock.items[i];
      const show = this.hudVisible && (i === "wood" || i === "stone" || i === "food" || (avail[i] ?? 0) > 0);
      this.stockIcons[k].setVisible(show);
      this.stockTexts[k].setVisible(show);
      if (!show) return;
      this.stockIcons[k].setPosition(x + 8, 22);
      this.stockTexts[k].setText(carried > 0 ? `${c.stock.items[i]}+${carried}` : String(c.stock.items[i])).setPosition(x + 18, 13);
      x += 18 + this.stockTexts[k].width + 10;
    });
    this.capText.setText(`🪙${c.coins}  ${c.stock.total()}/${c.stock.cap()}`).setPosition(x, 15).setColor(c.stock.free() === 0 ? "#f08a7a" : COL.muted);
    this.sizePanel(this.stockBg.setPosition(8, 8), x + this.capText.width + 8 - 8, 30);
    this.clockText.setText(c.clock.label());
    const speed = this.gs.registry.get("speed") as number;
    this.speedBtns.forEach((b, i) => b.setBackgroundColor(SPEEDS[i].value === speed ? COL.btnOn : COL.btn));

    // Personnage sélectionné
    this.refreshTeam(c.villagers.filter((p) => p.recruited), v.id);
    this.chipFace.setTexture(v.dead ? "tomb" : v.texture);
    const pts = v.skillPoints;
    const extra = this.gs.selection.length - 1;
    this.chipName.setText(`${v.name} ${v.mainSymbol}${pts > 0 ? "  ★" : ""}${extra > 0 ? `  +${extra} dans le groupe` : ""}`);
    const status = v.status;
    this.chipStatus.setText(status.length > 30 ? `${status.slice(0, 29)}…` : status);
    const vals: [number, number][] = [[v.hunger / 100, HUNGRY / 100], [v.energy / 100, TIRED / 100], [v.health / v.maxHealth, 0.3]];
    vals.forEach(([r, low], i) => this.setBar(this.chipBars[i], r, r < low * 0.6 ? COL.bad : r < low ? COL.warn : COL.good));
    const n = v.orderCount;
    this.ordersText.setText(n > 0 ? `${n} ordre${n > 1 ? "s" : ""} en file` : "");
    this.villageBtn.setText("🏛").setCaption(`Village ${c.teamSize()}/${c.teamCap()}`);
    if (this.hudVisible) this.layoutRight();

    if (this.sheet.visible) this.refreshSheet(v);
    if (this.talents.visible) this.refreshTalents(v);
    if (this.classBox?.visible) {
      if (!this.classOf.startsWith(`${v.id}:`)) this.classBox.setVisible(false);
      else this.refreshClassTree(v);
    }
    if (this.village.visible) this.refreshVillage();
    if (this.npcPanel.visible && this.npcId !== null) {
      const npc = c.villagerById(this.npcId);
      if (!npc || npc.recruited) this.npcPanel.setVisible(false);
      else {
        const need = c.recruitThreshold(npc);
        this.npcTrustFill.setSize(180 * (npc.trust / 100), 8).setFillStyle(npc.trust >= need ? COL.good : COL.warn);
        this.npcTrustText.setText(`${npc.trust} % / ${need} %`);
        this.npcMark.setX(84 + 180 * (need / 100));
        const needs = c.needsOf(npc);
        const sat = Math.round(c.satisfaction(npc) * 100);
        this.npcNeeds.setText([`Ses besoins (${sat} % satisfaits)`, ...needs.map((n) => `${n.ok ? "✓" : "✗"} ${n.label}`)].join("\n"));
        this.npcHint.setText(`1 discussion par jour · Cadeau = 3 nourriture · Plus ses besoins sont remplis, plus il se laisse convaincre (recrutement dès ${need} %)`).setWordWrapWidth(510);
        const hostile = c.isHostile(npc);
        this.npcRecruit.setAlpha(npc.canRecruit && !hostile && c.teamSize() < c.teamCap() ? 1 : 0.45);
        this.npcChat.setAlpha(hostile ? 0.45 : 1);
        this.npcGift.setAlpha(hostile ? 0.45 : 1);
      }
    }
    // Une fenêtre est ouverte : les messages passent en bas pour ne pas cacher son titre
    const modalOpen = this.isModalOpen();
    this.toastText.setY(modalOpen ? this.view().H - 30 : this.placeBar.visible ? 92 : 44);

    this.drawNight();
  }

  /** Les boutons du bas à droite changent de largeur (texte du village) : on les recale. */
  private layoutRight() {
    // Barre du bas : alignée sur le bas de l'écran (les boutons à légende sont plus hauts)
    const bottom = this.followBtn.y + this.followBtn.height;
    this.drawerBtn.setPosition(this.zoomOut.x - 8 - this.drawerBtn.width, bottom - this.drawerBtn.height);
    this.peopleBtn.setPosition(this.drawerBtn.x - 4 - this.peopleBtn.width, bottom - this.peopleBtn.height);
    this.villageBtn.setPosition(this.peopleBtn.x - 4 - this.villageBtn.width, bottom - this.villageBtn.height);
    this.buildBtn.setPosition(this.villageBtn.x - 4 - this.buildBtn.width, bottom - this.buildBtn.height);
  }

  // ---------- Volet latéral : tous les menus, en icônes ----------

  private drawerBtn!: Btn;
  private peopleBtn!: Btn;
  private drawer: Box | null = null;

  private toggleDrawer() {
    if (this.drawer) {
      this.drawer.destroy();
      this.drawer = null;
      return;
    }
    this.closeWindows();
    const { W, H } = this.view();
    const w = 210;
    const entries: [string, string, () => void][] = [
      ["🔨", "Construire", () => this.openMenu()],
      ["🏛", "Village & technologies", () => this.openModal(this.village)],
      ["⚒", "Équipement & forge", () => this.openTools()],
      ["👑", "Conseil", () => this.openCouncil()],
      ["🤝", "Relations", () => this.openFactions()],
      ["🪙", "Commerce", () => this.openTradeList()],
      ["❔", "Inconnus rencontrés", () => this.openStrangers()],
      ["👥", "Villageois", () => this.openPeople()],
      ["📜", "Journal des messages", () => this.openLog()],
      ["👤", "Fiche du personnage", () => this.openModal(this.sheet)],
    ];
    const rowH = 36;
    const h = 12 + entries.length * rowH;
    const items: Phaser.GameObjects.GameObject[] = [this.panel(w, h, 0.97)];
    entries.forEach(([icon, label, fn], i) => {
      const y = 6 + i * rowH;
      const row = this.add.rectangle(6, y, w - 12, rowH - 4, COL.card, 1).setOrigin(0).setInteractive({ useHandCursor: true });
      this.onTap(row, () => {
        this.toggleDrawer();
        fn();
      });
      items.push(row, this.text(14, y + 6, icon, 16), this.text(46, y + 9, label, 12));
    });
    this.drawer = this.add.container(0, 0, items).setDepth(70).setSize(w, h);
    const sc = Math.min(1, (H - 60) / h);
    this.drawer.setScale(sc).setPosition(W - w * sc - 8, Math.max(44, H - 56 - h * sc));
  }

  /** Journal : historique des notifications du jeu (toucher un message en bas de l'écran l'ouvre aussi). */
  private logBox: Box | null = null;

  openLog() {
    const keepY = this.logBox?.y;
    this.closeWindows();
    this.logBox?.destroy();
    const w = 620;
    const rowH = 30;
    const shown = this.log.slice(0, 80);
    const h = 52 + Math.max(1, shown.length) * rowH + 8;
    const items: Phaser.GameObjects.GameObject[] = [this.panel(w, h, 0.98), this.text(14, 12, "📜 Journal", 16).setFontStyle("bold")];
    if (!shown.length) items.push(this.text(14, 50, "Aucun message pour l'instant.", 11, COL.muted));
    shown.forEach((e, i) => {
      const y = 44 + i * rowH;
      items.push(this.text(14, y, e.at, 9, COL.muted), this.text(14, y + 11, e.msg.replace(/\n/g, " · "), 11).setWordWrapWidth(w - 28).setMaxLines(1));
    });
    items.push(this.button("✕", () => {
      this.logBox?.destroy();
      this.logBox = null;
    }, 13, w - 36, 8));
    this.logBox = this.add.container(0, 0, items).setDepth(69).setSize(w, h);
    this.fit(this.logBox);
    if (keepY !== undefined && this.logBox.getData("scroll")) this.logBox.y = keepY;
  }

  // ---------- Commerce ----------

  private tradeBox: Box | null = null;

  /** Hameaux et villes connus : aller y commercer. */
  openTradeList() {
    this.closeWindows();
    this.tradeBox?.destroy();
    const c = this.colony;
    const known = c.hamlets.filter((h) => c.fog.isExplored(h));
    const w = 520;
    const rowH = 34;
    const h = 52 + Math.max(1, known.length) * rowH + 10;
    const items: Phaser.GameObjects.GameObject[] = [this.panel(w, h, 0.98), this.text(14, 12, `🪙 Commerce · ${c.coins} pièces`, 16).setFontStyle("bold")];
    if (!known.length) items.push(this.text(14, 50, "Aucun hameau ni ville découverts pour l'instant.", 11, COL.muted));
    known.forEach((hm, i) => {
      const y = 46 + i * rowH;
      const here = c.traderAt(hm);
      items.push(this.text(14, y + 2, `${hm.city ? "🏰" : "🏘"} ${hm.name}${hm.people ? ` · ${PEOPLES[hm.people].name}` : ""}`, 12).setFontStyle("bold"));
      items.push(this.text(14, y + 18, `${relationLabel(hm.rel ?? 0)}${here ? ` · ${here.name} est sur place` : " · personne sur place"}`, 10, COL.muted));
      items.push(this.button(here ? "Marché ›" : "Y aller", () => {
        if (here) return this.openTrade(hm);
        this.game.events.emit("move:to", { x: hm.x + 2, y: hm.y + 2 });
        this.tradeBox?.destroy();
        this.tradeBox = null;
        this.toast(`${this.gs.sel.name} part commercer à ${hm.name}`);
      }, 12, w - 110, y + 2));
    });
    items.push(this.button("✕", () => {
      this.tradeBox?.destroy();
      this.tradeBox = null;
    }, 13, w - 36, 8));
    this.tradeBox = this.add.container(0, 0, items).setDepth(68).setSize(w, h);
    this.fit(this.tradeBox);
  }

  /** Marché d'un hameau : acheter (à gauche) et vendre (à droite). */
  openTrade(hm: Hamlet) {
    const keepY = this.tradeBox?.y;
    this.closeWindows();
    this.tradeBox?.destroy();
    const c = this.colony;
    const m = c.market(hm);
    const rel = hm.rel ?? 0;
    const avail = c.available();
    const buyRows = [...(Object.entries(m.items) as [Item, number][]).filter(([, n]) => n > 0).map(([id, n]) => ({ id: id as Item | GearId, n, name: ITEMS[id].name, price: buyPrice(VALUE[id], rel) })),
      ...(Object.entries(m.gear) as [GearId, number][]).filter(([, n]) => n > 0).map(([id, n]) => ({ id: id as Item | GearId, n, name: gearInfo(id).name, price: buyPrice(GEAR_VALUE[id] ?? 30, rel) }))];
    const sellRows = ITEM_LIST.filter((i) => (avail[i] ?? 0) > 0).map((i) => ({ id: i, n: avail[i] ?? 0, name: ITEMS[i].name, price: sellPrice(VALUE[i], rel) }));
    const w = 640;
    const rowH = 30;
    const h = 70 + Math.max(buyRows.length, sellRows.length, 1) * rowH + 10;
    const items: Phaser.GameObjects.GameObject[] = [this.panel(w, h, 0.98), this.text(14, 10, `${hm.city ? "🏰" : "🏘"} Marché de ${hm.name}`, 16).setFontStyle("bold")];
    items.push(this.text(14, 34, `Tes pièces : 🪙${c.coins} · ${hm.name} : 🪙${m.coins} · ${relationLabel(rel)} (meilleurs prix entre amis) · renouvelé chaque jour`, 10, COL.muted).setWordWrapWidth(w - 60));
    items.push(this.text(14, 50, "Acheter", 12, COL.muted), this.text(330, 50, "Vendre (stock + sacs)", 12, COL.muted));
    const act = (id: Item | GearId, n: number) => {
      this.toast(c.trade(hm, id, n));
      this.openTrade(hm);
    };
    buyRows.forEach((r, i) => {
      const y = 68 + i * rowH;
      items.push(this.text(14, y + 4, `${r.name} ×${r.n} · ${r.price} 🪙`, 11, c.coins >= r.price ? COL.text : "#f08a7a").setWordWrapWidth(200).setMaxLines(1));
      items.push(this.button("+1", () => act(r.id, 1), 11, 222, y), this.button("+10", () => act(r.id, 10), 11, 262, y));
    });
    sellRows.forEach((r, i) => {
      const y = 68 + i * rowH;
      items.push(this.text(330, y + 4, `${r.name} ×${r.n} · ${r.price} 🪙`, 11).setWordWrapWidth(200).setMaxLines(1));
      items.push(this.button("−1", () => act(r.id, -1), 11, w - 106, y), this.button("−10", () => act(r.id, -10), 11, w - 64, y));
    });
    items.push(this.button("✕", () => {
      this.tradeBox?.destroy();
      this.tradeBox = null;
    }, 13, w - 36, 8));
    this.tradeBox = this.add.container(0, 0, items).setDepth(68).setSize(w, h);
    this.fit(this.tradeBox);
    if (keepY !== undefined && this.tradeBox.getData("scroll")) this.tradeBox.y = keepY;
  }

  /** Gestion des personnages : tous les villageois ; un toucher ouvre sa fiche. */
  private peopleBox: Box | null = null;

  openPeople() {
    this.closeWindows();
    this.peopleBox?.destroy();
    const c = this.colony;
    const team = c.villagers.filter((v) => v.recruited);
    const w = 560;
    const rowH = 44;
    const h = 52 + team.length * rowH + (c.graves.length ? 24 : 0) + 10;
    const items: Phaser.GameObjects.GameObject[] = [this.panel(w, h, 0.98), this.text(14, 12, `Villageois (${team.length}/${c.teamCap()})`, 16).setFontStyle("bold")];
    team.forEach((v, i) => {
      const y = 44 + i * rowH;
      const row = this.add.rectangle(8, y, w - 16, rowH - 4, v.down ? 0x5a2a22 : COL.card, 1).setOrigin(0).setInteractive({ useHandCursor: true });
      this.onTap(row, () => {
        this.peopleBox?.destroy();
        this.peopleBox = null;
        this.game.events.emit("select", v.id);
        this.openModal(this.sheet);
      });
      items.push(row, this.add.image(30, y + 20, v.texture).setScale(1.1));
      const spec = [v.specLabel(v.mainKind), v.subLabel()].filter(Boolean).join(" · ");
      items.push(this.text(54, y + 3, `${v.mainSymbol} ${v.name}  ·  ${occupationName(v.occupation)}`, 12).setFontStyle("bold"));
      items.push(this.text(54, y + 21, `${spec} · ${v.status}`, 10, COL.muted).setWordWrapWidth(w - 210).setMaxLines(1));
      // Jauges : santé, faim, énergie
      [[v.health / v.maxHealth, 0xe0604c], [v.hunger / 100, 0xe9c46a], [v.energy / 100, 0x6cb6ff]].forEach(([f, col], k) => {
        const bx = w - 140;
        const by = y + 8 + k * 9;
        items.push(this.add.rectangle(bx, by, 120, 5, 0x000000, 0.6).setOrigin(0), this.add.rectangle(bx, by, 120 * Phaser.Math.Clamp(f as number, 0, 1), 5, col as number).setOrigin(0));
      });
    });
    if (c.graves.length) items.push(this.text(14, h - 30, `✝ ${c.graves.map((g) => `${g.name} (jour ${g.day + 1})`).join(" · ")}`, 10, COL.muted).setWordWrapWidth(w - 28).setMaxLines(1));
    items.push(this.button("✕", () => {
      this.peopleBox?.destroy();
      this.peopleBox = null;
    }, 13, w - 36, 8));
    this.peopleBox = this.add.container(0, 0, items).setDepth(68).setSize(w, h);
    this.fit(this.peopleBox);
  }

  /** Inconnus déjà rencontrés : confiance, dernière position connue, aller lui parler. */
  private strangersBox: Box | null = null;

  openStrangers() {
    this.closeWindows();
    this.strangersBox?.destroy();
    const c = this.colony;
    const met = c.villagers.filter((v) => !v.recruited && !v.raider && v.met);
    const w = 520;
    const rowH = 34;
    const h = 52 + Math.max(1, met.length) * rowH + 10;
    const items: Phaser.GameObjects.GameObject[] = [this.panel(w, h, 0.98), this.text(14, 12, "Inconnus rencontrés", 16).setFontStyle("bold")];
    if (!met.length) items.push(this.text(14, 50, "Personne pour l'instant : explore, ou attends les visiteurs curieux.", 11, COL.muted));
    met.forEach((v, i) => {
      const y = 46 + i * rowH;
      const ham = c.hamlet(v.hamletId);
      const need = c.recruitThreshold(v);
      items.push(this.text(14, y + 2, `${v.mainSymbol} ${v.name}`, 12).setFontStyle("bold"));
      items.push(this.text(14, y + 18, `${ham ? ham.name : "Voyageur"} · confiance ${v.trust} / ${need} %${c.fog.isVisible(v.tile) ? " · en vue" : " · vu pour la dernière fois ici"}`, 10, COL.muted));
      items.push(this.button("🎯", () => {
        this.game.events.emit("cam:look", v.lastSeen ?? v.tile);
        this.strangersBox?.destroy();
        this.strangersBox = null;
      }, 13, w - 150, y));
      items.push(this.button("💬", () => {
        this.game.events.emit("npc:do", v.id, "chat");
        this.strangersBox?.destroy();
        this.strangersBox = null;
      }, 13, w - 104, y));
      items.push(this.button("ℹ", () => {
        this.strangersBox?.destroy();
        this.strangersBox = null;
        this.openNpc(v.id);
      }, 13, w - 58, y));
    });
    items.push(this.button("✕", () => {
      this.strangersBox?.destroy();
      this.strangersBox = null;
    }, 13, w - 36, 8));
    this.strangersBox = this.add.container(0, 0, items).setDepth(68).setSize(w, h);
    this.fit(this.strangersBox);
  }

  /** Voile de nuit, percé par la lumière des feux, des tours et des mages. */
  private drawNight() {
    const under = this.gs.viewZ === 1;
    const dark = under ? 1 : this.colony.clock.darkness();
    this.night.clear();
    if (dark <= 0) return;
    this.night.fill(under ? 0x05030a : 0x0a1230, under ? 0.72 : dark * 0.66);
    const cam = this.gs.cameras.main;
    // Sous terre : seules les torches des personnages et les entrées éclairent
    const sources = under
      ? [
          ...this.colony.villagers.filter((v) => v.recruited && !v.dead && v.z === 1).map((v) => ({ x: v.tile.x, y: v.tile.y, r: 4.2 })),
          ...this.colony.entrances().map((e) => ({ x: e.x, y: e.y, r: 2.2 })),
        ]
      : [
      ...this.colony.lights().map((b) => ({ x: b.x, y: b.y, r: BLUEPRINTS[b.type].light ?? 0 })),
      ...this.colony.mageLights().map((m) => ({ x: m.tile.x, y: m.tile.y, r: 3.5 })),
    ];
    for (const s of sources) {
      const z = cam.zoom / DPR; // l'interface est en pixels CSS
      const r = s.r * TILE * z;
      this.brush.setScale((r * 2) / 256);
      this.night.erase(this.brush, ((s.x + 0.5) * TILE - cam.worldView.x) * z, ((s.y + 0.5) * TILE - cam.worldView.y) * z);
    }
  }
}
