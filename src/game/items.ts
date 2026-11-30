export type Item = "wood" | "stone" | "food" | "iron" | "gold" | "meal" | "hide";
export const ITEM_LIST: Item[] = ["wood", "stone", "food", "meal", "iron", "gold", "hide"];

export const ITEMS: Record<Item, { name: string; icon: string; stack: number }> = {
  wood: { name: "bois", icon: "icon-wood", stack: 20 },
  stone: { name: "pierre", icon: "icon-stone", stack: 20 },
  food: { name: "nourriture", icon: "icon-food", stack: 20 },
  iron: { name: "fer", icon: "icon-iron", stack: 20 },
  gold: { name: "or", icon: "icon-gold", stack: 20 },
  meal: { name: "repas", icon: "icon-meal", stack: 20 },
  hide: { name: "peaux", icon: "icon-hide", stack: 20 },
};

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

  stack(item: Item) {
    return Math.round(ITEMS[item].stack * this.stackMul);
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

/** Stock du village : la somme des entrepôts, avec une capacité totale. */
export class Stock {
  items: Record<Item, number> = { wood: 0, stone: 0, food: 0, iron: 0, gold: 0, meal: 0, hide: 0 };

  constructor(private capacity: () => number) {}

  total() {
    return ITEM_LIST.reduce((s, i) => s + this.items[i], 0);
  }

  cap() {
    return this.capacity();
  }

  free() {
    return Math.max(0, this.capacity() - this.total());
  }

  /** Dépose et renvoie ce qui ne rentre pas (entrepôts pleins). */
  add(bag: Bag): Bag {
    const left: Bag = {};
    for (const i of ITEM_LIST) {
      const n = bag[i] ?? 0;
      if (n <= 0) continue;
      const k = Math.min(n, this.free());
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
