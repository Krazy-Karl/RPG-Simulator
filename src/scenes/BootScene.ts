import Phaser from "phaser";
import dungeonUrl from "../assets/kenney/tiny-dungeon.png";
import townUrl from "../assets/kenney/tiny-town.png";
import uiPanel from "../assets/kenney/ui/panel_brown.png";
import uiInset from "../assets/kenney/ui/panelInset_brown.png";
import uiBtn from "../assets/kenney/ui/buttonLong_brown.png";
import uiBtnDown from "../assets/kenney/ui/buttonLong_brown_pressed.png";
import uiBtnOn from "../assets/kenney/ui/buttonLong_beige.png";
import uiBtnOnDown from "../assets/kenney/ui/buttonLong_beige_pressed.png";
import uiBtnGrey from "../assets/kenney/ui/buttonLong_grey.png";
import uiBtnGreyDown from "../assets/kenney/ui/buttonLong_grey_pressed.png";
import { TILE } from "../config";
import { loadAudio } from "./audio";
import { HERO_SKIN, SKINS } from "../game/appearance";
import { WORKSHOP_COLORS, WORKSHOPS } from "../game/buildings";


/**
 * Graphismes : packs Kenney « Tiny Town » et « Tiny Dungeon » (CC0, kenney.nl), tuiles 16 px affichées en 32 px.
 * L'eau, le feu de camp et la lumière n'existent pas dans ces packs : ils sont dessinés en code dans le même style.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super("boot");
  }

  preload() {
    this.load.image("sheet-town", townUrl);
    this.load.image("sheet-dungeon", dungeonUrl);
    // Interface : pack Kenney « UI Pack : RPG Extension » (CC0)
    this.load.image("ui-panel", uiPanel);
    this.load.image("ui-inset", uiInset);
    this.load.image("ui-btn", uiBtn);
    this.load.image("ui-btn-down", uiBtnDown);
    this.load.image("ui-btn-on", uiBtnOn);
    this.load.image("ui-btn-on-down", uiBtnOnDown);
    this.load.image("ui-btn-grey", uiBtnGrey);
    this.load.image("ui-btn-grey-down", uiBtnGreyDown);
    loadAudio(this);
  }

  create() {
    // L'interface n'est pas du pixel art : lissage pour ces textures-là
    this.makeDarkPanel();
    for (const k of ["ui-panel", "ui-panel-dark", "ui-inset", "ui-btn", "ui-btn-down", "ui-btn-on", "ui-btn-on-down", "ui-btn-grey", "ui-btn-grey-down"]) this.textures.get(k).setFilter(Phaser.Textures.FilterMode.LINEAR);
    this.makeTiles();
    this.makeLight();
    this.makeObjects();
    this.makeBuildings();
    this.makeIcons();
    // Partie en cours → on reprend ; sinon écran de création (sauf ?seed= dans l'adresse)
    let hasSave = false;
    try {
      hasSave = !!localStorage.getItem("rpg-simulator-save-v1");
    } catch {
      /* stockage indisponible */
    }
    const urlSeed = new URLSearchParams(location.search).get("seed");
    this.scene.start(hasSave || urlSeed ? "game" : "newgame");
  }

  /**
   * Crée une texture à partir de tuiles d'une planche (grille 12 colonnes de 16 px), agrandies ×2.
   * `rows` : indices des tuiles, ligne par ligne (-1 = vide). `size` : taille d'une case en sortie.
   */
  private fromSheet(key: string, sheet: "town" | "dungeon", rows: number[][], size = TILE, extra?: (ctx: CanvasRenderingContext2D, s: number) => void) {
    const tex = this.textures.createCanvas(key, rows[0].length * size, rows.length * size)!;
    const ctx = tex.getContext();
    ctx.imageSmoothingEnabled = false;
    const img = this.textures.get(`sheet-${sheet}`).getSourceImage() as CanvasImageSource;
    rows.forEach((row, r) =>
      row.forEach((f, c) => {
        if (f >= 0) ctx.drawImage(img, (f % 12) * 16, Math.floor(f / 12) * 16, 16, 16, c * size, r * size, size, size);
      }),
    );
    extra?.(ctx, size / 16);
    tex.refresh();
  }

  /**
   * Tuiles de terrain : 0-2 herbe (unie, touffue, fleurie), 3 sable, 4 eau, 5 rocaille, 6 montagne,
   * 7-9 herbe de plateau, 10 rocaille de plateau (versions plus claires).
   */
  private makeTiles() {
    this.fromSheet("tiles", "town", [[0, 1, 2, 40, -1, 43, -1, 0, 1, 2, 43, -1, -1]], TILE, (ctx, k) => {
      // Sous-sol : sol de grotte (11) et paroi rocheuse (12)
      const f = 11 * TILE;
      ctx.fillStyle = "#4a4048";
      ctx.fillRect(f, 0, TILE, TILE);
      ctx.fillStyle = "#574c55";
      for (const [x, y, w] of [[2, 3, 3], [10, 6, 3], [5, 11, 2], [12, 13, 2], [7, 1, 2]]) ctx.fillRect(f + x * k, y * k, w * k, k);
      ctx.fillStyle = "#3b333a";
      for (const [x, y, w] of [[1, 9, 2], [9, 2, 2], [13, 9, 2], [4, 14, 3]]) ctx.fillRect(f + x * k, y * k, w * k, k);
      const r = 12 * TILE;
      ctx.fillStyle = "#2a2329";
      ctx.fillRect(r, 0, TILE, TILE);
      ctx.fillStyle = "#3a3139";
      for (const [x, y, w] of [[1, 2, 5], [8, 4, 6], [2, 9, 4], [10, 11, 5], [4, 14, 6]]) ctx.fillRect(r + x * k, y * k, w * k, k);
      ctx.fillStyle = "#1c171b";
      for (const [x, y, w] of [[6, 7, 4], [1, 12, 3], [12, 1, 3]]) ctx.fillRect(r + x * k, y * k, w * k, k);
      // Plateau : même herbe, éclaircie
      ctx.fillStyle = "rgba(255,255,230,0.16)";
      ctx.fillRect(7 * TILE, 0, 4 * TILE, TILE);
      // Montagne : roche pleine (pixel art)
      const m = 6 * TILE;
      ctx.fillStyle = "#6f7784";
      ctx.fillRect(m, 0, TILE, TILE);
      ctx.fillStyle = "#8b94a1";
      for (const [x, y, w] of [[1, 1, 6], [9, 3, 5], [3, 8, 4], [11, 10, 4], [2, 13, 5]]) ctx.fillRect(m + x * k, y * k, w * k, k);
      ctx.fillStyle = "#535a66";
      for (const [x, y, w] of [[6, 5, 4], [1, 6, 2], [8, 12, 5], [13, 6, 2], [4, 15, 6]]) ctx.fillRect(m + x * k, y * k, w * k, k);
      // Eau (absente du pack) : dessinée en pixel art, même palette
      const x0 = 4 * TILE;
      ctx.fillStyle = "#4f8fd8";
      ctx.fillRect(x0, 0, TILE, TILE);
      ctx.fillStyle = "#7fb4ee";
      for (const [x, y, w] of [[2, 3, 4], [9, 9, 4], [3, 12, 3], [11, 2, 3]]) ctx.fillRect(x0 + x * k, y * k, w * k, k);
      ctx.fillStyle = "#3f78c0";
      for (const [x, y, w] of [[6, 6, 3], [1, 8, 2], [12, 13, 3]]) ctx.fillRect(x0 + x * k, y * k, w * k, k);
    });
  }

  /** Panneau sombre encadré de bois : le cadre du panneau Kenney, l'intérieur assombri (plus reposant pour les yeux). */
  private makeDarkPanel() {
    const src = this.textures.get("ui-panel").getSourceImage() as HTMLImageElement;
    const tex = this.textures.createCanvas("ui-panel-dark", src.width, src.height)!;
    const ctx = tex.getContext();
    ctx.drawImage(src, 0, 0);
    const b = 7; // épaisseur du cadre
    ctx.fillStyle = "rgba(28, 20, 15, 0.94)";
    ctx.beginPath();
    ctx.roundRect(b, b, src.width - 2 * b, src.height - 2 * b, 4);
    ctx.fill();
    // fin liseré doré à l'intérieur du cadre
    ctx.strokeStyle = "rgba(233, 196, 106, 0.35)";
    ctx.lineWidth = 1;
    ctx.strokeRect(b + 0.5, b + 0.5, src.width - 2 * b - 1, src.height - 2 * b - 1);
    tex.refresh();
  }

  /** Halo de lumière (dégradé radial) utilisé pour éclairer la nuit. */
  private makeLight() {
    const s = 256;
    const tex = this.textures.createCanvas("light", s, s)!;
    const ctx = tex.getContext();
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.55, "rgba(255,255,255,0.75)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    tex.refresh();
  }

  private tex(key: string, w: number, h: number, draw: (g: Phaser.GameObjects.Graphics) => void) {
    const g = this.make.graphics({ x: 0, y: 0 }, false);
    draw(g);
    g.generateTexture(key, w, h);
    g.destroy();
  }

  /** Dessin en pixel art 16×16 (une lettre = une couleur), agrandi à 32 px. */
  private pixelArt(key: string, rows: string[], col: Record<string, string>, alpha = 1, size = TILE) {
    const tex = this.textures.createCanvas(key, size, size)!;
    const ctx = tex.getContext();
    const k = size / 16;
    ctx.globalAlpha = alpha;
    rows.forEach((row, y) =>
      [...row].forEach((c, x) => {
        if (!col[c]) return;
        ctx.fillStyle = col[c];
        ctx.fillRect(x * k, y * k, k, k);
      }),
    );
    tex.refresh();
  }

  /** Rocher en pixel art 16×16 (le pack n'en a pas), contour sombre comme les tuiles Kenney. */
  private pixelRock(key: string, size: number, specks?: { H: string; s: string }) {
    const rows = [
      "................",
      "................",
      "................",
      ".....oooooo.....",
      "....oHHhhhhoo...",
      "...oHHhhhhhhho..",
      "..oHhhhhhhhhhho.",
      "..ohhhhhhhhhsso.",
      ".oohhhhhhhhssso.",
      ".ohhhhhhhhsssso.",
      ".ohhhhhhhsssssoo",
      ".osssssssssssso.",
      "..oossssssssoo..",
      "....oooooooo....",
      "................",
      "................",
    ];
    const col: Record<string, string> = { o: "#3e2d3c", H: "#c3cbd4", h: "#939daa", s: "#6c7582" };
    const veins = specks ? [[6, 5, "H"], [9, 7, "H"], [5, 9, "s"], [10, 10, "H"], [7, 11, "s"], [12, 8, "s"]] as [number, number, string][] : [];
    const tex = this.textures.createCanvas(key, size, size)!;
    const ctx = tex.getContext();
    const k = size / 16;
    rows.forEach((row, y) =>
      [...row].forEach((c, x) => {
        if (!col[c]) return;
        ctx.fillStyle = col[c];
        ctx.fillRect(x * k, y * k, k, k);
      }),
    );
    // Filons (fer, or) : éclats colorés dans la roche
    for (const [x, y, c] of veins) {
      ctx.fillStyle = specks![c as "H" | "s"];
      ctx.fillRect(x * k, y * k, 2 * k, k);
    }
    tex.refresh();
  }

  private makeObjects() {
    // Arbres : grand sapin (2 tuiles empilées), petit sapin, et leurs versions d'automne
    const green = [[[4], [16]], [[28]], [[4], [16]]];
    const autumn = [[[3], [15]], [[27]], [[3], [15]]];
    green.forEach((rows, i) => this.fromSheet(`tree${i}`, "town", rows));
    autumn.forEach((rows, i) => this.fromSheet(`treeA${i}`, "town", rows));
    this.pixelRock("rock", TILE);
    this.fromSheet("bush-empty", "town", [[5]]);
    this.fromSheet("bush", "town", [[5]], TILE, (ctx, k) => {
      // Baies rouges ajoutées sur le buisson
      for (const [x, y] of [[4, 5], [9, 4], [11, 9], [6, 10], [8, 7]]) {
        ctx.fillStyle = "#3b1a2a";
        ctx.fillRect(x * k, y * k, 2 * k, 2 * k);
        ctx.fillStyle = "#e0373f";
        ctx.fillRect(x * k, y * k, 2 * k - k / 2, 2 * k - k / 2);
      }
    });
    for (const f of SKINS) this.fromSheet(`char-${f}`, "dungeon", [[f]]);
    this.fromSheet("villager", "dungeon", [[HERO_SKIN]]);
    this.pixelArt("werewolf", [
      "................", "....o.o.........", "...oGoGo........", "...oGGGGo.......", "...oGRGRo.......", "...oGGWWo.......", "..ooGGGGoo......", ".oGGGGGGGGo.....", "oGGoGGGGoGGo....", "oGo.GLLLG.oGo...", "oWo.GLLLG..oWo..", "....GGGGG.......", "...oGGoGGo......", "...oGo.oGo......", "...oWo.oWo......", "................"
    ], { o: "#1d1418", G: "#5b4a52", L: "#8a7680", R: "#ff3b2f", W: "#e8e0d0" });
    this.pixelArt("wisp", [
      "................", "................", ".......o........", "......oCo.......", ".....oCcCo......", "....oCcWcCo.....", "....oCWWWCo.....", "....oCcWcCo.....", ".....oCcCo......", "......oCo.......", ".....o.C.o......", "......o.o.......", ".......o........", "................", "................", "................"
    ], { o: "#2a5a6a", C: "#7fe8ff", c: "#c8f8ff", W: "#ffffff" });
    this.pixelArt("troll", [
      "....oooooo......", "...oGGGGGGo.....", "..oGGRGGRGGo....", "..oGGGGGGGGo....", "..oGGoWWoGGo....", ".ooGGGGGGGGoo...", "oGGGGGGGGGGGGo..", "oGGoGGGGGGoGGo..", "oGo.oGGGGo.oGo..", "oBo.oGGGGo.oBo..", "....oGGGGo......", "...oGGooGGo.....", "...oGGo.oGGo....", "...oGo...oGo....", "..oBBo...oBBo...", "................"
    ], { o: "#1e2a1a", G: "#6b8a4a", R: "#e8d040", W: "#f0f0e0", B: "#4a3a2a" });
    this.pixelArt("site-ruin", [
      "................", "..oo.......oo...", ".oSSo.....oSSo..", ".oSso.....oSso..", ".oSSo.ooo.oSSo..", ".oSso.oSo.oSso..", ".oSSo.oso.oSSo..", ".oSso.oSo.oSso..", ".oSSooSSSooSSo..", ".oSSSSSSSSSSSo..", "..ooooooooooo...", ".gg.......gg.g..", "................", "................", "................", "................"
    ], { o: "#3e2d3c", S: "#b9b0a0", s: "#8a8070", g: "#5a8a3a" });
    this.pixelArt("site-shrine", [
      "................", "......oo........", ".....oYYo.......", "....oYWWYo......", ".....oYYo.......", "..oooooooooo....", "..oSSSSSSSSo....", "...oSsSSsSo.....", "...oSSSSSSo.....", "...oSsSSsSo.....", "..oSSSSSSSSo....", "..oooooooooo....", "................", "................", "................", "................"
    ], { o: "#3e2d3c", S: "#d8d0c0", s: "#a09888", Y: "#7fe8ff", W: "#ffffff" });
    this.pixelArt("site-stones", [
      "................", "................", "..oo..oo..oo....", ".oSSooSSooSSo...", ".oSsooSsooSso...", ".oSSo.oo.oSSo...", ".oSso....oSso...", "..oo..MM..oo....", "......MM........", "..oo......oo....", ".oSSo....oSSo...", ".oSso....oSso...", "..oo..oo..oo....", ".....oSSo.......", "......oo........", "................"
    ], { o: "#3e2d3c", S: "#9aa0a8", s: "#6a7078", M: "#c9a2ff" });
    this.pixelArt("wolf", [
      "................",
      "................",
      "............o.o.",
      "...........oGoGo",
      "..........oGGGGo",
      "..o......oGGGRGo",
      ".oGo.....oGGGGGWo",
      "..oGooooooGGGGoo.",
      "...oGGGGGGGGGGo..",
      "...oGGLLLLLLGGo..",
      "...oGGGGGGGGGo...",
      "...oGo.oGo.oGo...",
      "...oGo.oGo.oGo...",
      "...oo..oo..oo....",
      "................",
      "................",
    ], { o: "#3e2d3c", G: "#7d828c", L: "#b9bdc4", R: "#e84a3c", W: "#e8e4dc" });
    this.fromSheet("spider", "dungeon", [[122]]);
    this.pixelArt("deer", [
      "................",
      "...........o.o..",
      "..........oBoBo.",
      "...........oBo..",
      "..........oBBBo.",
      "..........oBBkBo",
      ".oo.......oBBBBo",
      "oBBoooooooBBBoo.",
      ".oBBBBBBBBBBBo..",
      "..oBBWWWWWWBBo..",
      "..oBBBBBBBBBo...",
      "..oBo.oBo.oBo...",
      "..oBo.oBo.oBo...",
      "..oo..oo..oo....",
      "................",
      "................",
    ], { o: "#3e2d3c", B: "#a0663a", W: "#e8d2b0", k: "#1c1418" });
    const cave = { o: "#3e2d3c", R: "#6f7784", r: "#535a66", D: "#120d11", d: "#2a2028" };
    this.pixelArt("cave", [
      "................",
      "....oooooooo....",
      "...oRRRRRRRRo...",
      "..oRRrrrrrrRRo..",
      "..oRrddddddrRo..",
      ".oRrdDDDDDDdrRo.",
      ".oRrdDDDDDDdrRo.",
      ".oRrdDDDDDDdrRo.",
      ".oRrdDDDDDDdrRo.",
      ".oRrdDDDDDDdrRo.",
      ".oRrdDDDDDDdrRo.",
      ".oRrdDDDDDDdrRo.",
      ".oRrdDDDDDDdrRo.",
      ".oooooooooooooo.",
      "................",
      "................",
    ], cave);
    this.pixelArt("b-mine", [
      "................",
      ".oooooooooooooo.",
      ".oWWWWWWWWWWWWo.",
      ".oooooooooooooo.",
      "..oWo......oWo..",
      "..oWoDDDDDDoWo..",
      "..oWoDDDDDDoWo..",
      "..oWoDDDDDDoWo..",
      "..oWoDDyDDDoWo..",
      "..oWoDDyDDDoWo..",
      "..oWoDyyyDDoWo..",
      "..oWoDDDDDDoWo..",
      "..oWoDDDDDDoWo..",
      ".ooooooooooooooo",
      "................",
      "................",
    ], { o: "#3e2d3c", W: "#9b6b3d", D: "#120d11", y: "#c9a77c" });
    this.pixelArt("ladder", [
      "................",
      "...oo......oo...",
      "...oWo....oWo...",
      "...oWooooooWo...",
      "...oWWWWWWWWo...",
      "...oWooooooWo...",
      "...oWo....oWo...",
      "...oWooooooWo...",
      "...oWWWWWWWWo...",
      "...oWooooooWo...",
      "...oWo....oWo...",
      "...oWooooooWo...",
      "...oWWWWWWWWo...",
      "...oWooooooWo...",
      "...oo......oo...",
      "................",
    ], { o: "#3e2d3c", W: "#c9a77c" });
    this.pixelRock("ore-iron", TILE, { H: "#d9a27a", s: "#8a4f2e" });
    this.pixelRock("ore-gold", TILE, { H: "#ffe27a", s: "#c9921c" });
    this.pixelArt("ramp", [
      "................",
      ".oooooooooooooo.",
      ".oHHHHHHHHHHHHo.",
      ".osssssssssssso.",
      ".oooooooooooooo.",
      ".oHHHHHHHHHHHHo.",
      ".osssssssssssso.",
      ".oooooooooooooo.",
      ".oHHHHHHHHHHHHo.",
      ".osssssssssssso.",
      ".oooooooooooooo.",
      ".oHHHHHHHHHHHHo.",
      ".osssssssssssso.",
      ".oooooooooooooo.",
      "................",
      "................",
    ], { o: "#5a4636", H: "#c9a77c", s: "#9c7a55" }, 0.85);
    this.fromSheet("tomb", "dungeon", [[65]]);
    // Tanière (pixel art) : butte de terre, entrée sombre, ossements
    this.tex("den", 32, 32, (g) => {
      g.fillStyle(0x3e2d3c).fillEllipse(16, 21, 30, 20);
      g.fillStyle(0x7a5a3a).fillEllipse(16, 20, 27, 17);
      g.fillStyle(0x93704a).fillEllipse(12, 15, 12, 6);
      g.fillStyle(0x1a1214).fillEllipse(16, 23, 12, 9);
      g.fillStyle(0xe8e0cc).fillRect(4, 26, 6, 2).fillRect(23, 27, 6, 2).fillRect(26, 25, 2, 2);
      g.fillStyle(0xff3b30).fillRect(13, 22, 2, 1).fillRect(18, 22, 2, 1);
    });
  }

  private makeBuildings() {
    this.fromSheet("b-stock", "dungeon", [[89]]);
    // Cabane 2×2 : toit rouge sur deux rangées, puis mur de bois avec porte
    this.fromSheet("b-hut", "town", [[52, 54], [64, 66], [73, 86]]);
    // Hôtel de ville 3×2 : grand toit d'ardoise, murs de pierre, porte
    this.fromSheet("b-hall", "town", [[48, 49, 50], [60, 61, 62], [76, 90, 79]], TILE, (ctx, k) => {
      // Bannière dorée au-dessus de la porte
      ctx.fillStyle = "#3e2d3c";
      ctx.fillRect(46 * k, 62 * k, 4 * k, 9 * k);
      ctx.fillStyle = "#e9c46a";
      ctx.fillRect(47 * k, 63 * k, 2 * k, 7 * k);
    });
    this.fromSheet("b-stonehouse", "town", [[48, 50], [60, 62], [77, 89]]);
    // Étages : une rangée de fenêtres par étage, entre le toit et le rez-de-chaussée
    for (const n of [2, 3]) {
      const up = (row: number[]) => Array.from({ length: n - 1 }, () => row);
      this.fromSheet(`b-hut-f${n}`, "town", [[52, 54], [64, 66], ...up([84, 84]), [73, 86]]);
      this.fromSheet(`b-stonehouse-f${n}`, "town", [[48, 50], [60, 62], ...up([88, 88]), [77, 89]]);
    }
    this.fromSheet("b-hall-f2", "town", [[48, 49, 50], [60, 61, 62], [88, 77, 88], [76, 90, 79]], TILE, (ctx, k) => {
      ctx.fillStyle = "#3e2d3c";
      ctx.fillRect(46 * k, 78 * k, 4 * k, 9 * k);
      ctx.fillStyle = "#e9c46a";
      ctx.fillRect(47 * k, 79 * k, 2 * k, 7 * k);
    });
    this.fromSheet("b-stock-f2", "dungeon", [[89], [89]]);
    // Ateliers : maison de bois à toit rouge, bannière à la couleur de la spécialité et son initiale
    for (const ws of WORKSHOPS) {
      const initial = { sawmill: "B", quarry: "M", herbalist: "C", carpentry: "B", barn: "F", lodge: "C", kitchen: "C", forge: "F", library: "É", grove: "D", barracks: "G", archery: "R", arcane: "M", chapel: "C" }[ws];
      this.fromSheet(`b-ws-${ws}`, "town", [[52, 54], [64, 66], [73, 86]], TILE, (ctx, k) => {
        ctx.fillStyle = "#3e2d3c";
        ctx.fillRect(6 * k, 33 * k, 12 * k, 14 * k);
        ctx.fillStyle = WORKSHOP_COLORS[ws];
        ctx.fillRect(7 * k, 34 * k, 10 * k, 12 * k);
        ctx.fillStyle = "#ffffff";
        ctx.font = `bold ${9 * k}px sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText(initial, 12 * k, 43 * k);
      });
    }
    // Grande maison 3×2 et manoir 3×3 (+ version à 2 étages)
    this.fromSheet("b-longhouse", "town", [[52, 53, 54], [64, 65, 66], [73, 86, 73]]);
    this.fromSheet("b-longhouse-f2", "town", [[52, 53, 54], [64, 65, 66], [84, 84, 84], [73, 86, 73]]);
    this.fromSheet("b-manor", "town", [[48, 49, 50], [60, 61, 62], [88, 77, 88], [77, 90, 77]]);
    this.fromSheet("b-manor-f2", "town", [[48, 49, 50], [60, 61, 62], [88, 88, 88], [88, 77, 88], [77, 90, 77]]);
    // Meubles (intérieurs)
    this.fromSheet("f-chest", "dungeon", [[89]]);
    this.fromSheet("f-table", "dungeon", [[72]]);
    this.fromSheet("f-chair", "dungeon", [[73]]);
    this.pixelArt("f-bed", [
      "................",
      "..oooooooooooo..",
      "..oWWWWWWWWWWo..",
      "..oWWWWWWWWWWo..",
      "..oooooooooooo..",
      "..oRRRRRRRRRRo..",
      "..oRRRRRRRRRRo..",
      "..oRrRRRRRRrRo..",
      "..oRRRRRRRRRRo..",
      "..oRRRRrRRRRRo..",
      "..oRRRRRRRRRRo..",
      "..oRRRRRRRRRRo..",
      "..oBBBBBBBBBBo..",
      "..oo........oo..",
      "................",
      "................",
    ], { o: "#3e2d3c", W: "#f1ede2", R: "#c0392b", r: "#e8735f", B: "#8b5a2b" });
    this.pixelArt("f-fireplace", [
      "................",
      ".oooooooooooooo.",
      ".oHHHHHHHHHHHHo.",
      ".ohhhhhhhhhhhho.",
      ".ohhoooooooohho.",
      ".ohhoDDDDDDohho.",
      ".ohhoDDyyDDohho.",
      ".ohhoDyYYyDohho.",
      ".ohhoDyYYyDohho.",
      ".ohhoyYYYYyohho.",
      ".ohhoBBBBBBohho.",
      ".ohhoooooooohho.",
      ".ossssssssssssso",
      ".oooooooooooooo.",
      "................",
      "................",
    ], { o: "#3e2d3c", H: "#c3cbd4", h: "#939daa", s: "#6c7582", D: "#1c1418", y: "#e8662c", Y: "#f6b33c", B: "#6b4423" });
    this.fromSheet("b-bigstock-f2", "dungeon", [[90], [90]]);
    this.pixelArt("b-stairs", [
      "................",
      ".oooooooooooooo.",
      ".oHHHHHHHHHHHHo.",
      ".ossssssssssss o",
      ".oooooooooooooo.",
      ".oHHHHHHHHHHHHo.",
      ".osssssssssssso.",
      ".oooooooooooooo.",
      ".oHHHHHHHHHHHHo.",
      ".osssssssssssso.",
      ".oooooooooooooo.",
      ".oHHHHHHHHHHHHo.",
      ".osssssssssssso.",
      ".oooooooooooooo.",
      "................",
      "................",
    ], { o: "#3e2d3c", H: "#c3cbd4", s: "#8d97a3" });
    this.fromSheet("b-palisade", "town", [[81]]);
    this.pixelArt("b-stonewall", [
      "................",
      "oooooooooooooooo",
      "oHHHHHHoHHHHHHHo",
      "ohhhhhhohhhhhhho",
      "oooooooooooooooo",
      "oHHHoHHHHHHHoHHo",
      "ohhhohhhhhhhohho",
      "oooooooooooooooo",
      "oHHHHHHoHHHHHHHo",
      "ohhhhhhohhhhhhho",
      "oooooooooooooooo",
      "oHHHoHHHHHHHoHHo",
      "osssossssssssosso",
      "oooooooooooooooo",
      "................",
      "................",
    ], { o: "#3e2d3c", H: "#c3cbd4", h: "#939daa", s: "#6c7582" });
    this.pixelArt("b-gate", [
      "................",
      ".oo..........oo.",
      ".oWoooooooooooWo",
      ".oWwwwowwwowwwWo",
      ".oWwwwowwwowwwWo",
      ".oWoooooooooooWo",
      ".oWwwwowwwowwwWo",
      ".oWwwwowwwowwwWo",
      ".oWwwwowyyowwwWo",
      ".oWwwwowwwowwwWo",
      ".oWoooooooooooWo",
      ".oWwwwowwwowwwWo",
      ".oWwwwowwwowwwWo",
      ".oooooooooooooooo",
      "................",
      "................",
    ], { o: "#3e2d3c", W: "#6b4423", w: "#a87645", y: "#e9c46a" });
    // Entrepôts spécialisés
    this.pixelArt("b-woodpile", [
      "................", "................", "..o..........o..", "..o..........o..", ".oooooooooooooo.",
      ".oWwWowWwoWwWwo.", ".oWcWowcWoWcWwo.", ".oooooooooooooo.", "..oWwWwoWwWwWo..", "..oWcWwoWcWwWo..",
      "..oooooooooooo..", ".oWwWowWwoWwWwo.", ".oWcWowcWoWcWwo.", ".oooooooooooooo.", "..o..........o..", "................",
    ], { o: "#3e2d3c", W: "#8b5a2b", w: "#a87645", c: "#e0b47a" });
    this.pixelArt("b-stoneyard", [
      "................", "................", "................", "......ooo.......", ".....oSSso......",
      "....oSSSSsoooo..", "...ooSSsssoSSso.", "..oSSoossooSSSso", "..oSSSsoooSSssso", ".oSSSSssoSSSssso.",
      ".oSSSsssoSSsssso", ".ooooooooooooooo", ".oPPPPPPPPPPPPPo", ".ooooooooooooooo", "................", "................",
    ], { o: "#3e2d3c", S: "#b9bec4", s: "#8a9097", P: "#6b4423" });
    this.pixelArt("b-granary", [
      "................", ".......oo.......", "......oRRo......", ".....oRRRRo.....", "....oRRRRRRo....",
      "...oRRRRRRRRo...", "..oooooooooooo..", "..oWWWWWWWWWWo..", "..oWyWWWWWWyWo..", "..oWWWooooWWWo..",
      "..oWWWoddoWWWo..", "..oWyWoddoWyWo..", "..oWWWoddoWWWo..", "..oooooooooooo..", "................", "................",
    ], { o: "#3e2d3c", R: "#b5533c", W: "#d9b57a", y: "#f2c84b", d: "#6b4423" });
    this.pixelArt("b-vault", [
      "................", "................", "................", "...oooooooooo...", "..oWWWWWWWWWWo..",
      "..oIIIIIIIIIIo..", "..oWWWWWWWWWWo..", "..oooooYYooooo..", "..oWWWWYYWWWWo..", "..oIIIIIIIIIIo..",
      "..oWWWWWWWWWWo..", "..oWWWWWWWWWWo..", "..oooooooooooo..", "................", "................", "................",
    ], { o: "#3e2d3c", W: "#8b5a2b", I: "#9aa3ad", Y: "#f2c84b" });
    this.fromSheet("b-bigstock", "dungeon", [[90]]);
    this.fromSheet("b-tower", "dungeon", [[6], [18]], TILE, (ctx, k) => {
      ctx.fillStyle = "#c0392b"; // fanion
      ctx.fillRect(9 * k, 0, 5 * k, 3 * k);
      ctx.fillStyle = "#3e2d3c";
      ctx.fillRect(8 * k, 0, k, 6 * k);
    });
    this.fromSheet("b-field", "town", [[40]], TILE, (ctx) => {
      // Rangées de pousses (tuile « pousse » du pack, en petit)
      const img = this.textures.get("sheet-town").getSourceImage() as CanvasImageSource;
      for (const [x, y] of [[0, 0], [16, 0], [0, 16], [16, 16]]) ctx.drawImage(img, (17 % 12) * 16, Math.floor(17 / 12) * 16, 16, 16, x, y, 16, 16);
    });
    this.tex("b-campfire", 32, 32, (g) => {
      g.fillStyle(0x6f747a);
      for (const [x, y] of [[6, 22], [16, 26], [26, 22], [8, 16], [24, 16]]) g.fillRect(x - 3, y - 3, 6, 6);
      g.fillStyle(0x3b2a1e).fillRect(8, 20, 16, 4);
      g.fillStyle(0x8b5a2b).fillRect(8, 18, 16, 3).fillRect(10, 22, 12, 3);
      g.fillStyle(0xe8662c).fillRect(12, 8, 8, 12).fillRect(10, 12, 12, 8);
      g.fillStyle(0xf6b33c).fillRect(14, 11, 4, 9).fillRect(12, 15, 8, 5);
      g.fillStyle(0xfff1a8).fillRect(15, 15, 2, 5);
    });
  }

  private makeIcons() {
    this.fromSheet("icon-wood", "town", [[106]], 16);
    this.pixelRock("icon-stone", 16);
    this.pixelArt("icon-meal", [
      "................", "................", "......o.o.......", ".......o.o......", "................",
      "..oooooooooooo..", "..oYYYyYYYYyYo..", ".ooooooooooooooo", ".oBBBBBBBBBBBBo.", "..oBBBBBBBBBBo..",
      "...oBBBBBBBBo...", "....oooooooo....", "................", "................", "................", "................",
    ], { o: "#3e2d3c", Y: "#f2c84b", y: "#c0392b", B: "#8b5a2b" }, 1, 16);
    this.pixelArt("icon-plank", [
      "................", "................", "................", "................", "..oooooooooooo..",
      ".oWwwwwwwwwwwWo.", ".oooooooooooooo.", ".oWwwwwwwwwwwWo.", ".oooooooooooooo.", ".oWwwwwwwwwwwWo.",
      ".oooooooooooooo.", "................", "................", "................", "................", "................",
    ], { o: "#3e2d3c", W: "#8b5a2b", w: "#c9955c" }, 1, 16);
    this.pixelArt("icon-block", [
      "................", "................", "................", "...oooooooooo...", "..oSSSSSSSSSSo..",
      "..oSssssssssSo..", "..oSssssssssSo..", "..oSssssssssSo..", "..oSssssssssSo..", "..oSSSSSSSSSSo..",
      "...oooooooooo...", "................", "................", "................", "................", "................",
    ], { o: "#3e2d3c", S: "#d5d9de", s: "#a9afb6" }, 1, 16);
    this.pixelArt("icon-fang", [
      "................", "................", "...o......o.....", "..oWo....oWo....", "..oWWo..oWWo....", "...oWo..oWo.....", "...oWWooWWo.....", "....oWWWWo......", "....oWddWo......", ".....oWWo.......", "......oo........", "................", "................", "................", "................", "................"
    ], { o: "#3e2d3c", W: "#f4ecd8", d: "#c9b896" }, 1, 16);
    this.pixelArt("icon-resin", [
      "................", "................", "......oo........", ".....oYYo.......", "....oYyyYo......", "....oYyyYo......", "...oYyyyyYo.....", "...oYyyyyyo.....", "...oYyyyyYo.....", "....oYyyYo......", ".....oooo.......", "................", "................", "................", "................", "................"
    ], { o: "#3e2d3c", Y: "#f2b33c", y: "#d9861f" }, 1, 16);
    this.pixelArt("icon-gem", [
      "................", "................", "................", "....oooooo......", "...oCCcCCco.....", "..oCCccccCCo....", "..ooooooooooo...", "...oCccccCo.....", "....oCcccCo.....", ".....oCcCo......", "......oCo.......", ".......o........", "................", "................", "................", "................"
    ], { o: "#3e2d3c", C: "#7fe0d0", c: "#2fb59f" }, 1, 16);
    this.pixelArt("icon-mana", [
      "................", "......o.........", ".....oMo........", "....oMmMo.......", "....oMmMo....o..", "...oMmmmMo..oMo.", "...oMmmmMo..oMo.", "...oMmmmMo...o..", "....oMmMo.......", "....oMmMo.......", ".....ooo........", "................", "................", "................", "................", "................"
    ], { o: "#2a1d3c", M: "#c9a2ff", m: "#7b4fe0" }, 1, 16);
    this.pixelArt("icon-herb", [
      "................", "................", ".......o........", "......oGo.......", "..o..oGGo..o....", ".oGo.oGGo.oGo...", ".oGGooGGooGGo...", "..oGGoGGoGGo....", "...oGGGGGGo.....", "....ooGGoo......", "......oo........", "......oBo.......", ".......o........", "................", "................", "................"
    ], { o: "#1e3a1e", G: "#6cc35a", B: "#7a5230" }, 1, 16);
    this.pixelArt("icon-potion", [
      "................", "................", "......oo........", "......oWo.......", "......oWo.......", ".....oooo.......", "....oRRRRo......", "...oRrRRRRo.....", "...oRRRRRRo.....", "...oRRRRrRo.....", "....oRRRRo......", ".....oooo.......", "................", "................", "................", "................"
    ], { o: "#3e2d3c", W: "#d8c8a8", R: "#e0505a", r: "#ffb0b0" }, 1, 16);
    this.pixelArt("icon-hide", [
      "................", "................", "...oo......oo...", "..oHHoooooooHHo.", "..oHHHHHHHHHHHo.",
      "...oHHhHHHhHHo..", "...oHHHHHHHHHo..", "...oHhHHHHHhHo..", "...oHHHHHHHHHo..", "..oHHHHHHHHHHHo.",
      "..oHHo.....oHHo.", "...oo.......oo..", "................", "................", "................", "................",
    ], { o: "#3e2d3c", H: "#c9955c", h: "#a0663a" }, 1, 16);
    this.pixelArt("icon-iron", [
      "................", "................", "................", "................", "................",
      "....oooooooo....", "...oHHHHHHHHo...", "..oHhhhhhhhhho..", "..ohhhhhhhhhso..", "..osssssssssso..",
      "...oooooooooo...", "................", "................", "................", "................", "................",
    ], { o: "#3e2d3c", H: "#e2e6ea", h: "#b4bcc4", s: "#7c858e" }, 1, 16);
    this.pixelArt("icon-gold", [
      "................", "................", "................", "......ooo.......", ".....oYYYo......",
      "....oYyyyYo.....", "...oYyyyyyYoo...", "...oyyyyyyyYYo..", "..oyyyyyyyyyyo..", "..oyyyyyyyyyso..",
      "...ossssssssso..", "....ooooooooo...", "................", "................", "................", "................",
    ], { o: "#3e2d3c", Y: "#fff1a8", y: "#f2c84b", s: "#b8861b" }, 1, 16);
    this.fromSheet("icon-food", "town", [[29]], 16);
  }
}
