/**
 * Conseil du village : des leaders nommés à l'hôtel de ville prennent des décisions seuls,
 * pour que le village évolue (pas seulement qu'il survive) sans micro-gestion.
 */
import type { Colony } from "./colony";
import { BLUEPRINTS, type BuildingType, WORKSHOPS } from "./buildings";
import { adjacentTo, findPath } from "./pathfinding";
import { TECH_LIST, TECHS } from "./tech";
import { JOBS, TOOLS } from "./jobs";
import { ARMOR_LIST as ARMOR_IDS, GEAR_LIST, gearInfo, WEAPON_LIST as WEAPON_IDS, WEAPONS } from "./gear";
import type { Villager } from "./Villager";

export type LeaderRole = "steward" | "sage" | "captain" | "artisan";
export const LEADER_ROLES: LeaderRole[] = ["steward", "sage", "captain", "artisan"];
export const LEADERS: Record<LeaderRole, { name: string; desc: string }> = {
  steward: { name: "Intendant", desc: "Pose seul les plans utiles : maisons, champs, entrepôts, feux" },
  sage: { name: "Savant", desc: "Lance seul les recherches ; recherches plus rapides (+10 %, +3 %/niveau)" },
  captain: { name: "Capitaine", desc: "Arme le village (gourdins, lances, peaux) et nomme des gardes" },
  artisan: { name: "Maître artisan", desc: "Commande outils et équipement en fer à la forge" },
};

/** Niveau qui compte pour chaque rôle (plus il est haut, plus le leader agit souvent et bien). */
export function leaderLevel(v: Villager, role: LeaderRole) {
  if (role === "steward") return v.level("build");
  if (role === "sage") return v.job === "scholar" ? v.jobLevel() : Math.floor(v.level("build") / 2);
  if (role === "captain") return v.level("combat");
  return v.job === "smith" ? v.jobLevel() : Math.floor(v.level("build") / 2);
}

export class Council {
  leaders: Partial<Record<LeaderRole, number>> = {};
  private timer = 0;

  constructor(private c: Colony) {}

  leader(role: LeaderRole) {
    const id = this.leaders[role];
    const v = id === undefined ? undefined : this.c.villagers.find((x) => x.id === id && x.recruited);
    if (id !== undefined && !v) delete this.leaders[role]; // parti
    return v && !v.dead ? v : undefined;
  }

  /** Nommer (ou retirer avec null) un leader. Un villageois n'occupe qu'un rôle. */
  appoint(role: LeaderRole, id: number | null) {
    for (const r of LEADER_ROLES) {
      if (r !== role && id !== null && this.leaders[r] === id) {
        const who = this.c.villagers.find((x) => x.id === id)?.name ?? "?";
        this.c.toast(`${who} quitte le poste de ${LEADERS[r].name} (un seul rôle par personne)`);
      }
      if (this.leaders[r] === id) delete this.leaders[r];
    }
    if (id === null) delete this.leaders[role];
    else this.leaders[role] = id;
  }

  /** Bonus de vitesse de recherche du Savant. */
  researchBonus() {
    const s = this.leader("sage");
    return s ? 0.1 + 0.03 * leaderLevel(s, "sage") : 0;
  }

  update(dt: number) {
    const c = this.c;
    if (!c.hall()?.built) return;
    this.timer -= dt * Math.max(0.5, c.evolution || 1);
    if (this.timer > 0) return;
    this.timer = 50000; // environ une fois par heure de jeu
    for (const role of LEADER_ROLES) {
      const v = this.leader(role);
      if (!v) continue;
      // Plus le leader est expérimenté, plus il agit souvent
      if (Math.random() > 0.45 + 0.05 * leaderLevel(v, role)) continue;
      if (role === "steward") this.steward(v);
      else if (role === "sage") this.sage(v);
      else if (role === "captain") this.captain(v);
      else this.artisan(v);
    }
  }

