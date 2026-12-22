/**
 * The modifiers a screen read is matched to: those of the last item checked that can get some
 * (not currency or an omen), or else of the base named on screen (the Well of Souls shows the
 * item's tooltip), or else of every kind of item.
 */
import { parseItem, type ParsedItem } from "./parser";
import { desecratedMods, possibleMods, type ModData, type ModFamily } from "./possible-mods";
import type { ScreenLine } from "./screen-read";

const shape = (s: string) => s.toLowerCase().replace(/[’']/g, "").replace(/[^a-z]+/g, " ").trim();

/** A Rare of this base, for its modifier pool only. */
function stubItem(baseName: string): ParsedItem | null {
  return parseItem(["Item Class: Unknown", "Rarity: Rare", "Screen Read", baseName, "--------", "Item Level: 100"].join("\n"));
}

/** Regular and desecrated families an item can get (item level not applied: see ScreenReadView). */
function familiesOf(item: ParsedItem, data: ModData): ModFamily[] {
  const anyLevel = { ...item, itemLevel: 100 };
  const pool = desecratedMods(anyLevel, data) ?? possibleMods(anyLevel, data);
  return pool ? [...pool.prefixes, ...pool.suffixes] : [];
}

let everyKind: ModFamily[] | undefined;
/** One base of each item class: every family, once (by its best tier's text). */
function allFamilies(data: ModData): ModFamily[] {
  if (everyKind) return everyKind;
  const seen = new Map<string, ModFamily>();
  const classes = new Set<string>();
  for (const [name, base] of Object.entries(data.bases)) {
    if (classes.has(base.itemClass)) continue;
    classes.add(base.itemClass);
    const stub = stubItem(name);
    if (!stub) continue;
    for (const f of familiesOf(stub, data)) {
      const key = (f.allTiers[0] ?? f.tiers[0])?.text;
      if (key && !seen.has(key)) seen.set(key, f);
    }
  }
  return (everyKind = [...seen.values()]);
}

/**
 * Whether an item has a modifier pool a screen read can use. Currency, omens, gems… have none:
 * checking one (an omen before the Well of Souls) must not become the screen read's item.
 */
export function hasModPool(item: ParsedItem, data: ModData): boolean {
  return familiesOf(item, data).length > 0;
}

/**
 * The item a screen read is about: the one shown if it can get modifiers, else the last one
 * checked that could; null when neither could (the base named on screen is used instead).
 */
export function screenItem(shown: ParsedItem | null, last: ParsedItem | null, data: ModData): ParsedItem | null {
  if (shown && hasModPool(shown, data)) return shown;
  return last && hasModPool(last, data) ? last : null;
}

export function screenFamilies(item: ParsedItem | null, lines: ScreenLine[], data: ModData): ModFamily[] {
  // An item without a modifier pool (currency, omen…) falls back to the base on screen.
  const own = item ? familiesOf(item, data) : [];
  if (own.length) return own;
  const bases = new Map(Object.keys(data.bases).map((name) => [shape(name), name]));
  for (const line of lines) {
    const name = bases.get(shape(line.text));
    const stub = name ? stubItem(name) : null;
    if (stub) return familiesOf(stub, data);
  }
  return allFamilies(data);
}
