/**
 * Serveur de jeu pour agents : le vrai jeu tourne dans un navigateur sans écran (Playwright),
 * piloté par une petite API HTTP locale. Le temps est arrêté ; on l'avance avec /advance.
 *
 * Arrêt : pkill -f -- "--port 5101"
 *   node tools/agent/server.cjs --port 5101 --seed 11 [--main job --job lumberjack --class warrior --evo 1] [--game http://localhost:4173]
 *
 * GET  /state            état compact (village, équipe, bâtiments, factions, nouveaux messages et erreurs)
 * GET  /look?x=&y=&r=&z= carte ASCII autour d'un point (z=1 : sous-sol ; légende incluse)
 * GET  /sites?type=&x=&y= emplacements valides (et accessibles) pour un bâtiment, autour du camp ou de (x,y)
 * Les messages du jeu sont livrés une seule fois : dans la réponse de /advance ou du /state suivant.
 * GET  /help             liste des commandes
 * POST /cmd   {action, ...}   un ordre (voir /help)
 * POST /advance {hours}       fait passer le temps (heures de jeu, max 48 par appel)
 */
const http = require('http');
const { chromium } = require('playwright');

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1]]] : a), []));
const PORT = Number(args.port || 5101);
const GAME = args.game || 'http://localhost:4173';
const q = new URLSearchParams({ seed: args.seed || '11', evo: args.evo || '1', class: args.class || 'warrior', job: args.job || '', main: args.main || 'class' });