  private steward(v: Villager) {
    const c = this.c;
    // Un seul plan à la fois : on attend que le précédent soit construit
    if (c.buildings.some((b) => b.owner === undefined && !b.built && !b.upgrading && b.planner === "steward")) return;
    const team = c.villagers.filter((x) => x.recruited).length;
    const want: BuildingType[] = [];
    if (!c.buildings.some((b) => b.type === "campfire" && b.owner === undefined)) want.push("campfire");
    if (c.houses() < team + 1 && !c.buildings.some((b) => b.owner === undefined && !b.built && BLUEPRINTS[b.type].houses)) want.push(c.has("masonry") ? "stonehouse" : "hut");
    if ((c.stock.crowded("food") || c.stock.used("food") > 60) && c.has("agriculture") && c.stock.caps().food < c.stock.used("food")) want.push("granary");
    if (c.stock.crowded("wood")) want.push("woodpile");
    if (c.stock.crowded("stone")) want.push("stoneyard");
    if (c.stock.free() < c.stock.cap() * 0.15) want.push("stock");
    const fields = c.buildings.filter((b) => b.type === "field" && b.owner === undefined).length;
    if (c.has("agriculture") && fields < Math.ceil(team / 3)) want.push("field");
    // Faire évoluer le village, pas seulement survivre : accueillir, miner, équiper, défendre
    const own = (t: BuildingType) => c.buildings.some((b) => b.type === t && b.owner === undefined);
    if (c.teamCap() > team && c.houses() < Math.min(c.teamCap(), team + 2)) want.push(c.has("masonry") ? "stonehouse" : "hut");
    if (!own("mine")) want.push("mine");
    for (const ws of WORKSHOPS) if (!own(ws)) want.push(ws); // canBuild filtre : il faut le spécialiste
    if (c.has("watchtower") && c.buildings.filter((b) => b.type === "tower" && b.owner === undefined).length < 2) want.push("tower");
    if (c.has("granary") && !own("bigstock")) want.push("bigstock");
    for (const type of want) {
      if (!c.canBuild(type).ok || !c.canAfford(BLUEPRINTS[type].cost)) continue;
      const spot = this.findSpot(type);
      if (!spot) continue;
      const b = c.addBuilding(type, spot.x, spot.y);
      b.planner = "steward";
      c.toast(`${v.name} (Intendant) a posé un plan : ${BLUEPRINTS[type].name}`);
      return;
    }
  }

  /** Emplacement libre et accessible, en anneaux autour du camp (en laissant un passage). */
  private findSpot(type: BuildingType) {
    const c = this.c;
    const w = c.world;
    const { w: bw, h: bh } = BLUEPRINTS[type];
    const sp = c.villageCenter();
    for (let r = 3; r <= 16; r++) {
      for (let tries = 0; tries < 24; tries++) {
        const a = Math.random() * Math.PI * 2;
        const x = Math.round(sp.x + Math.cos(a) * r);
        const y = Math.round(sp.y + Math.sin(a) * r);
        if (!c.canPlace(type, x, y)) continue;
        // un passage d'une case autour, pour ne pas emmurer le camp
        let crowded = false;
        for (let j = y - 1; j <= y + bh && !crowded; j++) for (let i = x - 1; i <= x + bw && !crowded; i++) if (c.buildingAt({ x: i, y: j })) crowded = true;
        if (crowded) continue;
        if (findPath(sp, adjacentTo(x, y, bw, bh), (q) => w.isWalkable(q), w.canStep) === null) continue;
        return { x, y };
      }
    }
    return null;
  }

  private sage(v: Villager) {
    const c = this.c;
    if (c.research) return;
    const options = TECH_LIST.filter((t) => c.techState(t) === "available" && c.canAfford(TECHS[t].cost));
    if (!options.length) return;
    // la moins chère d'abord
    const cost = (t: (typeof TECH_LIST)[number]) => Object.values(TECHS[t].cost).reduce((n, x) => n + (x ?? 0), 0);
    const t = options.sort((a, b) => cost(a) - cost(b))[0];
    const msg = c.startResearch(t);
    if (msg.startsWith("Recherche lancée")) c.toast(`${v.name} (Savant) : ${msg}`);
  }

