/** Temps du jeu : 20 minutes réelles = 24 h de jeu. */
export const REAL_MINUTES_PER_DAY = 20;
export const GAME_MIN_PER_REAL_SEC = 1440 / (REAL_MINUTES_PER_DAY * 60); // 1,2
export const DAYS_PER_SEASON = 7;
const DAYS_PER_YEAR = DAYS_PER_SEASON * 4;
export const SEASONS = ["Printemps", "Été", "Automne", "Hiver"] as const;

/** Durée du crépuscule/aube (heures de jeu) pendant laquelle la lumière change. */
const TWILIGHT_H = 0.75;

export class GameClock {
  /** Minutes de jeu écoulées depuis le jour 1, 00:00. On démarre à 8 h, au printemps. */
  minutes = 8 * 60;

  advance(realMs: number) {
    this.minutes += (realMs / 1000) * GAME_MIN_PER_REAL_SEC;
  }

  get day() {
    return Math.floor(this.minutes / 1440);
  }
  get hour() {
    return (this.minutes % 1440) / 60;
  }
  get season() {
    return Math.floor((this.day % DAYS_PER_YEAR) / DAYS_PER_SEASON);
  }
  get dayOfSeason() {
    return (this.day % DAYS_PER_SEASON) + 1;
  }

  /**
   * Durée du jour : ~16 h au milieu de l'été, ~8 h au milieu de l'hiver, 12 h aux équinoxes
   * (le milieu du printemps et celui de l'automne).
   */
  daylightHours() {
    const yearPos = (this.minutes / 1440) % DAYS_PER_YEAR;
    return 12 + 4 * Math.sin((2 * Math.PI * (yearPos - DAYS_PER_SEASON / 2)) / DAYS_PER_YEAR);
  }
  sunrise() {
    return 12 - this.daylightHours() / 2;
  }
  sunset() {
    return 12 + this.daylightHours() / 2;
  }

  /** 0 = plein jour, 1 = nuit noire. Transition progressive à l'aube et au crépuscule. */
  darkness() {
    const h = this.hour;
    const sr = this.sunrise();
    const ss = this.sunset();
    if (h <= sr - TWILIGHT_H || h >= ss + TWILIGHT_H) return 1;
    if (h < sr + TWILIGHT_H) return 1 - (h - (sr - TWILIGHT_H)) / (2 * TWILIGHT_H);
    if (h > ss - TWILIGHT_H) return (h - (ss - TWILIGHT_H)) / (2 * TWILIGHT_H);
    return 0;
  }

  isNight() {
    return this.darkness() > 0.5;
  }

  /** Lune : cycle de 8 jours (0 = nouvelle lune, 4 = pleine lune). */
  get moon() {
    return this.day % 8;
  }

  get fullMoon() {
    return this.moon === 4;
  }

  /** La nuit de pleine lune (de 18 h le jour de pleine lune à 6 h le lendemain). */
  get fullMoonNight() {
    return (this.moon === 4 && this.hour >= 18) || (this.moon === 5 && this.hour < 6);
  }

  get newMoon() {
    return this.moon === 0;
  }

  label() {
    const hh = String(Math.floor(this.hour)).padStart(2, "0");
    const mm = String(Math.floor(this.minutes % 60)).padStart(2, "0");
    const moon = ["🌑", "🌒", "🌓", "🌔", "🌕", "🌖", "🌗", "🌘"][this.moon];
    return `${SEASONS[this.season]} · jour ${this.dayOfSeason} · ${hh}:${mm} ${moon}`;
  }
}
