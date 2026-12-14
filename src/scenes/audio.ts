/**
 * Sons et musiques (tous CC0, voir src/assets/audio/CREDITS.md).
 * Effets : joués selon la distance à la caméra ; musique : jour (deux morceaux en alternance) et nuit, en fondu.
 */
import Phaser from "phaser";
import click from "../assets/audio/sfx/click.mp3";
import open from "../assets/audio/sfx/open.mp3";
import close from "../assets/audio/sfx/close.mp3";
import error from "../assets/audio/sfx/error.mp3";
import confirm from "../assets/audio/sfx/confirm.mp3";
import levelup from "../assets/audio/sfx/levelup.mp3";
import chop from "../assets/audio/sfx/chop.mp3";
import stone from "../assets/audio/sfx/stone.mp3";
import build from "../assets/audio/sfx/build.mp3";
import coins from "../assets/audio/sfx/coins.mp3";
import book from "../assets/audio/sfx/book.mp3";
import pickup from "../assets/audio/sfx/pickup.mp3";
import swing from "../assets/audio/sfx/swing.mp3";
import swing2 from "../assets/audio/sfx/swing2.mp3";
import magic from "../assets/audio/sfx/magic.mp3";
import potion from "../assets/audio/sfx/potion.mp3";
import wolf from "../assets/audio/sfx/wolf.mp3";
import werewolf from "../assets/audio/sfx/werewolf.mp3";
import troll from "../assets/audio/sfx/troll.mp3";
import wisp from "../assets/audio/sfx/wisp.mp3";
import bite from "../assets/audio/sfx/bite.mp3";
import hurt from "../assets/audio/sfx/hurt.mp3";
import day1 from "../assets/audio/music/day1.mp3";
import day2 from "../assets/audio/music/day2.mp3";
import night from "../assets/audio/music/night.mp3";

export const SFX = { click, open, close, error, confirm, levelup, chop, stone, build, coins, book, pickup, swing, swing2, magic, potion, wolf, werewolf, troll, wisp, bite, hurt } as const;
export type SfxId = keyof typeof SFX;
const MUSIC = { day1, day2, night } as const;

export function loadAudio(scene: Phaser.Scene) {
  for (const [k, url] of Object.entries(SFX)) scene.load.audio(`sfx-${k}`, url);
  for (const [k, url] of Object.entries(MUSIC)) scene.load.audio(`music-${k}`, url);
}

const pref = (k: string, def: boolean) => {
  try {
    const v = localStorage.getItem(k);
    return v === null ? def : v === "1";
  } catch {
    return def;
  }
};
const save = (k: string, v: boolean) => {
  try {
    localStorage.setItem(k, v ? "1" : "0");
  } catch {
    /* rien */
  }
};

/** Réglages et lecture, partagés par toutes les scènes. */
export class Audio {
  static musicOn = pref("rpg-music", true);
  static sfxOn = pref("rpg-sfx", true);
  private static last = new Map<string, number>();
  private static track: Phaser.Sound.BaseSound | null = null;
  private static trackKey = "";
  private static dayIndex = 0;

  static setMusic(on: boolean, scene: Phaser.Scene) {
    Audio.musicOn = on;
    save("rpg-music", on);
    if (!on) Audio.stopMusic(scene);
  }

  static setSfx(on: boolean) {
    Audio.sfxOn = on;
    save("rpg-sfx", on);
  }

  /** Effet sonore (volume 0..1), limité à un toutes les 90 ms par effet. */
  static play(scene: Phaser.Scene, id: SfxId, volume = 1) {
    if (!Audio.sfxOn || volume <= 0.02) return;
    const now = scene.time.now;
    if ((Audio.last.get(id) ?? -1e9) > now - 90) return;
    Audio.last.set(id, now);
    try {
      scene.sound.play(`sfx-${id}`, { volume: Math.min(1, volume) * 0.6, detune: (Math.random() - 0.5) * 200 });
    } catch {
      /* son indisponible */
    }
  }

  /** Musique d'ambiance : nuit, ou jour (deux morceaux en alternance), avec un fondu. */
  static updateMusic(scene: Phaser.Scene, isNight: boolean) {
    if (!Audio.musicOn) return;
    const want = isNight ? "music-night" : Audio.trackKey.startsWith("music-day") && Audio.track?.isPlaying ? Audio.trackKey : `music-day${(Audio.dayIndex % 2) + 1}`;
    if (Audio.track && Audio.trackKey === want && (Audio.track.isPlaying || Audio.track.isPaused)) return;
    const old = Audio.track;
    if (old) scene.tweens.add({ targets: old, volume: 0, duration: 1500, onComplete: () => old.destroy() });
    const t = scene.sound.add(want, { loop: isNight, volume: 0 });
    if (!isNight) {
      t.once("complete", () => {
        Audio.dayIndex++;
        Audio.track = null;
        Audio.trackKey = "";
      });
    }
    t.play();
    scene.tweens.add({ targets: t, volume: isNight ? 0.35 : 0.3, duration: 2000 });
    Audio.track = t;
    Audio.trackKey = want;
  }

  static stopMusic(scene: Phaser.Scene) {
    const t = Audio.track;
    Audio.track = null;
    Audio.trackKey = "";
    if (t) scene.tweens.add({ targets: t, volume: 0, duration: 600, onComplete: () => t.destroy() });
  }
}
