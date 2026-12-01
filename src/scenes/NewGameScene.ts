import { DPR, MAP_SIZES, type MapSize } from "../config";
import Phaser from "phaser";
import { CLASS_LIST, CLASSES, type ClassId, EVOLUTIONS } from "../game/classes";
import { hasAffinity, JOB_LIST, type JobId, JOBS } from "../game/jobs";

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const COL = { bg: 0x142017, card: 0x1c2a21, on: 0x2f5d2c, edge: 0x34463a, gold: 0xe9c46a, text: "#f1ede2", muted: "#aab5a6" };

type Spec = { kind: "class"; id: ClassId } | { kind: "job"; id: JobId };

/** Écran de création : spécialité principale (classe OU métier), secondaire facultative, évolution du monde. */
export class NewGameScene extends Phaser.Scene {
  private main: Spec = { kind: "class", id: "warrior" };
  private sub: Spec | null = null;
  private evolution = 1;
  private mapSize: MapSize = "normal";
  private seed = Math.floor(Math.random() * 1e9);
  private root?: Phaser.GameObjects.Container;

  constructor() {
    super("newgame");
  }

  private text(x: number, y: number, s: string, size = 13, color = COL.text) {
    return this.add.text(x, y, s, { fontFamily: FONT, fontSize: `${size}px`, color, resolution: DPR });
  }

  private chip(x: number, y: number, w: number, h: number, title: string, sub: string, on: boolean, star: boolean, onTap: () => void) {
    const bg = this.add.rectangle(x, y, w, h, on ? COL.on : COL.card).setOrigin(0).setStrokeStyle(on ? 2 : 1, on ? COL.gold : COL.edge).setInteractive({ useHandCursor: true });
    bg.on("pointerdown", onTap);
    const items: Phaser.GameObjects.GameObject[] = [bg, this.text(x + 6, y + 4, `${title}${star ? " ★" : ""}`, 12).setFontStyle("bold")];
    if (sub) items.push(this.text(x + 6, y + 22, sub, 9, COL.muted).setWordWrapWidth(w - 10));
    return items;
  }

  /** Taille de l'écran en pixels CSS (la caméra est zoomée ×DPR). */
  private view() {
    return { W: this.scale.width / DPR, H: this.scale.height / DPR };
  }

  create() {
    this.cameras.main.setZoom(DPR).setOrigin(0, 0);
    this.cameras.main.setBackgroundColor(COL.bg);
    this.draw();
    this.scale.on("resize", this.layout, this);
    this.events.once("shutdown", () => this.scale.off("resize", this.layout, this));
  }

  private specName(s: Spec) {
    return s.kind === "class" ? `${CLASSES[s.id].symbol} ${CLASSES[s.id].name}` : `${JOBS[s.id].symbol} ${JOBS[s.id].name}`;
  }

  private affine(a: Spec, b: Spec) {
    if (a.kind === b.kind) return false;
    const job = a.kind === "job" ? a.id : (b.id as JobId);
    const cls = a.kind === "class" ? a.id : (b.id as ClassId);
    return hasAffinity(job, cls);
  }