const HELP = {
  move: '{action:"move", id, x, y, z?}  aller à une case (z=1 sous-sol)',
  harvest: '{action:"harvest", id?, x, y, z?}  récolter un arbre/rocher/buisson/filon (id absent = le plus proche)',
  dig: '{action:"dig", id?, x, y, z?}  creuser une montagne/paroi',
  zone: '{action:"zone", x0, y0, x1, y1, z?, ids?}  récolter/creuser toute une zone (répartie entre ids, ou toute l équipe)',
  build: '{action:"build", type, x, y}  poser un plan (mêmes règles que le joueur : coût, accessible). Les villageois en Bâtisseur/Libre le construisent, sinon donne un ordre buildsite',
  buildsite: '{action:"buildsite", id, site}  ordre de construire un chantier',
  cancel: '{action:"cancel", site}  annuler un chantier / un étage',
  floor: '{action:"floor", site}  lancer un étage',
  furniture: '{action:"furniture", site, slot, item}  meuble (bed|chest|table|chair|fireplace)',
  occupation: '{action:"occupation", id, occ}  wait|free|wood|stone|food|build|guard|farm|hunt|cook|smith|research|grow|explore',
  talk: '{action:"talk", id, npc, what}  what = chat|gift|recruit',
  fight: '{action:"fight", id, npc}  attaquer un PNJ',
  attack: '{action:"attack", id, beast}  attaquer un loup/araignée/cerf',
  raid: '{action:"raid", id, den}  détruire une tanière',
  eat: '{action:"eat", id}', sleep: '{action:"sleep", id}', clear: '{action:"clear", id}',
  research: '{action:"research", tech}', upgrade: '{action:"upgrade"}  rang suivant du village',
  tool: '{action:"tool", tool}  équipement : club|spear|shortbow|hidearmor, armes de classe warbow (rôdeur) magestaff|grimoire (mage, Tour arcanique) sceptre (clerc, Chapelle), sacs hidebag|leatherbag|provisions|minerbag|voidbag, bijoux fangamulet|gemring|manacharm (tout de suite) ; blade|waraxe|greatsword|mace|mail|plate et outils (forge)',
  equip: '{action:"equip", id, part, item}  part = weapon|armor|bag|trinket ; item = id de la réserve ou null (verrouille l équipement de ce villageois) ; {action:"equip", id, auto:true} pour revenir à l automatique',
  enchant: '{action:"enchant", id, kind}  kind = flame|light (arme) ou ward (armure) ; il faut un mage et une Tour arcanique',
  visit: '{action:"visit", id, site}  explorer un lieu (ruines = butin, autel = soin + bénédiction, cercle de pierres = mana la nuit de pleine lune)',
  upgrade_building: '{action:"upgrade_building", site}  amélioration sur place (palissade→mur de pierre, cabane→maison en pierre, entrepôt→grand entrepôt)',
  leader: '{action:"leader", role, id}  role = steward|sage|captain|artisan ; id null pour retirer',
  perk: '{action:"perk", id, perk}  talent général', specperk: '{action:"specperk", id, node}  talent de spécialité (ex. "job:lumberjack:0:0" ou "warrior:0:0")',
  save: '{action:"save"}  sauvegarde puis rechargement (vérifie la persistance)',
};

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await (await browser.newContext({ viewport: { width: 860, height: 390 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`${e.message} @ ${(e.stack || '').split('\n')[1] || ''}`.trim()));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const boot = async () => {
    await page.goto(`${GAME}/?${q}`);
    await page.waitForFunction(() => window.__colony && window.__game?.scene.getScene('ui')?.sys.isActive(), null, { timeout: 30000 });
    await page.evaluate(() => {
      window.__game.registry.set('speed', 0);
      window.__msgs = [];
      window.__game.events.on('toast', (m) => window.__msgs.push(`[${window.__colony.clock.label()}] ${m}`));
    });
  };
  await boot();

  const ev = (fn, a) => page.evaluate(fn, a);

  const state = () => ev(() => {
    const c = window.__colony, g = window.__game.scene.getScene('game');
    const sp = c.world.spawn;
    const near = { trees: 0, rocks: 0, bushes: 0 };
    for (const o of c.world.objects.values()) if (Math.abs(o.x - sp.x) + Math.abs(o.y - sp.y) <= 15) { if (o.type === 'tree') near.trees++; else if (o.type === 'rock') near.rocks++; else if (o.type === 'bush' && o.berries) near.bushes++; }
    const msgs = window.__msgs.splice(0);
    return {
      time: c.clock.label(), day: c.clock.day + 1, night: c.clock.isNight(), camp: sp,
      village: { rank: ['Campement', 'Village', 'Bourg', 'Ville'][c.tier], team: `${c.teamSize()}/${c.teamCap()}`, houses: c.houses(), techs: c.techs, research: c.research && { id: c.research.id, hoursLeft: Math.ceil(c.research.left / 50000) }, tools: Object.fromEntries(Object.entries(c.tools).filter(([, n]) => n > 0)), craftQueue: c.craftQueue },
      stock: { ...Object.fromEntries(Object.entries(c.stock.items).filter(([, n]) => n > 0)), cap: c.stock.cap() },
      nearCamp: near,
      explored: `${Math.round((c.fog.explored.reduce((n, x) => n + x, 0) / c.fog.explored.length) * 100)} %`,
      leaders: Object.fromEntries(Object.entries(c.council.leaders).map(([r, id]) => [r, c.villagers.find((v) => v.id === id)?.name])),
      armory: Object.fromEntries(Object.entries(c.armory).filter(([, n]) => n > 0)),
      team: c.villagers.filter((v) => v.recruited).map((v) => ({ id: v.id, name: v.name, spec: [v.specLabel(v.mainKind), v.specLabel(v.mainKind === 'class' ? 'job' : 'class')].filter(Boolean).join(' + ') + (v.affinity ? ' (affinité)' : ''), occ: v.occupation, status: v.status, tile: v.tile, z: v.z, hp: `${Math.round(v.health)}/${v.maxHealth}`, hunger: Math.round(v.hunger), energy: Math.round(v.energy), orders: v.orderCount, gear: [v.weapon && `${v.weapon}(${Math.round(v.weaponWear)}%${v.enchant ? ',' + v.enchant : ''})`, v.armor && `${v.armor}(${Math.round(v.armorWear)}%)`, v.bag, v.trinket].filter(Boolean).join(' + ') || 'aucun', inv: v.inv.slots.filter(Boolean).map((s) => `${s.item}:${s.n}`).join(' '), points: { general: v.skillPoints, main: v.specPoints(v.mainKind), sub: v.specPoints(v.mainKind === 'class' ? 'job' : 'class') }, dead: v.dead })),
      strangers: c.villagers.filter((v) => !v.recruited).map((v) => ({ id: v.id, name: v.name, spec: v.specLabel(v.mainKind), trust: v.trust, hamlet: c.hamlet(v.hamletId)?.name ?? null, hostile: c.isHostile(v), raider: v.raider, tile: v.tile, recruitAt: c.recruitThreshold(v), needs: c.needsOf(v).map((n) => `${n.ok ? '✓' : '✗'} ${n.label}`) })),
      buildings: c.buildings.filter((b) => b.owner === undefined).map((b) => ({ id: b.id, type: b.type, x: b.x, y: b.y, built: b.built, ...(b.upgrading ? { upgrading: true } : {}), ...(b.floors > 1 ? { floors: b.floors } : {}), ...(b.hp !== undefined ? { hp: b.hp } : {}) })),
      factions: c.hamlets.map((h) => ({ id: h.id, name: h.name, rel: h.rel, pop: h.pop, at: { x: h.x, y: h.y }, memory: (h.memory || []).slice(0, 3).map((m) => `j${m.day + 1} ${m.text} (${m.delta})`) })),
      beasts: c.wolves.filter((w) => !w.dead).map((w) => ({ id: w.id, kind: w.kind, tile: w.tile, z: w.z, hp: Math.round(w.hp) })),
      dens: c.dens.map((d) => ({ id: d.id, x: d.x, y: d.y, level: d.level })),
      sites: c.sites.filter((x) => c.fog.isExplored(x)).map((x) => ({ id: x.id, kind: x.kind, x: x.x, y: x.y, looted: !!x.looted, lastUseDay: x.lastUse ?? null })),
      moon: c.clock.moon, lore: ['skinning', 'fangs', 'sap', 'gems', 'mana', 'herbs'].filter((id) => c.knows(id)),
      threats: { wolves: c.wolves.filter((w) => w.kind === 'wolf').length, spiders: c.wolves.filter((w) => w.kind === 'spider').length, deer: c.wolves.filter((w) => w.kind === 'deer').length, dens: c.dens.length, nextRaidDay: c.nextRaidDay + 1 },
      messages: msgs.slice(-25),
    };
  });

  const look = (x, y, r, z) => ev(([x, y, r, z]) => {
    const c = window.__colony, w = c.layer(z);
    const rows = [];
    for (let j = y - r; j <= y + r; j++) {
      let row = '';
      for (let i = x - r; i <= x + r; i++) {
        const p = { x: i, y: j };
        if (!w.inBounds(p)) { row += ' '; continue; }
        if (z === 0 && !c.fog.isExplored(p)) { row += '#'; continue; }
        const v = c.villagers.find((v) => v.z === z && v.tile.x === i && v.tile.y === j && !v.dead);
        const b = c.buildingAt(p); const o = w.objectAt(p); const t = w.terrain[j][i];
        row += v ? (v.recruited ? '@' : c.isHostile(v) ? '!' : '?') : c.wolves.some((wl) => wl.z === z && wl.tile.x === i && wl.tile.y === j) ? 'W' : b && z === 0 ? (b.owner !== undefined ? 'h' : b.built ? 'B' : 'b') : z === 0 && c.denAt(p) ? 'D' : c.entrances().some((e) => e.x === i && e.y === j) ? 'E' : z === 0 && w.caves?.some((cv) => cv.x === i && cv.y === j) ? 'C' : o ? ({ tree: 'T', rock: 'R', bush: o.berries ? '*' : ',', iron: 'F', gold: 'G' }[o.type] ?? '?') : w.isRamp?.(p) ? '/' : { water: '~', sand: ':', mountain: '^', rocky: w.heightAt?.(p) ? '%' : '.', grass: w.heightAt?.(p) ? '"' : '.' }[t] ?? '.';
      }
      rows.push(`${String(j).padStart(2)} ${row}`);
    }
    return { origin: { x: x - r, y: y - r }, legend: '@ toi · ? inconnu · ! hostile · W bête · B bâtiment · b chantier · h bâtiment voisin · D tanière · E entrée grotte/mine · C grotte · F fer · G or · T arbre · R rocher · * baies · , buisson vide · ~ eau · : sable · ^ montagne · . sol · " plateau · % rocaille haute · / rampe · # inexploré', rows };
  }, [x, y, r, z]);

  const sites = (type, cx, cy) => ev(([type, cx, cy]) => {
    const c = window.__colony, g = window.__game.scene.getScene('game'), sp = Number.isFinite(cx) && Number.isFinite(cy) ? { x: cx, y: cy } : c.world.spawn;
    const out = [];
    try { g.startPlacing(type); } catch (e) { return { error: `type inconnu : ${type}` }; }
    if (!g.placing) return { error: window.__msgs.slice(-1)[0] || 'impossible' };
    for (let r = 2; r <= 25 && out.length < 8; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || out.length >= 8) continue;
      Object.assign(g.placing, { x: sp.x + dx, y: sp.y + dy, set: true }); g.updateGhost();
      if (g.placing.valid) out.push({ x: sp.x + dx, y: sp.y + dy });
    }
    g.stopPlacing();
    return { type, center: sp, sites: out };
  }, [type, cx, cy]);

  const cmd = (body) => ev((b) => {
    const c = window.__colony, g = window.__game.scene.getScene('game');
    const V = (id) => c.villagers.find((v) => v.id === Number(id) && v.recruited);
    const before = window.__msgs.length;
    const REFUSED = /^(Atelier requis|Outil requis|.*inconnu|Il faut|Il manque|Déjà|Pas |Plus de|Rang|Technologie|Seules|Emplacement|Meuble inconnu|Impossible|Aucun|Entrepôts pleins|Vide d'abord|Talent|Branche|Verrouill|Niveau|Points?|Pas assez|Recherche en cours|Requiert|Non )/i;
    const res = (ok, info) => {
      info = info ?? window.__msgs.slice(before).join(' | ') ?? '';
      if (ok === true && typeof info === 'string' && REFUSED.test(info.replace(/^\[[^\]]*\] /, ''))) ok = false;
      return { ok, info };
    };
    const z = Number(b.z || 0);
    const OCC = ['wait', 'free', 'wood', 'stone', 'food', 'build', 'guard', 'farm', 'hunt', 'cook', 'smith', 'research', 'grow', 'explore'];
    const needSite = ['buildsite', 'cancel', 'floor', 'furniture'];
    if (needSite.includes(b.action) && !c.building(+b.site)) return res(false, 'bâtiment/chantier inconnu');
    if (['talk', 'fight'].includes(b.action) && !c.villagers.some((v) => v.id === +b.npc && !v.recruited)) return res(false, 'PNJ inconnu (ou déjà recruté)');
    if (b.action === 'attack' && !c.wolves.some((w) => w.id === +b.beast && !w.dead)) return res(false, 'bête inconnue');
    if (b.action === 'raid' && !c.dens.some((d) => d.id === +b.den)) return res(false, 'tanière inconnue');
    if (b.action === 'occupation' && !OCC.includes(b.occ)) return res(false, `occupation inconnue (${OCC.join('|')})`);
    try { switch (b.action) {
      case 'move': { const v = V(b.id); if (!v) return res(false, 'id inconnu'); v.clear(); v.enqueue({ kind: 'move', to: { x: +b.x, y: +b.y }, z }); return res(true); }
      case 'harvest': case 'dig': {
        const L = c.layer(z); const p = { x: +b.x, y: +b.y };
        if (b.action === 'harvest' && !L.objectAt(p)) return res(false, 'rien à récolter ici');
        if (b.action === 'dig' && L.terrain[p.y]?.[p.x] !== 'mountain') return res(false, 'pas de roche à creuser ici');
        const v = b.id ? V(b.id) : c.villagers.filter((x) => x.recruited).sort((a, bb) => Math.abs(a.tile.x - p.x) + Math.abs(a.tile.y - p.y) - Math.abs(bb.tile.x - p.x) - Math.abs(bb.tile.y - p.y))[0];
        if (!v) return res(false, 'id inconnu'); v.enqueue({ kind: b.action, at: p, z }); return res(true, `ordre donné à ${v.name}`);
      }
      case 'zone': { const W = c.layer(z).terrain, cl = (v, m) => Math.max(0, Math.min(m - 1, Math.round(+v))); b.x0 = cl(b.x0, W[0].length); b.x1 = cl(b.x1, W[0].length); b.y0 = cl(b.y0, W.length); b.y1 = cl(b.y1, W.length); const vz = g.viewZ; g.group = new Set((b.ids || c.villagers.filter((v) => v.recruited).map((v) => v.id)).map(Number)); g.viewZ = z; g.applyZone({ x: +b.x0, y: +b.y0 }, { x: +b.x1, y: +b.y1 }); g.viewZ = vz; return res(true, c.villagers.filter((v) => g.group.has(v.id)).map((v) => `${v.name}:${v.orderCount} ordres`).join(' ')); }
      case 'build': { if (!g.colony.canBuild || !(() => { try { g.colony.canBuild(b.type); return true; } catch { return false; } })()) return res(false, `type de bâtiment inconnu : ${b.type}`); g.startPlacing(b.type); if (!g.placing) return res(false); Object.assign(g.placing, { x: +b.x, y: +b.y, set: true }); g.updateGhost(); const ok = g.placing.valid; if (!ok) { g.stopPlacing(); return res(false, g.placing?.reachable === false ? 'inaccessible' : 'emplacement invalide (occupé, hauteur, eau…)'); } const n = c.buildings.length; g.group = new Set(); g.selectedId = -1; g.confirmPlacing(); const site = c.buildings.length > n ? c.buildings[c.buildings.length - 1] : null; c.villagers.forEach((v) => (v.queue = v.queue.filter((o) => !(o.kind === 'build' && o.site === site?.id)))); g.selectedId = c.villagers[0].id; g.group = new Set([g.selectedId]); return res(!!site, site ? `chantier ${site.id}` : undefined); }
      case 'buildsite': { const v = V(b.id); if (!v) return res(false, 'id inconnu'); v.enqueue({ kind: 'build', site: +b.site }); return res(true); }
      case 'cancel': { const s = c.building(+b.site); if (!s) return res(false, 'bâtiment inconnu'); return res(c.cancelSite(s)); }
      case 'floor': { const s = c.building(+b.site); if (!s) return res(false, 'bâtiment inconnu'); return res(true, c.startFloor(s)); }
      case 'furniture': { const s = c.building(+b.site); if (!s) return res(false, 'bâtiment inconnu'); return res(true, c.placeFurniture(s, +b.slot, b.item)); }
      case 'occupation': { const v = V(b.id); if (!v) return res(false, 'id inconnu'); v.occupation = b.occ; return res(true); }
      case 'talk': { const v = V(b.id); if (!v) return res(false, 'id inconnu'); v.enqueue({ kind: 'talk', npc: +b.npc, what: b.what }); return res(true); }
      case 'fight': { const v = V(b.id); if (!v) return res(false, 'id inconnu'); v.interrupt({ kind: 'fight', target: +b.npc }); return res(true); }
      case 'attack': { const v = V(b.id); if (!v) return res(false, 'id inconnu'); v.interrupt({ kind: 'attack', wolf: +b.beast }); return res(true); }
      case 'raid': { const v = V(b.id); if (!v) return res(false, 'id inconnu'); v.enqueue({ kind: 'raid', den: +b.den }); return res(true); }
      case 'eat': case 'sleep': { const v = V(b.id); if (!v) return res(false, 'id inconnu'); v.interrupt({ kind: b.action }); return res(true); }
      case 'clear': { const v = V(b.id); if (!v) return res(false, 'id inconnu'); v.clear(); return res(true); }
      case 'visit': { const v = V(b.id); if (!v) return res(false, 'id inconnu'); if (!c.sites.some((x) => x.id === +b.site)) return res(false, 'lieu inconnu'); v.enqueue({ kind: 'visit', site: +b.site }); return res(true); }
      case 'upgrade_building': { const s = c.building(+b.site); if (!s) return res(false, 'bâtiment inconnu'); const m = c.upgradeBuilding(s); if (!s.built) c.villagers.filter((v) => v.recruited && v.occupation === 'build')[0]?.enqueue({ kind: 'build', site: s.id }); return res(true, m); }
      case 'equip': { const v = V(b.id); if (!v) return res(false, 'id inconnu'); if (b.auto) { v.gearLock = false; c.distributeGear(); return res(true, 'équipement automatique'); } if (!['weapon', 'armor', 'bag', 'trinket'].includes(b.part)) return res(false, 'part inconnue'); if (b.item && !(c.armory[b.item] > 0)) return res(false, 'pas en réserve'); if (b.part === 'weapon' && b.item && ['magestaff', 'grimoire'].includes(b.item) && v.cls !== 'mage') return res(false, 'réservé aux mages'); if (b.part === 'weapon' && b.item && b.item === 'sceptre' && v.cls !== 'cleric') return res(false, 'réservé aux clercs'); c.stow(v, b.part); if (b.item) c.equip(v, b.part, b.item); v.gearLock = true; v.applyPerks(); return res(true, `${b.part} = ${v[b.part]}`); }
      case 'enchant': { const v = V(b.id); if (!v) return res(false, 'id inconnu'); const can = c.villagers.some((x) => x.recruited && x.cls === 'mage') && c.buildings.some((x) => x.type === 'arcane' && x.built && x.owner === undefined); if (!can) return res(false, 'il faut un mage et une Tour arcanique'); const cost = b.kind === 'ward' ? { mana: 2 } : b.kind === 'flame' ? { mana: 2, gem: 1 } : b.kind === 'light' ? { mana: 2, resin: 1 } : null; if (!cost) return res(false, 'kind = flame|light|ward'); if (b.kind === 'ward' ? !v.armor : !v.weapon) return res(false, 'rien à enchanter'); if (!c.spend(cost)) return res(false, 'il manque des ressources'); if (b.kind === 'ward') v.ward = true; else v.enchant = b.kind; return res(true, `enchanté : ${b.kind}`); }
      case 'leader': { if (!['steward', 'sage', 'captain', 'artisan'].includes(b.role)) return res(false, 'rôle inconnu'); if (b.id !== null && !V(b.id)) return res(false, 'id inconnu'); c.council.appoint(b.role, b.id === null ? null : +b.id); return res(true, `leaders : ${JSON.stringify(c.council.leaders)}`); }
      case 'research': return res(true, c.startResearch(b.tech));
      case 'upgrade': return res(true, c.upgradeTier());
      case 'tool': return res(true, c.orderTool(b.tool));
      case 'perk': { const v = V(b.id); if (!v) return res(false, 'id inconnu'); if (!['quick', 'abundance', 'backpack', 'stomach', 'sleeper', 'tireless', 'brawler', 'thickskin', 'hunter', 'handy', 'carrier', 'thrifty'].includes(b.perk)) return res(false, 'talent inconnu'); return res(true, v.buyPerk(b.perk)); }
      case 'specperk': { const v = V(b.id); if (!v) return res(false, 'id inconnu'); return res(true, v.buyClassPerk(b.node)); }
      default: return res(false, 'action inconnue (voir /help)');
    } } catch (e) { return res(false, `paramètre invalide : ${e.message}`); }
  }, body);

  const advance = async (hours) => {
    hours = Number(hours); hours = Math.max(0, Math.min(48, Number.isFinite(hours) ? hours : 1));
    const steps = Math.round((hours * 50000) / 200);
    await ev((steps) => { const c = window.__colony; for (let i = 0; i < steps; i++) c.update(200); }, steps);
    return state();
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', async () => {
      try {
        const data = body ? JSON.parse(body) : {};
        let out;
        if (url.pathname === '/state') out = await state();
        else if (url.pathname === '/look' && ['x', 'y', 'r', 'z'].some((k) => url.searchParams.has(k) && !Number.isFinite(+url.searchParams.get(k)))) out = { error: 'x, y, r, z doivent être des nombres' };
        else if (url.pathname === '/look') out = await look(+(url.searchParams.get('x') ?? 40), +(url.searchParams.get('y') ?? 30), Math.min(30, +(url.searchParams.get('r') ?? 10)), +(url.searchParams.get('z') ?? 0));
        else if (url.pathname === '/sites' && !url.searchParams.get('type')) out = { error: 'paramètre type requis (ex. /sites?type=hut)' };
        else if (url.pathname === '/sites') out = await sites(url.searchParams.get('type'), url.searchParams.has('x') ? +url.searchParams.get('x') : NaN, url.searchParams.has('y') ? +url.searchParams.get('y') : NaN);
        else if (url.pathname === '/help') out = HELP;
        else if (url.pathname === '/cmd' && data.action === 'save') { await ev(() => window.__game.scene.getScene('game').save()); await page.goto(`${GAME}/`); await page.waitForFunction(() => window.__colony && window.__game?.scene.getScene('ui')?.sys.isActive()); await ev(() => { window.__game.registry.set('speed', 0); window.__msgs = []; window.__game.events.on('toast', (m) => window.__msgs.push(`[${window.__colony.clock.label()}] ${m}`)); }); out = { ok: true, info: 'sauvegardé et rechargé' }; }
        else if (url.pathname === '/cmd') out = await cmd(data);
        else if (url.pathname === '/advance') out = await advance(data.hours ?? url.searchParams.get('hours'));
        else out = { error: 'route inconnue', routes: ['/state', '/look', '/sites', '/help', '/cmd', '/advance'] };
        const errs = errors.splice(0);
        if (errs.length) out = { ...out, JS_ERRORS: errs };
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(out));
      } catch (e) {
        res.writeHead(500, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: String(e.message || e), JS_ERRORS: errors.splice(0) }));
      }
    });
  });
  server.listen(PORT, () => console.log(`Serveur de jeu prêt sur http://localhost:${PORT} (monde ${q.get('seed')})`));
})();
