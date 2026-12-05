export type Item = "wood" | "stone" | "food" | "iron" | "gold" | "meal" | "hide" | "plank" | "block" | "fang" | "resin" | "gem" | "mana" | "herb" | "potion";
export const ITEM_LIST: Item[] = ["wood", "plank", "stone", "block", "food", "meal", "iron", "gold", "hide", "fang", "resin", "herb", "potion", "gem", "mana"];

export const ITEMS: Record<Item, { name: string; icon: string; stack: number }> = {
  wood: { name: "bois", icon: "icon-wood", stack: 20 },
  stone: { name: "pierre", icon: "icon-stone", stack: 20 },
  food: { name: "nourriture", icon: "icon-food", stack: 20 },
  iron: { name: "fer", icon: "icon-iron", stack: 20 },
  gold: { name: "or", icon: "icon-gold", stack: 20 },
  meal: { name: "repas", icon: "icon-meal", stack: 20 },
  hide: { name: "peaux", icon: "icon-hide", stack: 20 },
  plank: { name: "planches", icon: "icon-plank", stack: 20 },
  block: { name: "pierre taillée", icon: "icon-block", stack: 20 },
  fang: { name: "crocs", icon: "icon-fang", stack: 20 },
  resin: { name: "résine", icon: "icon-resin", stack: 20 },
  gem: { name: "gemmes", icon: "icon-gem", stack: 10 },
  mana: { name: "cristaux de mana", icon: "icon-mana", stack: 10 },
  herb: { name: "herbes médicinales", icon: "icon-herb", stack: 20 },
  potion: { name: "potions de soin", icon: "icon-potion", stack: 10 },
};

/**
 * Catégories de stockage : chaque entrepôt spécialisé n'accepte que la sienne,
 * les entrepôts ordinaires (« general ») acceptent tout.
 */
export type StoreKind = "wood" | "stone" | "food" | "goods";
export const STORE_KINDS: StoreKind[] = ["wood", "stone", "food", "goods"];
export const storeKindOf = (i: Item): StoreKind => (i === "wood" || i === "plank" ? "wood" : i === "stone" || i === "block" ? "stone" : i === "food" || i === "meal" ? "food" : "goods");
export type Caps = Record<StoreKind | "general", number>;
/** Ressources concentrées : 1 unité vaut 3 bruts (et ne prend qu'une place). */
export const CONCENTRATE: Partial<Record<Item, { from: Item; n: number }>> = { plank: { from: "wood", n: 3 }, block: { from: "stone", n: 3 } };

/** Un lot de ressources, ex. { wood: 12, stone: 4 }. */
export type Bag = Partial<Record<Item, number>>;

export function bagIsEmpty(bag: Bag) {
  return ITEM_LIST.every((i) => !bag[i]);
}

export function bagToString(bag: Bag) {
  return ITEM_LIST.filter((i) => bag[i])
    .map((i) => `${bag[i]} ${ITEMS[i].name}`)
    .join(", ");
}

export interface Slot {
  item: Item;
  n: number;
}

/** Inventaire d'un personnage : nombre d'emplacements limité, piles plafonnées. */
export class Inventory {
  slots: (Slot | null)[];
  /** Multiplicateur de taille des piles (talent Porteur). */
  stackMul = 1;

  constructor(size = 8) {
    this.slots = Array.from({ length: size }, () => null);
  }

  /** Bonus de pile par ressource (besace de mineur). */
  itemMul: Partial<Record<Item, number>> = {};

  stack(item: Item) {
    return Math.round(ITEMS[item].stack * this.stackMul * (this.itemMul[item] ?? 1));
  }

  space(item: Item) {
    const max = this.stack(item);
    return this.slots.reduce((s, sl) => s + (sl === null ? max : sl.item === item ? max - sl.n : 0), 0);
  }

  canAdd(item: Item, n: number) {
    return this.space(item) >= n;
  }

  /** Ajoute et renvoie ce qui n'a pas pu rentrer. */
  add(item: Item, n: number) {
    const max = this.stack(item);
    for (const sl of this.slots) {
      if (n <= 0) break;
      if (sl && sl.item === item && sl.n < max) {
        const k = Math.min(n, max - sl.n);
        sl.n += k;
        n -= k;
      }
    }
    for (let i = 0; i < this.slots.length && n > 0; i++) {
      if (this.slots[i] === null) {
        const k = Math.min(n, max);
        this.slots[i] = { item, n: k };
        n -= k;
      }
    }
    return n;
  }

  addBag(bag: Bag): Bag {
    const left: Bag = {};
    for (const i of ITEM_LIST) {
      const n = bag[i] ?? 0;
      if (n > 0) {
        const l = this.add(i, n);
        if (l > 0) left[i] = l;
      }
    }
    return left;
  }

  count(item: Item) {
    return this.slots.reduce((s, sl) => s + (sl && sl.item === item ? sl.n : 0), 0);
  }

