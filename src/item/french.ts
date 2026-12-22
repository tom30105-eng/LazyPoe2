// French and Spanish game clients: resolve localized bases and mods to canonical English.
// The FrenchData/resolveFrench names remain for compatibility with existing callers.
// Texts come from Exiled Exchange 2's data (MIT), built from the game and the official trade API.

import type { ParsedItem } from "./parser";
import type { ModData, ModDef } from "./possible-mods";

export interface FrenchData {
  /** Localized base name -> English base name. */
  bases: Record<string, string>;
  /** English name (currency, omen, essence, bone…) -> localized name. */
  names: Record<string, string>;
  /** Localized stat key -> English stat key (see statKey). */
  toEnglish: Record<string, string>;
  /** English stat key -> localized text, with "#" for each value (legacy field name). */
  toFrench: Record<string, string>;
}

/** Stat text with every number or range as "#", for matching across languages (same as the data script). */
export function statKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[+-]?\(?\d+(?:[.,]\d+)?(?:\s*[-–—]\s*[+-]?\d+(?:[.,]\d+)?)?\)?(?:\([^)]*\))?/g, "#")
    .replace(/[+-]#/g, "#")
    .replace(/\s+/g, " ")
    .trim();
}

/** zh-TW stat key: statKey without any spaces. Taiwanese client lines have none ("+121(120-139)最大生命"),
 * EE2 cmn-Hant matchers sometimes do ("# 工藝詞綴 "). Used by the data script and the resolver alike. */
export const zhTwStatKey = (text: string): string => statKey(text.normalize("NFC")).replace(/\s+/g, "");

/** English item class as shown in game, from the mod data's class (French items only). */
const CLASS_LABELS: Record<string, string> = {
  Jewel: "Jewels",
  Map: "Waystones",
  LifeFlask: "Life Flasks",
  ManaFlask: "Mana Flasks",
  UtilityFlask: "Charms",
  TowerAugmentation: "Tablet",
  AssassinCoin: "Coins",
  Staff: "Staves",
  Warstaff: "Quarterstaves",
  TrapTool: "Traps",
  TowerShield: "Shields",
  CrestShield: "Shields",
  Targe: "Shields",
  Buckler: "Bucklers",
  Focus: "Foci",
  "Body Armour": "Body Armours",
  Gloves: "Gloves",
  Boots: "Boots",
};
export const classLabel = (repoeClass: string) => CLASS_LABELS[repoeClass] ?? `${repoeClass}s`;

/** English base of a French name line (magic items wrap it with affix names). */
function englishBase(label: string, fr: FrenchData): string | undefined {
  if (fr.bases[label]) return fr.bases[label];
  let best: string | undefined;
  for (const name of Object.keys(fr.bases)) {
    if (label.includes(name) && (!best || name.length > best.length)) best = name;
  }
  return best && fr.bases[best];
}

/** Mods of a base, by kind and stat keys of their lines. */
function familyOf(pool: ModDef[], kind: string, keys: string[]): ModDef[] {
  const wanted = keys.join("\n");
  return pool
    .filter((d) => d.kind === kind && d.text.split("\n").map(statKey).join("\n") === wanted)
    .sort((a, b) => b.level - a.level);
}

/**
 * Rewrites a localized item in place so the rest of the app can use it: English base, item class
 * and affix names (found from the stat texts and the tier). Display texts stay in the copied language.
 */
export function resolveFrench(item: ParsedItem, data: ModData): ParsedItem {
  const fr = item.language === "es" ? data.es : data.fr;
  if (!(["fr", "es"].includes(item.language ?? "")) || !fr) return item;
  const base = englishBase(item.baseType, fr);
  if (!base) return item;
  item.baseLabel = item.baseType;
  item.baseType = base;
  item.itemClass = classLabel(data.bases[base]?.itemClass ?? item.itemClass);
  const pool = [...data.mods, ...data.desecrated];
  for (const mod of item.mods) {
    if (mod.kind !== "prefix" && mod.kind !== "suffix") continue;
    const keys = mod.lines.map((l) => fr.toEnglish[statKey(l)] ?? statKey(l));
    const family = familyOf(pool, mod.kind, keys);
    const def = mod.tier ? family[mod.tier - 1] : family[0];
    if (def) mod.name = def.name;
  }
  return item;
}

/** Values of an English mod text ("+(80-89)", "48", "(1-4)"…), in order. */
export const statValues = (text: string) =>
  text.match(/[+-]?\(?\d+(?:[.,]\d+)?(?:\s*[-–—]\s*[+-]?\d+(?:[.,]\d+)?)?\)?(?:\([^)]*\))?/g) ?? [];

/** French version of an English mod text (each line), or the English text when unknown. */
export function frenchModText(text: string, fr: FrenchData | undefined): string {
  if (!fr) return text;
  return text
    .split("\n")
    .map((line) => {
      const template = fr.toFrench[statKey(line)];
      if (!template) return line;
      const v = statValues(line);
      let i = 0;
      return template.replace(/#/g, () => v[i++] ?? "#");
    })
    .join("\n");
}