  private draw() {
    this.root?.destroy();
    const W = 820;
    const items: Phaser.GameObjects.GameObject[] = [];
    items.push(this.add.image(26, 26, "villager").setScale(1.1));
    items.push(this.text(50, 12, "Nouvelle partie", 20).setFontStyle("bold"));
    items.push(this.text(52, 38, "Une spécialité principale (classe ou métier), et si tu veux une secondaire de l'autre type", 11, COL.muted));

    // Spécialité principale : 4 classes + 10 métiers
    items.push(this.text(10, 60, "Spécialité principale", 13, COL.muted));
    const mains: Spec[] = [...CLASS_LIST.map((id) => ({ kind: "class" as const, id })), ...JOB_LIST.map((id) => ({ kind: "job" as const, id }))];
    mains.forEach((sp, i) => {
      const x = 10 + (i % 7) * 115;
      const y = 80 + Math.floor(i / 7) * 52;
      const on = sp.kind === this.main.kind && sp.id === this.main.id;
      const desc = sp.kind === "class" ? CLASSES[sp.id].desc : JOBS[sp.id].desc;
      items.push(...this.chip(x, y, 110, 46, this.specName(sp), desc, on, false, () => {
        this.main = sp;
        if (this.sub && this.sub.kind === sp.kind) this.sub = null;
        this.draw();
      }));
    });

    // Secondaire : l'autre type
    items.push(this.text(10, 190, "Spécialité secondaire (facultative, progresse moins vite ; ★ = affinité)", 13, COL.muted));
    const subs: (Spec | null)[] = [null, ...(this.main.kind === "class" ? JOB_LIST.map((id) => ({ kind: "job" as const, id })) : CLASS_LIST.map((id) => ({ kind: "class" as const, id })))];
    subs.forEach((sp, i) => {
      const x = 10 + (i % 6) * 134;
      const y = 210 + Math.floor(i / 6) * 32;
      const on = sp === null ? this.sub === null : !!this.sub && this.sub.id === sp.id;
      items.push(...this.chip(x, y, 128, 28, sp ? this.specName(sp) : "Aucune", "", on, !!sp && this.affine(this.main, sp), () => {
        this.sub = sp;
        this.draw();
      }));
    });

    // Évolution du monde
    const ey = 282;
    items.push(this.text(10, ey, "Évolution du monde sans toi", 13, COL.muted));
    EVOLUTIONS.forEach((e, i) => {
      items.push(...this.chip(10 + i * 112, ey + 20, 106, 28, e.name, "", e.value === this.evolution, false, () => {
        this.evolution = e.value;
        this.draw();
      }));
    });
    items.push(this.text(10, ey + 56, EVOLUTIONS.find((e) => e.value === this.evolution)!.desc, 11, COL.muted));
    items.push(this.text(470, ey + 26, `Monde n° ${this.seed}`, 12, COL.muted));
    (Object.keys(MAP_SIZES) as MapSize[]).forEach((k, i) => {
      items.push(...this.chip(600 + i * 76, ey + 4, 70, 24, MAP_SIZES[k].name, "", k === this.mapSize, false, () => {
        this.mapSize = k;
        this.draw();
      }));
    });
    const other = this.text(470, ey + 50, "Autre monde", 12).setBackgroundColor("#243329").setPadding(10, 6, 10, 6).setInteractive({ useHandCursor: true });
    other.on("pointerdown", () => {
      this.seed = Math.floor(Math.random() * 1e9);
      this.draw();
    });
    const start = this.text(W - 10, ey + 44, "Commencer ▶", 16).setOrigin(1, 0).setBackgroundColor("#3f7f3a").setPadding(12, 8, 12, 8).setInteractive({ useHandCursor: true });
    start.on("pointerdown", () => this.start());
    items.push(other, start);
    this.root = this.add.container(0, 0, items);
    this.layout();
  }

  private layout() {
    if (!this.root) return;
    const W = 820;
    const H = 360;
    const sc = Math.min(1.4, (this.view().W - 16) / W, (this.view().H - 16) / H);
    this.root.setScale(sc).setPosition((this.view().W - W * sc) / 2, (this.view().H - H * sc) / 2);
  }

  private start() {
    const cls: ClassId = this.main.kind === "class" ? this.main.id : this.sub?.kind === "class" ? this.sub.id : "commoner";
    const job: JobId | null = this.main.kind === "job" ? this.main.id : this.sub?.kind === "job" ? this.sub.id : null;
    this.scene.start("game", { fresh: true, seed: this.seed, opts: { evolution: this.evolution, mapSize: this.mapSize, heroClass: cls, heroJob: job, heroMain: this.main.kind } });
  }
}
