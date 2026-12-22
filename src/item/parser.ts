// Parser for the text Path of Exile 2 puts on the clipboard, in English, French, Spanish or Traditional Chinese.
// Supports the advanced copy (Ctrl+Alt+C), which annotates each modifier
// with its affix type, name, tier and tags. A French item keeps its French texts
// for display; french.ts then finds its English base and mod names.

import { parseWeaponStats, type WeaponStats } from "./weapon";
import confirmedZhTw from "../data/zh-tw-confirmed.json";
import kalguuran from "../data/kalguuran-skills.json";

export type ModKind = "prefix" | "suffix" | "implicit" | "unique" | "other";

export interface ParsedMod {
  kind: ModKind;
  /** Extra words before "Prefix/Suffix Modifier", e.g. "Desecrated". */
  qualifier?: string;
  /** Canonical identity when verified against bundled data. */
  canonicalId?: string;
  /** Copied affix name when resolved to a canonical name. */
  nameLabel?: string;
  /** Affix name, e.g. "Minstrel's". */
  name?: string;
  tier?: number;
  tags: string[];
  /** Stat lines, as shown in game (a hybrid mod has several). */
  lines: string[];
}

export type GameLanguage = "en" | "fr" | "es" | "zh-TW";

export interface Defences {
  armour?: number;
  evasion?: number;
  energyShield?: number;
}