  /** Retire jusqu'à n unités, renvoie le nombre retiré. */
  remove(item: Item, n: number) {
    let removed = 0;
    for (let i = this.slots.length - 1; i >= 0 && removed < n; i--) {
      const sl = this.slots[i];
      if (sl && sl.item === item) {
        const k = Math.min(sl.n, n - removed);
        sl.n -= k;
        removed += k;
        if (sl.n === 0) this.slots[i] = null;
      }
    }
    return removed;
  }

  /** Ce que l'inventaire contient parmi `bag` (plafonné aux quantités demandées). */
  subset(bag: Bag): Bag {
    const out: Bag = {};
    for (const i of ITEM_LIST) {
      const n = Math.min(bag[i] ?? 0, this.count(i));
      if (n > 0) out[i] = n;
    }
    return out;
  }

  isEmpty() {
    return this.slots.every((s) => s === null);
  }

  takeAll(): Bag {
    const out: Bag = {};
    for (const sl of this.slots) if (sl) out[sl.item] = (out[sl.item] ?? 0) + sl.n;
    this.slots = this.slots.map(() => null);
    return out;
  }

  clear() {
    this.slots = this.slots.map(() => null);
  }
}

/**
 * Stock du village : entrepôts ordinaires (tout) + entrepôts spécialisés (une catégorie).
 * Une catégorie remplit d'abord ses entrepôts spécialisés, puis déborde dans les ordinaires.
 */
export class Stock {
  items: Record<Item, number> = Object.fromEntries(ITEM_LIST.map((i) => [i, 0])) as Record<Item, number>;

  constructor(private capacity: () => Caps) {}

  total() {
    return ITEM_LIST.reduce((s, i) => s + this.items[i], 0);
  }

  caps() {
    return this.capacity();
  }

  cap() {
    const c = this.capacity();
    return c.general + STORE_KINDS.reduce((n, k) => n + c[k], 0);
  }

  used(k: StoreKind) {
    return ITEM_LIST.reduce((n, i) => n + (storeKindOf(i) === k ? this.items[i] : 0), 0);
  }

  /** Places ordinaires encore libres (après débordement de toutes les catégories). */
  private generalFree(c = this.capacity()) {
    const overflow = STORE_KINDS.reduce((n, k) => n + Math.max(0, this.used(k) - c[k]), 0);
    return Math.max(0, c.general - overflow);
  }

  /** Places libres pour une ressource donnée. */
  freeFor(i: Item) {
    const c = this.capacity();
    const k = storeKindOf(i);
    return Math.max(0, c[k] - this.used(k)) + this.generalFree(c);
  }

  /** Une catégorie occupe déjà 40 % des entrepôts ordinaires (ou plus de place) : on arrête d'en produire. */
  crowded(i: Item) {
    const c = this.capacity();
    const k = storeKindOf(i);
    return this.freeFor(i) <= 0 || Math.max(0, this.used(k) - c[k]) >= c.general * 0.4;
  }

  /** Les catégories débordent plus que les places ordinaires (stock au-delà de sa capacité). */
  overflowing() {
    const c = this.capacity();
    return STORE_KINDS.reduce((n, k) => n + Math.max(0, this.used(k) - c[k]), 0) > c.general;
  }

  /** Un lot rentre-t-il entièrement ? */
  fits(bag: Bag) {
    const saved = { ...this.items };
    const left = this.add(bag);
    this.items = saved;
    return bagIsEmpty(left);
  }

  /** Au moins une de ces ressources a encore de la place. */
  acceptsAny(items: Item[]) {
    return items.some((i) => this.freeFor(i) > 0);
  }

  free() {
    const c = this.capacity();
    return STORE_KINDS.reduce((n, k) => n + Math.max(0, c[k] - this.used(k)), 0) + this.generalFree(c);
  }

  /** Dépose et renvoie ce qui ne rentre pas (entrepôts pleins). */
  add(bag: Bag): Bag {
    const left: Bag = {};
    for (const i of ITEM_LIST) {
      const n = bag[i] ?? 0;
      if (n <= 0) continue;
      const k = Math.min(n, this.freeFor(i));
      this.items[i] += k;
      if (n - k > 0) left[i] = n - k;
    }
    return left;
  }

  has(bag: Bag) {
    return ITEM_LIST.every((i) => this.items[i] >= (bag[i] ?? 0));
  }

  missing(bag: Bag): Bag {
    const out: Bag = {};
    for (const i of ITEM_LIST) {
      const m = (bag[i] ?? 0) - this.items[i];
      if (m > 0) out[i] = m;
    }
    return out;
  }

  subset(bag: Bag): Bag {
    const out: Bag = {};
    for (const i of ITEM_LIST) {
      const n = Math.min(bag[i] ?? 0, this.items[i]);
      if (n > 0) out[i] = n;
    }
    return out;
  }

  take(bag: Bag): Bag {
    const out = this.subset(bag);
    for (const i of ITEM_LIST) this.items[i] -= out[i] ?? 0;
    return out;
  }
}
