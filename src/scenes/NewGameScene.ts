import { DPR, MAP_SIZES, type MapSize } from "../config";
import Phaser from "phaser";
import { CLASS_LIST, CLASSES, type ClassId, EVOLUTIONS } from "../game/classes";
import { hasAffinity, JOB_LIST, type JobId, jobPair, JOBS } from "../game/jobs";
import { type PeopleId, PEOPLE_LIST, PEOPLES, peopleUnlocked, type ScenarioId, SCENARIO_LIST, SCENARIOS } from "../game/peoples";
import { SKINS } from "../game/appearance";
import { NAMES } from "../game/traits";

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const COL = { bg: 0x1f140c, card: 0x3a2617, on: 0x7a5a2e, edge: 0x8a6239, gold: 0xe9c46a, text: "#fbf3e2", muted: "#e2cba4" };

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
    if (a.kind === "job" && b.kind === "job") return jobPair(a.id, b.id);
    if (a.kind === b.kind) return false;
    const job = a.kind === "job" ? a.id : (b.id as JobId);
    const cls = a.kind === "class" ? a.id : (b.id as ClassId);
    return hasAffinity(job, cls);
  }

  private step = 1;
  private heroName = "Kael";
  private gender: "h" | "f" = "h";
  private skinIdx = 0;
  private race: PeopleId = "human";
  private scenario: ScenarioId = "pioneers";
  private companions: PeopleId[] = ["human", "human"];

  private button(x: number, y: number, label: string, onTap: () => void, size = 13, on = false) {
    const t = this.text(x, y, label, size).setBackgroundColor(on ? "#b8863e" : "#5a3a1f").setPadding(10, 6, 10, 6).setInteractive({ useHandCursor: true });
    t.on("pointerdown", onTap);
    return t;
  }

  private draw() {
    this.root?.destroy();
    const items: Phaser.GameObjects.GameObject[] = [];
    const titles = ["Le monde", "Ton chef", "Ton départ"];
    items.push(this.add.image(26, 26, SKINS[this.skinIdx] ? `char-${SKINS[this.skinIdx]}` : "villager").setScale(1.1));
    items.push(this.text(50, 10, "Nouvelle partie", 20).setFontStyle("bold"));
    items.push(this.text(52, 36, `Étape ${this.step} sur 3 · ${titles[this.step - 1]}`, 12, COL.muted));
    if (this.step === 1) this.drawWorld(items);
    else if (this.step === 2) this.drawChief(items);
    else this.drawStart(items);
    // Navigation
    if (this.step > 1) items.push(this.button(10, 318, "‹ Retour", () => { this.step--; this.draw(); }, 14));
    const next = this.step < 3 ? this.button(0, 314, "Suivant ›", () => { this.step++; this.draw(); }, 16, true) : this.button(0, 314, "Commencer ▶", () => this.start(), 16, true);
    next.setX(810 - next.width);
    items.push(next);
    this.root = this.add.container(0, 0, items);
    this.layout();
  }

  /** Étape 1 : graine, taille de la carte, évolution du monde. */
  private drawWorld(items: Phaser.GameObjects.GameObject[]) {
    items.push(this.text(10, 64, "Monde", 13, COL.muted), this.text(10, 86, `Monde n° ${this.seed}`, 13));
    items.push(this.button(190, 80, "Autre monde", () => { this.seed = Math.floor(Math.random() * 1e9); this.draw(); }, 12));
    items.push(this.text(10, 124, "Taille de la carte", 13, COL.muted));
    (Object.keys(MAP_SIZES) as MapSize[]).forEach((k, i) => {
      items.push(...this.chip(10 + i * 160, 144, 150, 40, MAP_SIZES[k].name, k === "large" ? "128×96, deux villes" : "80×60, une ville", k === this.mapSize, false, () => { this.mapSize = k; this.draw(); }));
    });
    items.push(this.text(10, 198, "Évolution du monde sans toi", 13, COL.muted));
    EVOLUTIONS.forEach((e, i) => {
      items.push(...this.chip(10 + i * 160, 218, 150, 30, e.name, "", e.value === this.evolution, false, () => { this.evolution = e.value; this.draw(); }));
    });
    items.push(this.text(10, 256, EVOLUTIONS.find((e) => e.value === this.evolution)!.desc, 11, COL.muted));
  }

  /** Étape 2 : nom, genre, apparence, peuple, spécialités. */
  private drawChief(items: Phaser.GameObjects.GameObject[]) {
    // Identité
    items.push(this.add.rectangle(10, 62, 76, 76, COL.card).setOrigin(0).setStrokeStyle(1, COL.edge));
    items.push(this.add.image(48, 100, SKINS[this.skinIdx] ? `char-${SKINS[this.skinIdx]}` : "villager").setScale(3));
    const name = this.text(96, 64, `✎ ${this.heroName}`, 16).setFontStyle("bold").setBackgroundColor("#140c06").setPadding(8, 4, 8, 4).setInteractive({ useHandCursor: true });
    name.on("pointerdown", () => {
      const n = window.prompt("Nom de ton chef", this.heroName);
      if (n && n.trim()) this.heroName = n.trim().slice(0, 16);
      this.draw();
    });
    items.push(name);
    items.push(this.button(96, 100, "Autre nom", () => {
      const pool = [...NAMES, "Kael", "Aria", "Elwen", "Torvin", "Maëlle", "Garrick"].filter((n) => n !== this.heroName);
      this.heroName = pool[Math.floor(Math.random() * pool.length)];
      this.draw();
    }, 11));
    items.push(this.button(190, 100, "Apparence ›", () => { this.skinIdx = (this.skinIdx + 1) % SKINS.length; this.draw(); }, 11));
    items.push(this.button(96, 134, "Homme", () => { this.gender = "h"; this.draw(); }, 11, this.gender === "h"));
    items.push(this.button(160, 134, "Femme", () => { this.gender = "f"; this.draw(); }, 11, this.gender === "f"));
    // Peuple
    items.push(this.text(10, 170, "Peuple", 13, COL.muted));
    PEOPLE_LIST.forEach((id, i) => {
      const unlocked = peopleUnlocked(id);
      items.push(...this.chip(10 + (i % 3) * 102, 190 + Math.floor(i / 3) * 36, 98, 30, `${PEOPLES[id].name.split(" ")[0]}${unlocked ? "" : " 🔒"}`, "", id === this.race, false, () => {
        if (!unlocked) return;
        this.race = id;
        this.draw();
      }));
    });
    const p = PEOPLES[this.race];
    items.push(this.text(10, 266, peopleUnlocked(this.race) ? p.desc : `${p.desc} (${p.locked?.how})`, 11, COL.muted).setWordWrapWidth(300));
    // Spécialités (principale + secondaire facultative)
    items.push(this.text(330, 64, "Spécialité principale", 13, COL.muted));
    const mains: Spec[] = [...CLASS_LIST.map((id) => ({ kind: "class" as const, id })), ...JOB_LIST.map((id) => ({ kind: "job" as const, id }))];
    mains.forEach((sp, i) => {
      const on = sp.kind === this.main.kind && sp.id === this.main.id;
      items.push(...this.chip(330 + (i % 4) * 120, 84 + Math.floor(i / 4) * 30, 116, 26, this.specName(sp), "", on, false, () => {
        this.main = sp;
        if (this.sub && (sp.kind === "class" ? this.sub.kind === "class" : this.sub.kind === "job" && this.sub.id === sp.id)) this.sub = null;
        this.draw();
      }));
    });
    items.push(this.text(330, 210, this.main.kind === "job" ? "Secondaire : une classe ou un 2ᵉ métier (★ = affinité)" : "Secondaire (facultative, ★ = affinité)", 13, COL.muted));
    // Secondaire : un métier pour un combattant ; une classe OU un second métier pour un civil
    const subs: (Spec | null)[] = [null, ...(this.main.kind === "class" ? JOB_LIST.map((id) => ({ kind: "job" as const, id })) : [...CLASS_LIST.map((id) => ({ kind: "class" as const, id })), ...JOB_LIST.filter((id) => id !== this.main.id).map((id) => ({ kind: "job" as const, id }))])];
    subs.forEach((sp, i) => {
      const on = sp === null ? this.sub === null : !!this.sub && this.sub.kind === sp.kind && this.sub.id === sp.id;
      items.push(...this.chip(330 + (i % 6) * 80, 230 + Math.floor(i / 6) * 26, 76, 22, sp ? this.specName(sp).replace(/^\S+ /, "") : "Aucune", "", on, !!sp && this.affine(this.main, sp), () => { this.sub = sp; this.draw(); }));
    });
  }

  /** Étape 3 : scénario de départ et peuple des compagnons. */
  private drawStart(items: Phaser.GameObjects.GameObject[]) {
    items.push(this.text(10, 64, "Comment commences-tu ?", 13, COL.muted));
    SCENARIO_LIST.forEach((id, i) => {
      const sc = SCENARIOS[id];
      items.push(...this.chip(10, 84 + i * 42, 260, 38, `${sc.name}  ${"★".repeat(sc.stars)}${"☆".repeat(3 - sc.stars)}`, "", id === this.scenario, false, () => {
        this.scenario = id;
        this.companions = Array.from({ length: SCENARIOS[id].companions }, (_, k) => this.companions[k] ?? "human");
        this.draw();
      }));
    });
    const sc = SCENARIOS[this.scenario];
    items.push(this.add.rectangle(286, 84, 524, 208, COL.card).setOrigin(0).setStrokeStyle(1, COL.edge));
    items.push(this.text(298, 92, sc.name, 16).setFontStyle("bold"));
    items.push(this.text(298, 116, `Difficulté : ${["facile", "normale", "difficile"][sc.stars - 1]} · ${sc.coins} pièces${sc.companions ? ` · ${sc.companions} compagnon${sc.companions > 1 ? "s" : ""}` : " · seul"}`, 11, "#e9c46a"));
    items.push(this.text(298, 138, sc.desc, 12).setWordWrapWidth(500));
    if (sc.companions) {
      items.push(this.text(298, 196, "Peuple de tes compagnons", 12, COL.muted));
      for (let k = 0; k < sc.companions; k++) {
        const cur = this.companions[k] ?? "human";
        items.push(this.text(298, 222 + k * 32, `Compagnon ${k + 1}`, 12));
        items.push(this.button(420, 216 + k * 32, `${PEOPLES[cur].name} ›`, () => {
          const list = PEOPLE_LIST.filter((id) => peopleUnlocked(id));
          this.companions[k] = list[(list.indexOf(cur) + 1) % list.length];
          this.draw();
        }, 12));
      }
    } else items.push(this.text(298, 196, "Tu pars seul : recrute des compagnons en chemin.", 12, COL.muted));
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
    const job2: JobId | null = this.main.kind === "job" && this.sub?.kind === "job" ? this.sub.id : null;
    this.scene.start("game", { fresh: true, seed: this.seed, opts: { evolution: this.evolution, mapSize: this.mapSize, heroClass: cls, heroJob: job, heroMain: this.main.kind, heroJob2: job2, heroName: this.heroName, heroGender: this.gender, heroSkin: SKINS[this.skinIdx], heroRace: this.race, scenario: this.scenario, companions: this.companions } });
  }
}