/** Defence lines of the properties section, English or French. */
const DEFENCE_LINES: [keyof Defences, RegExp][] = [
  ["armour", /^(?:Armour|Armadura|Armure) ?: (\d+)/],
  ["evasion", /^(?:Evasion Rating|Índice de evasión|Score d['’][ée]vasion|[ÉE]vasion) ?: (\d+)/],
  ["energyShield", /^(?:Energy Shield|Escudo de energía|Bouclier d['’][ée]nergie) ?: (\d+)/],
];

export interface ParsedItem {
  /** Language of the game client that copied the item. */
  language?: GameLanguage;
  /** zh-TW only: which data identified the item (validated POE2DB pairs, or bundled EE2 texts like FR/ES). */
  zhTwSource?: "poe2db" | "ee2";
  /** Item class as shown in game (in the game's language). */
  itemClassLabel?: string;
  /** Base name as shown in game, for French items. */
  baseLabel?: string;
  itemClass: string;
  rarity: string;
  /** Rare/unique name. Undefined for normal and magic items. */
  name?: string;
  /** Base type for normal/rare/unique items; full name line for magic items. */
  baseType: string;
  itemLevel?: number;
  /** "Requires: Level 61": the character level needed to use it. */
  requiredLevel?: number;
  quality?: number;
  /** Catalyst category as copied, distinct from ordinary equipment quality. */
  qualityType?: string;
  /** Socket count only; clipboard S markers do not identify the installed augments. */
  augmentSockets?: number;
  gem?: { kind: "skill" | "support"; level?: number; supportSockets?: number; kalguuran?:boolean; augmentedLevel?:boolean };
  corrupted: boolean;
  /** Sanctified (Omen of Sanctification) or Mirrored: can't be modified any more. */
  sanctified?: boolean;
  mirrored?: boolean;
  unidentified: boolean;
  /** Tier shown on some unidentified items, e.g. "Unidentified (Tier 2)"; gone once identified. */
  unidentifiedTier?: number;
  /** True when the text comes from the advanced copy (Ctrl+Alt+C). */
  isAdvancedCopy: boolean;
  runes: string[];
  enchants: string[];
  /** "Grants Skill: Level 17 Withering Presence" lines (some uniques), outside the modifiers. */
  grantedSkills?: string[];
  grantedSkillLevels?: { name: string; level: number }[];
  /** Allocated notables outside the modifiers (Distorted Amulet). Anointed ones are in `enchants`. */
  allocations?: string[];
  mods: ParsedMod[];
  /** Standalone equipment description copied after the modifiers. */
  footer?: string[];
  /** Damage and attack speed, for weapons. */
  weapon?: WeaponStats;
  /** Armour, evasion and energy shield as shown (quality and the item's mods included). */
  defences?: Defences;
  /** The properties section's lines as shown ("Monster Pack Size: +17% (augmented)"…). */
  properties?: string[];
  /** Stackable items (currency, essences…): how many are in the stack. */
  stackSize?: number;
}

export const SECTION_SEPARATOR = "--------";

const MOD_HEADER =
  /^\{ (?:(.+?) )?(Prefix|Suffix|Implicit|Unique) Modifier(?: "([^"]*)")?(?: \((?:Tier|Rank): (\d+)\))?(?: [—–-] (.+?))? \}$/;

/** Words of the copied text, per game language. */
interface Labels {
  itemClass: RegExp;
  rarity: RegExp;
  itemLevel: RegExp;
  quality?: RegExp;
  corrupted: string;
  sanctified?: string;
  mirrored?: string;
  unidentified?: string;
  rarities: Record<string, string>;
}

const LABELS: Record<GameLanguage, Labels> = {
  "zh-TW": {
    itemClass: /^物品種類[:：] *(\S.*)$/,
    rarity: /^稀有度[:：] *(\S.*)$/,
    itemLevel: /^物品等級[:：] *(\d+)$/,
    corrupted: "已汙染",
    rarities: { 普通: "Normal", 魔法: "Magic", 稀有: "Rare", 傳奇: "Unique" },
  },
  en: {
    itemClass: /^Item Class: (.+)$/,
    rarity: /^Rarity: (.+)$/,
    itemLevel: /^Item Level: (\d+)/,
    quality: /^Quality: \+(\d+)%/,
    corrupted: "Corrupted",
    sanctified: "Sanctified",
    mirrored: "Mirrored",
    unidentified: "Unidentified",
    rarities: {},
  },
  es: {
    itemClass: /^Clase de objeto: (.+)$/, rarity: /^Rareza: (.+)$/,
    itemLevel: /^Nivel de objeto: (\d+)/, quality: /^Calidad: \+(\d+)%/,
    corrupted: "Corrupto", sanctified: "Santificado", mirrored: "Reflejado", unidentified: "Sin identificar",
    rarities: { Normal: "Normal", Mágico: "Magic", Raro: "Rare", Único: "Unique" },
  },
  fr: {
    itemClass: /^Classe d['’]objet ?: (.+)$/,
    rarity: /^Raret[ée] ?: (.+)$/,
    itemLevel: /^Niveau de l['’]objet ?: (\d+)/,
    quality: /^Qualit[ée] ?: \+(\d+)%/,
    corrupted: "Corrompu",
    sanctified: "Sanctifié",
    mirrored: "Reflété",
    unidentified: "Non identifié",
    rarities: { Normal: "Normal", Magique: "Magic", Rare: "Rare", Unique: "Unique" },
  },
};

/**
 * Localized modifier header, e.g. { Préfixe : « Name » (Palier : 7) — Vie }. Read loosely
 * (words in any order), since the exact layout varies with the qualifiers.
 */
function localizedModHeader(line: string): RegExpExecArray | null {
  const outer = /^\{ (.+) \}$/.exec(line);
  if (!outer) return null;
  const [body, tags] = outer[1].split(" — ");
  const kind = /pr[ée]fixe|prefijo/i.test(body)
    ? "Prefix"
    : /suffixe|sufijo/i.test(body)
      ? "Suffix"
      : /implicite|implícito/i.test(body)
        ? "Implicit"
        : /unique|único/i.test(body)
          ? "Unique"
          : undefined;
  if (!kind) return null;
  const qualifiers = [
    /fissur[ée]|fracturado/i.test(body) ? "Fractured" : "",
    /profan[ée]|profanado/i.test(body) ? "Desecrated" : "",
    /artisanat|fabricación/i.test(body) ? "Crafted" : "",
  ].filter(Boolean);
  const name = /[«"]\s*([^»"]+?)\s*[»"]/.exec(body)?.[1];
  const tier = /(?:Palier|Rang|Grado) ?: ?(\d+)/.exec(body)?.[1];
  const match = [line, qualifiers.join(" ") || undefined, kind, name, tier, tags] as unknown as RegExpExecArray;
  return match;
}

export function parseItem(text: string): ParsedItem | null {
  const lines = text.replace(/\r/g, "").split("\n").map((l) => l.trimEnd());
  const sections: string[][] = [];
  let current: string[] = [];
  for (const line of lines) {
    if (line === SECTION_SEPARATOR) {
      sections.push(current);
      current = [];
    } else if (line !== "") {
      current.push(line);
    }
  }
  sections.push(current);

  const header = sections[0] ?? [];
  const language = (Object.keys(LABELS) as GameLanguage[]).find((lang) => header.some((l) => LABELS[lang].itemClass.test(l))) ??
    (header.includes("Rarity: Gem") && sections.some(s=>s.some(l=>l.startsWith("Place one or more Skill Gems into this Meta Gem"))) ? "en" : undefined);
  if (!language) return null;
  const labels = LABELS[language];
  const find = (re: RegExp) => header.map((l) => re.exec(l)?.[1]).find(Boolean)?.trim();
  const itemClass = find(labels.itemClass) ?? (header.includes("Rarity: Gem") ? "Skill Gems" : undefined);
  const rarityText = find(labels.rarity);
  if (!itemClass || !rarityText) return null;
  const rarity = labels.rarities[rarityText] ?? rarityText;
  if (language === "zh-TW") {
    const levels = sections.slice(1).flat().filter((line) => /^物品等級[:：]/.test(line));
    if (!Object.prototype.hasOwnProperty.call(labels.rarities, rarityText) ||
        header.filter((line) => labels.itemClass.test(line)).length !== 1 ||
        header.filter((line) => labels.rarity.test(line)).length !== 1 ||
        levels.length > 1 || levels.some((line) => !labels.itemLevel.test(line))) return null;
  }

  const nameLines = header.filter((l) => !labels.itemClass.test(l) && !labels.rarity.test(l));
  const item: ParsedItem = {
    language,
    itemClassLabel: itemClass,
    itemClass,
    rarity,
    name: nameLines.length >= 2 ? nameLines[0] : undefined,
    baseType: nameLines[nameLines.length - 1] ?? "",
    corrupted: false,
    unidentified: false,
    isAdvancedCopy: false,
    runes: [],
    enchants: [],
    mods: [],
  };
  if(["Skill Gems","Support Gems"].includes(itemClass)) item.gem={kind:itemClass==="Support Gems"?"support":"skill"};
  if(item.gem?.kind==="skill" && kalguuran.skills.includes(item.baseType)) item.gem.kalguuran=true;

  const lastSection = sections.length - 1 - [...sections].reverse().findIndex((section) => section.length > 0);
  for (const [index, section] of sections.entries()) {
    if (index === 0) continue;
    if (language === "zh-TW") {
      if (index === lastSection && section.length === 1 && confirmedZhTw.bases.some((base) => base.footer === section[0])) {
        item.footer = section;
      } else {
        parseZhTwSection(section, item, labels);
      }
    } else parseSection(section, item, labels);
  }
  // The properties section comes first, before any modifier.
  if (sections[1] && !sections[1].some((l) => /^\{ /.test(l))) item.properties = [...sections[1]];
  item.weapon = sections[1] ? parseWeaponStats(sections[1]) : undefined;
  for (const line of sections[1] ?? []) {
    for (const [key, re] of DEFENCE_LINES) {
      const m = re.exec(line.trim());
      if (m) (item.defences ??= {})[key] = Number(m[1]);
    }
  }
  return item;
}

// Syntax observed in public clipboard reports; a recognised header alone is not a mod identity.
const ZH_TW_MOD_HEADER =
  /^\{ *((?:(?:已工藝|已褻瀆|已破裂) +)*)(前綴|後綴|固定詞綴|傳奇詞綴)(?: +"([^"]+)")? *(?:\(階層[:：] *([1-9]\d*)\))?(?: +[—–-] +(.+?))? *\}$/;
// Qualifiers seen on Taiwanese client copies, as the EN header words before "Prefix/Suffix Modifier".
const ZH_TW_QUALIFIERS: Record<string, string> = { 已工藝: "Crafted", 已褻瀆: "Desecrated", 已破裂: "Fractured" };
const ZH_TW_MOD_KINDS: Record<string, ModKind> = {
  前綴: "prefix", 後綴: "suffix", 固定詞綴: "implicit", 傳奇詞綴: "unique",
};

function parseZhTwSection(section: string[], item: ParsedItem, labels: Labels): void {
  // Observed Taiwanese client property/requirements blocks (EE2 issue #69).
  // Only consume an entire recognized metadata section before the item level.
  if (item.itemLevel === undefined && !section.some(line => line.startsWith("{"))) {
    const suffix = "(?: \\(augmented\\))?";
    const property = new RegExp(`^(?:品質(?:[（(][^）)]+詞綴[）)])?[:：] *\\+\\d+%|物理傷害: \\d+-\\d+|暴擊率: \\d+(?:\\.\\d+)?%|每秒攻擊次數: \\d+(?:\\.\\d+)?|護甲值: \\d+)${suffix}$`);
    if (section.some(line => property.test(line)) && section.every(line => property.test(line) || line === item.itemClassLabel)) return;
    if (/^需求[:：]$/.test(section[0]) && section.length > 1 && section.slice(1).every(line => /^(?:等級|力量|敏捷|智慧)[:：] *\d+(?: \(unmet\))?$/.test(line))) {
      const level = /^等級[:：] *(\d+)$/.exec(section[1]);
      if (level) item.requiredLevel = Number(level[1]);
      return;
    }
    if (section.length === 1 && /^插槽[:：] *(?:S(?: +S)*|[BGR](?:-[BGR])*)$/.test(section[0])) return;
  }
  // Live copies (2026-12-22): before the item level come only properties, requirements and sockets
  // ("護甲值: 135 (augmented)", "需求: 等級 61, 45 力量, 45 敏捷", "精魂: 100"): never modifiers.
  if (item.itemLevel === undefined && !section.some((line) => line.startsWith("{") || labels.itemLevel.test(line))) {
    for (const line of section) {
      const level = /^需求[:：] *等級 +(\d+)(?:[,，]|$)/.exec(line);
      if (level) item.requiredLevel = Number(level[1]);
    }
    return;
  }
  // Header-less sections after it: granted skills, runes, the fractured marker and notes are not modifiers.
  if (!section.some((line) => line.startsWith("{"))) {
    if (section.every((line) => /^賦予技能[:：]/.test(line))) {
      item.grantedSkills = [...(item.grantedSkills ?? []), ...section];
      return;
    }
    if (section.every((line) => line.endsWith(" (rune)"))) {
      item.runes.push(...section.map((line) => stripSuffix(line, " (rune)")));
      return;
    }
    if (section.length === 1 && (section[0] === "破裂之物" || /^備註[:：]/.test(section[0]))) return;
  }
  let mod: ParsedMod | undefined;
  for (const line of section) {
    // Unknown brace headers also open a new block. Their lines must never become part
    // of the previous (possibly verified) modifier.
    if (line.startsWith("{")) {
      const header = ZH_TW_MOD_HEADER.exec(line);
      if (header) {
        const [, qualifier, kind, name, tier, tags] = header;
        item.isAdvancedCopy = true;
        mod = {
          kind: ZH_TW_MOD_KINDS[kind],
          ...(qualifier ? { qualifier: qualifier.trim().split(/ +/).map((word) => ZH_TW_QUALIFIERS[word]).join(" ") } : {}),
          name,
          tier: tier ? Number(tier) : undefined,
          tags: tags?.split(/[,，] */).map((tag) => tag.trim()) ?? [],
          lines: [],
        };
      } else {
        mod = { kind: "other", tags: [], lines: [line] };
      }
      item.mods.push(mod);
      continue;
    }

    const level = labels.itemLevel.exec(line);
    const requirement = /^需求[:：] *等級 +(\d+)$/.exec(line);
    if (level) {
      item.itemLevel = Number(level[1]);
      mod = undefined;
    } else if (line === labels.corrupted) {
      item.corrupted = true;
      mod = undefined;
    } else if (mod) {
      mod.lines.push(line);
    } else if (requirement) {
      item.requiredLevel = Number(requirement[1]);
    } else {
      // Plain copy can contain aggregate stats. Keep the lines without guessing affix identities.
      mod = { kind: "other", tags: [], lines: [line] };
      item.mods.push(mod);
    }
  }
}

function parseSection(section: string[], item: ParsedItem, labels: Labels): void {
  if (section.length === 0) return;

  for (const line of section) {
    if(item.gem){
      const level=/^(?:Level|Niveau|Nivel)\s*:\s*(\d+)/.exec(line);
      if(level) { item.gem.level=Number(level[1]); if(/\(augmented\)/.test(line))item.gem.augmentedLevel=true; }
      const support=/^(?:Sockets|Engarces|Ch[âa]sses)\s*:\s*((?:G\s*)+)$/.exec(line);
      if(support) item.gem.supportSockets=(support[1].match(/G/g)??[]).length;
    }
    const itemLevel = labels.itemLevel.exec(line);
    if (itemLevel) item.itemLevel = Number(itemLevel[1]);
    // "Requires: Level 61, 42 Dex" (French: "Nécessite : Niveau 61"), or a "Requirements:"
    // section with a "Level: 61" line.
    const required =
      /^(?:Requires|Requirements|Requiere|N[ée]cessite|Requiert|Pr[ée]requis)\s*:?\s*(?:Level|Niveau|Nivel)\s*:?\s*(\d+)/i.exec(line) ??
      (/^(?:Requirements|Pr[ée]requis|N[ée]cessite)/i.test(section[0]) ? /^(?:Level|Niveau|Nivel)\s*:\s*(\d+)/i.exec(line) : null);
    if (required) item.requiredLevel = Number(required[1]);
    const stack = /^(?:Stack Size|Taille de la pile|Taille de pile)\s*:\s*([\d\s.,\u00a0]+)\//.exec(line);
    if (stack) item.stackSize = Number(stack[1].replace(/[\s.,\u00a0]/g, ""));
    const quality = labels.quality?.exec(line);
    if (quality) item.quality = Number(quality[1]);
    const catalyst = /^(?:Quality|Qualit[ée])\s*\(([^)]+)\)\s*:\s*\+(\d+)%/.exec(line);
    if (catalyst) { item.qualityType = catalyst[1]; item.quality = Number(catalyst[2]); }
    const sockets = /^(?:Sockets|Engarces|Ch[âa]sses)\s*:\s*(.*?)\s*$/.exec(line);
    if (sockets && /^(?:S\s*)*$/.test(sockets[1])) item.augmentSockets = (sockets[1].match(/S/g) ?? []).length;
    if (line === labels.corrupted) item.corrupted = true;
    if (line === labels.sanctified) item.sanctified = true;
    if (line === labels.mirrored) item.mirrored = true;
    if (labels.unidentified && (line === labels.unidentified || line.startsWith(`${labels.unidentified} (`))) {
      item.unidentified = true;
      const tier = /\((?:Tier|Palier|Rang|Grado) ?:? ?(\d+)\)$/.exec(line);
      if (tier) item.unidentifiedTier = Number(tier[1]);
    }
  }

  const headerOf = (l: string) => (item.language !== "en" ? localizedModHeader(l) : MOD_HEADER.exec(l));
  // Lines under a modifier header belong to that modifier: only the ones before it are read here.
  const firstHeader = section.findIndex((l) => headerOf(l));
  const loose = (firstHeader < 0 ? section : section.slice(0, firstHeader)).filter((l) => /^Allocates .+/.test(l));
  const anointed = loose.filter((l) => l.endsWith(" (enchant)"));
  item.enchants.push(...anointed.map((l) => stripSuffix(l, " (enchant)")));
  const allocations = loose.filter((l) => !anointed.includes(l));
  if (allocations.length) item.allocations = [...new Set([...(item.allocations ?? []), ...allocations])];

  if (section.some((l) => headerOf(l))) {
    item.isAdvancedCopy = true;
    parseAdvancedMods(section, item, headerOf);
    return;
  }

  // Sections without modifier headers: granted skills, runes, enchants, or plain (simple copy) mods.
  const skills = section.filter((l) => /^(?:Grants Skill|Confère la compétence)\s*:/.test(l));
  if (skills.length) item.grantedSkills = [...(item.grantedSkills ?? []), ...skills];
  for(const line of skills){
    const skill=/^(?:Grants Skill|Confère la compétence)\s*:\s*(?:Level|Niveau|Nivel)\s+(\d+)\s+(.+)$/.exec(line);
    if(skill) (item.grantedSkillLevels??=[]).push({name:skill[2],level:Number(skill[1])});
  }
  if (section.every((l) => l.endsWith(" (rune)"))) {
    item.runes.push(...section.map((l) => stripSuffix(l, " (rune)")));
  } else if (section.every((l) => l.endsWith(" (enchant)"))) {
    item.enchants.push(...section.filter((l) => !anointed.includes(l)).map((l) => stripSuffix(l, " (enchant)")));
  }
}

function parseAdvancedMods(section: string[], item: ParsedItem, headerOf: (l: string) => RegExpExecArray | null): void {
  let mod: ParsedMod | undefined;
  for (const line of section) {
    const header = headerOf(line);
    if (header) {
      const [, qualifier, kind, name, tier, tags] = header;
      mod = {
        kind: kind.toLowerCase() as ModKind,
        qualifier: qualifier || undefined,
        name: name || undefined,
        tier: tier ? Number(tier) : undefined,
        tags: tags ? tags.split(", ") : [],
        lines: [],
      };
      item.mods.push(mod);
    } else if (mod) {
      mod.lines.push(line);
    }
  }
}

function stripSuffix(line: string, suffix: string): string {
  return line.slice(0, -suffix.length);
}

/**
 * Copied with Ctrl+C instead of Ctrl+Alt+C: affix types and tiers are missing. The advanced
 * copy is recognised by its modifier headers, so a Normal item (no modifiers, hence no
 * headers) is never flagged.
 */
export function isSimpleCopy(item: ParsedItem): boolean {
  // An unidentified item has no modifier to read: that isn't a simple copy.
  return !item.isAdvancedCopy && !item.unidentified && item.rarity !== "Normal";
}

export interface AffixSlots {
  prefixes: { used: number; max: number };
  suffixes: { used: number; max: number };
}

/** True for a Desecrated modifier, revealed or not. */
export const isDesecrated = (mod: ParsedMod) =>
  !!mod.qualifier?.includes("Desecrated") || mod.lines.some((l) => /Unrevealed|Desecrated|Profan|non révél/i.test(l));

/**
 * Flasks, charms and relics are Normal or Magic only. Tablets too: only an Atlas passive
 * ("Your Tablets may be upgraded to Rare") can make one Rare, no currency can.
 */
export function canBeRare(item: ParsedItem): boolean {
  return !/\b(Flasks?|Charms?|Tablets?|Relics?)$/.test(item.itemClass);
}

/** Maximum number of prefixes/suffixes for an item, per crafting rules. */
export function maxAffixes(item: ParsedItem): number {
  switch (item.rarity) {
    case "Magic":
      return 1;
    case "Rare":
      return item.itemClass.endsWith("Jewel") || item.itemClass === "Jewels" ? 2 : 3;
    default:
      return 0;
  }
}

export function affixSlots(item: ParsedItem): AffixSlots {
  const max = maxAffixes(item);
  const count = (kind: ModKind) => item.mods.filter((m) => m.kind === kind).length;
  return {
    prefixes: { used: count("prefix"), max },
    suffixes: { used: count("suffix"), max },
  };
}