  private captain(v: Villager) {
    const c = this.c;
    const team = c.villagers.filter((x) => x.recruited && !x.dead && !x.gearLock);
    // Armer ceux qui n'ont rien (le plus efficace d'abord, selon le stock)
    const unarmed = team.filter((x) => !x.weapon).length;
    // De l'équipement dort en réserve : on le distribue d'abord
    if ((unarmed > 0 && WEAPON_IDS.some((g) => c.armory[g] > 0)) || (team.some((x) => !x.armor) && ARMOR_IDS.some((g) => c.armory[g] > 0))) {
      c.distributeGear();
      return;
    }
    if (unarmed > 0) {
      for (const g of ["spear", "club"] as const) {
        if (c.canAfford(gearInfo(g).cost) && c.armory[g] === 0) {
          c.craftGear(g);
          c.toast(`${v.name} (Capitaine) a fait fabriquer : ${WEAPONS[g].name}`);
          return;
        }
      }
    }
    // Armures de peau seulement pour gardes et combattants, et en gardant 3 peaux pour le reste (sacs…)
    const noArmor = team.filter((x) => !x.armor && (x.occupation === "guard" || (x.hasClass && x.cls !== "mage" && x.cls !== "cleric"))).length;
    if (noArmor > 0 && c.canAfford({ hide: 6 }) && c.armory.hidearmor === 0) {
      c.craftGear("hidearmor");
      c.toast(`${v.name} (Capitaine) a fait fabriquer : Armure de peau`);
      return;
    }
    // Au moins un garde armé pour 4 villageois
    const guards = team.filter((x) => x.occupation === "guard").length;
    if (guards < Math.floor(team.length / 4)) {
      // Seulement parmi les « Libres » : on ne défait pas les choix du joueur
      const pick = team.filter((x) => x.weapon && x.occupation === "free" && x !== c.villagers[0]).sort((a, b) => b.level("combat") - a.level("combat"))[0];
      if (pick) {
        pick.occupation = "guard";
        c.toast(`${v.name} (Capitaine) nomme ${pick.name} garde`);
      }
    }
  }

  private artisan(v: Villager) {
    const c = this.c;
    if (!c.buildings.some((b) => b.type === "forge" && b.built && b.owner === undefined)) return;
    // Des commandes attendent mais personne ne forge : on met un forgeron (libre) au travail
    if (c.craftQueue.length && !c.villagers.some((x) => x.recruited && x.occupation === "smith")) {
      const smith = c.villagers.find((x) => x.recruited && x.job === "smith" && (x.occupation === "free" || x.occupation === "wait") && x !== c.villagers[0]);
      if (smith) {
        smith.occupation = "smith";
        c.toast(`${v.name} (Maître artisan) met ${smith.name} à la forge`);
      } else c.notice("nosmith", `${v.name} (Maître artisan) : des commandes attendent à la forge, mais personne n'y travaille (occupation Forgeron)`);
    }
    if (c.craftQueue.length >= 2) return;
    // D'abord les outils manquants pour les métiers présents
    for (const x of c.villagers.filter((y) => y.recruited && y.job)) {
      const tool = JOBS[x.job!].tool;
      if (c.tools[tool] === 0 && !c.craftQueue.includes(tool) && c.canAfford(TOOLS[tool].cost)) {
        const msg = c.orderTool(tool);
        if (msg.startsWith("Commande")) return void c.toast(`${v.name} (Maître artisan) : ${msg}`);
      }
    }
    // Puis l'équipement en fer, s'il y a de quoi
    const team = c.villagers.filter((y) => y.recruited).length;
    for (const g of GEAR_LIST) {
      const info = gearInfo(g);
      if (!info.forge || !c.canAfford(info.cost)) continue;
      const owned = c.armory[g] + c.villagers.filter((y) => y.recruited && (y.weapon === g || y.armor === g)).length;
      if (owned >= Math.ceil(team / 2) || c.craftQueue.includes(g)) continue;
      const msg = c.orderTool(g);
      if (msg.startsWith("Commande")) return void c.toast(`${v.name} (Maître artisan) : ${msg}`);
    }
  }
}
