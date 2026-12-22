// zh-TW (Taiwanese client): reviewed mappings and locally validated POE2DB pairs first; otherwise the
// bundled EE2 cmn-Hant texts, like French and Spanish (base name, then stat text + tier). Fails closed.
import confirmed from "../data/zh-tw-confirmed.json";
import { classLabel, frenchModText, statKey, statValues, zhTwStatKey } from "./french";
import { affixSlots, type ParsedItem, type ParsedMod } from "./parser";
import { canSpawn, modPool, type ModData, type ModDef } from "./possible-mods";
import { activeLocalCatalog } from "../zh-tw-craft-local";

interface RollRange { min: number; max: number; integer: boolean }
type ConfirmedLine = { statId?: string; en: string; label: string } &
  (RollRange | { rolls: RollRange[] });
type Lines = ConfirmedLine[];
export type ZhTwCatalog = Pick<typeof confirmed, "repoeVersion"> & {
  bases: (Omit<typeof confirmed.bases[number], "footer"> & { footer?: string })[];
  implicit: (Omit<typeof confirmed.implicit[number], "lines"> & { lines: Lines })[];
  affixes: (Omit<typeof confirmed.affixes[number], "lines"> & { lines: Lines; baseNames?: string[] })[];
};

function unique<T>(matches: T[]): T | undefined {
  return matches.length === 1 ? matches[0] : undefined;
}

const catalogIndexes = new WeakMap<ZhTwCatalog, { bases: Map<string, ZhTwCatalog["bases"]>; affixes: Map<string, ZhTwCatalog["affixes"]> }>();
function catalogIndex(catalog: ZhTwCatalog) {
  let index = catalogIndexes.get(catalog);
  if (index) return index;
  const bases = new Map<string, ZhTwCatalog["bases"]>();
  const affixes = new Map<string, ZhTwCatalog["affixes"]>();
  for (const base of catalog.bases) bases.set(base.label, [...(bases.get(base.label) ?? []), base]);
  for (const affix of catalog.affixes) {
    const key = `${affix.kind}:${affix.label}:${affix.tier}`;
    affixes.set(key, [...(affixes.get(key) ?? []), affix]);
  }
  index = { bases, affixes };
  catalogIndexes.set(catalog, index);
  return index;
}

const numberSource = "[+-]?\\d+(?:\\.\\d+)?";
const rollSource = `(${numberSource})(?:\\((${numberSource})-(${numberSource})\\))?`;

