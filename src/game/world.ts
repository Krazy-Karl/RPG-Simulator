import { MAP_H, MAP_W } from "../config";
import type { Point } from "./pathfinding";

export type Terrain = "grass" | "water";

/** Données du monde : terrain + arbres. Indépendant de l'affichage. */
export class World {
  terrain: Terrain[][] = [];
  trees = new Set<string>();

  constructor(seed = 1337) {
    let s = seed;
    const rand = () => {
      s = (s * 1664525 + 1013904223) % 4294967296;
      return s / 4294967296;
    };

    for (let y = 0; y < MAP_H; y++) {
      const row: Terrain[] = [];
      for (let x = 0; x < MAP_W; x++) {
        // Lac dans un coin + bordure d'eau
        const dx = x - (MAP_W - 8);
        const dy = y - 8;
        const lake = dx * dx + dy * dy < 30;
        const border = x === 0 || y === 0 || x === MAP_W - 1 || y === MAP_H - 1;
        row.push(lake || border ? "water" : "grass");
      }
      this.terrain.push(row);
    }

    const spawn = this.spawn();
    for (let y = 1; y < MAP_H - 1; y++) {
      for (let x = 1; x < MAP_W - 1; x++) {
        const nearSpawn = Math.abs(x - spawn.x) + Math.abs(y - spawn.y) < 3;
        if (this.terrain[y][x] === "grass" && !nearSpawn && rand() < 0.14) {
          this.trees.add(`${x},${y}`);
        }
      }
    }
  }

  spawn(): Point {
    return { x: Math.floor(MAP_W / 2), y: Math.floor(MAP_H / 2) };
  }

  inBounds(p: Point) {
    return p.x >= 0 && p.y >= 0 && p.x < MAP_W && p.y < MAP_H;
  }

  hasTree(p: Point) {
    return this.trees.has(`${p.x},${p.y}`);
  }

  removeTree(p: Point) {
    this.trees.delete(`${p.x},${p.y}`);
  }

  isWalkable(p: Point) {
    return this.inBounds(p) && this.terrain[p.y][p.x] === "grass" && !this.hasTree(p);
  }
}