function matchesLines(lines: string[], templates: Lines): boolean {
  return lines.length === templates.length && templates.every((template, i) => {
    const parts = template.label.split("#");
    const ranges = "rolls" in template ? template.rolls : [template];
    if (parts.length !== ranges.length + 1 || parts.slice(1, -1).some((part) => !part)) return false;
    const pattern = parts.map((text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(rollSource);
    const match = new RegExp(`^${pattern}$`).exec(lines[i].normalize("NFC"));
    return !!match && ranges.every(({ min, max, integer }, index) => {
      const [value, low, high] = match.slice(index * 3 + 1, index * 3 + 4);
      return Number(value) >= min && Number(value) <= max && (!integer || Number.isInteger(Number(value))) &&
        (min === max && low === undefined || Number(low) === min && Number(high) === max);
    });
  });
}

function identifyBase(item: ParsedItem, data: ModData, catalog: ZhTwCatalog) {
  const label = (item.baseLabel ?? item.baseType).normalize("NFC");
  const index = catalogIndex(catalog);
  const exact = index.bases.get(label) ?? [];
  const names = (kind: string) => [...new Set(catalog.affixes.filter(affix => affix.kind === kind &&
    (!item.isAdvancedCopy || item.mods.some(mod => mod.kind === kind && (mod.nameLabel ?? mod.name) === affix.label)))
    .map(affix => affix.label))];
  const matches = new Set(exact);
  if (!exact.length && item.rarity === "Magic") {
    const prefixes = ["", ...names("prefix")].filter(name => !name || label.startsWith(name + " "));
    const suffixes = ["", ...names("suffix")].filter(name => !name || label.endsWith(" " + name));
    for (const prefix of prefixes) for (const suffix of suffixes) {
      const middle = label.slice(prefix ? prefix.length + 1 : 0, suffix ? -suffix.length - 1 : undefined);
      for (const base of index.bases.get(middle) ?? []) matches.add(base);
    }
    // Taiwanese client magic names join prefix, suffix and base without spaces: 乳白色的喜悅之紅玉戒指.
    for (const prefix of ["", ...names("prefix")].filter(name => label.startsWith(name))) {
      const rest = label.slice(prefix.length);
      for (const suffix of ["", ...names("suffix")].filter(name => rest.startsWith(name)))
        for (const base of index.bases.get(rest.slice(suffix.length)) ?? []) matches.add(base);
    }
  }
  const record = unique([...matches]);
  const base = record && data.bases[record.name];
  if (!record || !base || (item.itemClassLabel ?? item.itemClass) !== record.classLabel ||
      base.itemClass !== record.itemClass || base.domain !== record.domain || base.level !== record.level ||
      base.tags.length !== record.tags.length || !record.tags.every((tag) => base.tags.includes(tag))) return undefined;
  return { record, base };
}

function identifyMods(item: ParsedItem, data: ModData, catalog: ZhTwCatalog, resolved: NonNullable<ReturnType<typeof identifyBase>>) {
  const pool = data.mods.filter((def) => canSpawn(def, resolved.base));
  return item.mods.map((mod) => {
    if (mod.qualifier) return undefined;
    if (mod.kind === "implicit") {
      // The shipped schema has no base-to-implicit bindings to re-check after a RePoE version change.
      if (data.version !== catalog.repoeVersion || mod.name || mod.tier !== undefined) return undefined;
      const match = unique(catalog.implicit.filter((entry) =>
        resolved.record.implicitIds.includes(entry.id) && matchesLines(mod.lines, entry.lines),
      ));
      return match && { id: match.id };
    }
    if (mod.kind !== "prefix" && mod.kind !== "suffix") return undefined;
    const key = `${mod.kind}:${(mod.nameLabel ?? mod.name)?.normalize("NFC")}:${mod.tier}`;
    const entry = unique((catalogIndex(catalog).affixes.get(key) ?? []).filter((affix) =>
      (!affix.baseNames || affix.baseNames.includes(resolved.record.name)) &&
      matchesLines(mod.lines, affix.lines),
    ));
    if (!entry || (item.itemLevel ?? 0) < entry.level) return undefined;
    const def = unique(pool.filter((candidate) => candidate.id === entry.id ||
      (candidate.kind === entry.kind && candidate.name === entry.name)));
    if (!def || def.id !== entry.id || def.name !== entry.name || def.kind !== entry.kind ||
        def.type !== entry.family || def.domain !== entry.domain || def.level !== entry.level ||
        def.groups.length !== entry.groups.length || !entry.groups.every((group) => def.groups.includes(group)) ||
        def.text !== entry.lines.map((line) => line.en).join("\n")) return undefined;
    const family = pool.filter((candidate) => candidate.kind === def.kind && candidate.type === def.type)
      .sort((a, b) => b.level - a.level);
    if (family[entry.tier - 1] !== def || family.filter((candidate) => candidate.level === def.level).length !== 1) return undefined;
    return { id: def.id, def };
  });
}

export function resolveZhTw(item: ParsedItem, data: ModData, catalog: ZhTwCatalog = activeLocalCatalog(data) ?? confirmed): ParsedItem {
  const resolved = identifyBase(item, data, catalog);
  if (!resolved) {
    // A base the reviewed/local data knows under another item class is a contradiction: no second guess.
    const known = catalogIndex(catalog).bases.get((item.baseLabel ?? item.baseType).normalize("NFC")) ?? [];
    return known.some((base) => base.classLabel !== (item.itemClassLabel ?? item.itemClass)) ? item : resolveZhTwEe2(item, data);
  }
  const copy: ParsedItem = { ...item, mods: item.mods.map((mod) => ({ ...mod })) };
  item.zhTwSource = "poe2db";
  const { record } = resolved;
  item.baseLabel ??= item.baseType;
  item.baseType = record.name;
  item.itemClass = classLabel(record.itemClass);
  identifyMods(item, data, catalog, resolved).forEach((match, i) => {
    const mod = item.mods[i];
    mod.canonicalId = match?.id;
    if (match?.def) {
      mod.nameLabel ??= mod.name;
      mod.name = match.def.name;
    }
  });
  // The reviewed/local data covers few modifiers (no crafted, abyssal or fractured ones): when it can't read the
  // whole item, EE2 does.
  if (!verifiedZhTwMods(item, data, catalog)) {
    const other = resolveZhTwEe2(copy, data);
    if (other.zhTwSource === "ee2" && (verifiedZhTwEe2Mods(other, data) || unreadZhTwLines(other).length < unreadZhTwLines(item).length)) Object.assign(item, other);
  }
  return item;
}

/** Check against the current data, including items parsed before a remote refresh. */
export function verifiedZhTwMods(item: ParsedItem, data: ModData, catalog: ZhTwCatalog = activeLocalCatalog(data) ?? confirmed): Map<ParsedMod, ModDef> | undefined {
  if (!item.isAdvancedCopy || !item.baseLabel || item.unidentified || item.corrupted || item.mirrored || item.sanctified ||
      !["Normal", "Magic", "Rare"].includes(item.rarity) || !Number.isSafeInteger(item.itemLevel)) return undefined;
  const resolved = identifyBase(item, data, catalog);
  if (!resolved || (resolved.record.footer ? item.footer?.[0] !== resolved.record.footer : item.footer?.length)) return undefined;
  const matches = identifyMods(item, data, catalog, resolved);
  const ids = new Set<string>();
  const groups = new Set<string>();
  const explicit = new Map<ParsedMod, ModDef>();
  for (const [i, match] of matches.entries()) {
    if (!match || item.mods[i].canonicalId !== match.id || ids.has(match.id)) return undefined;
    ids.add(match.id);
    if (!match.def) continue;
    if (match.def.groups.some((group) => groups.has(group))) return undefined;
    match.def.groups.forEach((group) => groups.add(group));
    explicit.set(item.mods[i], match.def);
  }
  const slots = affixSlots(item);
  return (explicit.size > 0 || item.rarity === "Normal") && resolved.record.implicitIds.every((id) => ids.has(id)) &&
    slots.prefixes.used <= slots.prefixes.max && slots.suffixes.used <= slots.suffixes.max ? explicit : undefined;
}

/** English base of a zh-TW label from the bundled EE2 names: exact, else (magic items only) the longest
 * name the label ends with: Taiwanese magic names are prefix + suffix + base, joined (乳白色的喜悅之紅玉戒指). */
function ee2Base(label: string, rarity: string, data: ModData): string | undefined {
  const names = data.zhTW?.bases ?? {};
  const english = (name: string) => Object.prototype.hasOwnProperty.call(names, name) && Object.prototype.hasOwnProperty.call(data.bases, names[name]) ? names[name] : undefined;
  if (english(label)) return english(label);
  if (rarity !== "Magic") return undefined;
  let best: string | undefined;
  for (const name of Object.keys(names)) if (label.endsWith(name) && english(name) && (!best || name.length > best.length)) best = name;
  return best && english(best);
}

/** Roll ranges (or fixed values) of a text, sign-free and sorted: "+121(120-139)" and "+(120-139)" both give "120-139". */
const rolls = (text: string) => statValues(text)
  .map((value) => (value.match(/\(([^)]*)\)/)?.[1] ?? value).replace(/[+\s]/g, "").replace(/[–—]/g, "-")).sort();

interface ZhLine { key: string; english?: string; rolls: string }
const zhLine = (line: string, data: ModData): ZhLine => {
  const key = zhTwStatKey(line), known = data.zhTW!.toEnglish;
  return { key, english: Object.prototype.hasOwnProperty.call(known, key) ? known[key] : undefined, rolls: rolls(line).join() };
};

const expectedCache = new WeakMap<object, Map<string, ZhLine[]>>();
/** A line of a definition as the Taiwanese client writes it (some texts take two lines). */
function expectedLines(line: string, data: ModData): ZhLine[] {
  const zh = data.zhTW!;
  let cache = expectedCache.get(zh);
  if (!cache) expectedCache.set(zh, cache = new Map());
  let lines = cache.get(line);
  if (!lines) {
    const text = frenchModText(line, zh);
    cache.set(line, lines = text === line ? [] : text.split("\n").map((l) => zhLine(l, data)));
  }
  return lines;
}

/** Every copied line is a line of the definition, with the same roll ranges, in any order: the client
 * doesn't keep the data's order (命中值 before 照亮範圍). */
function sameLines(copied: ZhLine[], def: ModDef, data: ModData): boolean {
  const left = [...copied];
  const take = (found: (line: ZhLine) => boolean) => {
    const i = left.findIndex(found);
    if (i >= 0) left.splice(i, 1);
    return i >= 0;
  };
  // One stat that the data writes on two lines ("… equal\nto #% …").
  const whole = def.text.includes("\n") ? expectedLines(def.text.replace(/\n/g, " "), data) : [];
  if (whole.length === copied.length && whole.every((e) => copied.some((l) => l.key === e.key && l.rolls === e.rolls))) return true;
  return def.text.split("\n").every((line) => {
    const expected = expectedLines(line, data);
    if (expected.length && expected.every((e) => left.some((l) => l.key === e.key && l.rolls === e.rolls)))
      return expected.every((e) => take((l) => l.key === e.key && l.rolls === e.rolls));
    // Another Chinese wording of the same stat.
    const english = statKey(line), range = rolls(line).join();
    return take((l) => l.english === english && l.rolls === range);
  }) && !left.length;
}

const specialCache = new WeakMap<ModData, Map<string, ModDef[]>>();
/** Modifiers a base only gets another way: abyssal bones, bloodforging and essences. The possible mods don't
 * list them, but they are on real items. Essence modifiers have no definition of their own in the data. */
function specialPool(baseName: string, data: ModData): ModDef[] {
  let cache = specialCache.get(data);
  if (!cache) specialCache.set(data, cache = new Map());
  let pool = cache.get(baseName);
  if (pool) return pool;
  const base = data.bases[baseName];
  const essences = new Map<string, ModDef>();
  for (const { targets } of data.essences) for (const target of targets) {
    if (!target.classes.includes(base.itemClass) || (target.bases && !target.bases.includes(baseName))) continue;
    const any = "Strength, Dexterity or Intelligence";
    // Some two-line texts of alloys and emotions come without their line break ("maximum Mana+1 to Level…").
    const lines = target.text.replace(/([a-z])(?=[+(\d])/g, "$1\n");
    const texts = lines.includes(any) ? ["Strength", "Dexterity", "Intelligence"].map((a) => lines.replace(any, a)) : [lines];
    for (const text of texts) for (const kind of target.kind ? [target.kind] : ["prefix", "suffix"] as const) {
      const groups = modPool(baseName, data).find((def) => def.kind === kind && def.type === target.type)?.groups ?? [];
      const id = `essence:${kind}:${text}`;
      essences.set(id, { id, name: "", kind, domain: "essence", type: target.type ?? id, groups, level: 1, text, spawn: [] } as unknown as ModDef);
    }
  }
  pool = [...data.desecrated, ...(data.bloodforged ?? [])].filter((def) => canSpawn(def, base)).concat([...essences.values()]);
  cache.set(baseName, pool);
  return pool;
}

/** The modifier definition of a copied prefix/suffix: the only one of the base with these texts, roll
 * ranges and tier. Crafted, desecrated and fractured modifiers are read the same way (like the EN/FR path).
 * The item level isn't checked: a fractured T1 (level 40) was copied from a live item level 34 item. */
function ee2Mod(mod: ParsedMod, baseName: string, data: ModData): ModDef | undefined {
  if (!data.zhTW || (mod.kind !== "prefix" && mod.kind !== "suffix") || !mod.lines.length) return undefined;
  const copied = mod.lines.map((line) => zhLine(line, data));
  const pool = modPool(baseName, data).filter((def) => def.kind === mod.kind);
  const regular = pool.filter((def) => {
    if (!mod.tier || !sameLines(copied, def, data)) return false;
    const family = pool.filter((other) => other.type === def.type).sort((a, b) => b.level - a.level);
    // Definitions of one level have no order between them: their rolls tell them apart.
    return family[mod.tier - 1]?.level === def.level;
  });
  if (regular.length) return unique(regular);
  // Special modifiers: text and rolls only, their tier isn't one of a list the data knows. The same text
  // twice (two abyssal mace suffixes) is one modifier to the player when both take the same groups.
  const special = specialPool(baseName, data).filter((def) => def.kind === mod.kind && sameLines(copied, def, data));
  return special.every((def) => def.groups.join() === special[0].groups.join()) ? special[0] : undefined;
}

function resolveZhTwEe2(item: ParsedItem, data: ModData): ParsedItem {
  const baseName = ee2Base((item.baseLabel ?? item.baseType).normalize("NFC"), item.rarity, data);
  if (!baseName) return item;
  item.zhTwSource = "ee2";
  item.baseLabel ??= item.baseType;
  item.baseType = baseName;
  item.itemClass = classLabel(data.bases[baseName].itemClass);
  for (const mod of item.mods) {
    const def = ee2Mod(mod, baseName, data);
    mod.canonicalId = def?.id;
    if (def) {
      mod.nameLabel ??= mod.name;
      mod.name = def.name || mod.name;
    }
  }
  return item;
}

/** Copied modifier lines that couldn't be read, to name them on screen. */
export const unreadZhTwLines = (item: ParsedItem): string[] =>
  item.mods.filter((mod) => mod.kind !== "implicit" && !mod.canonicalId).flatMap((mod) => mod.lines);

/** EE2-identified items: the definitions of the modifiers that could be read. Like French and Spanish, an unread
 * one doesn't stop the predictions (owner decision 2026-12-23): the screen names it (unreadZhTwLines). A
 * contradiction does (duplicate groups, too many affixes, an identity the current data no longer gives). */
export function verifiedZhTwEe2Mods(item: ParsedItem, data: ModData): Map<ParsedMod, ModDef> | undefined {
  if (item.zhTwSource !== "ee2" || !item.isAdvancedCopy || !item.baseLabel || item.unidentified || item.corrupted || item.mirrored ||
      item.sanctified || !["Normal", "Magic", "Rare"].includes(item.rarity) || !Number.isSafeInteger(item.itemLevel) ||
      ee2Base(item.baseLabel.normalize("NFC"), item.rarity, data) !== item.baseType) return undefined;
  const explicit = new Map<ParsedMod, ModDef>();
  const groups = new Set<string>();
  const ids = new Set<string>();
  for (const mod of item.mods) {
    // Implicits are shown, not predicted from.
    if (mod.kind === "implicit" || !mod.canonicalId) continue;
    const def = ee2Mod(mod, item.baseType, data);
    if (!def || def.id !== mod.canonicalId || ids.has(def.id) || def.groups.some((group) => groups.has(group))) return undefined;
    ids.add(def.id);
    def.groups.forEach((group) => groups.add(group));
    explicit.set(mod, def);
  }
  const slots = affixSlots(item);
  return (item.mods.some((mod) => mod.kind !== "implicit") || item.rarity === "Normal") && slots.prefixes.used <= slots.prefixes.max &&
    slots.suffixes.used <= slots.suffixes.max ? explicit : undefined;
}
