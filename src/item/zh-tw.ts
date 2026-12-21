// Reviewed mappings and locally validated source pairs. EE2 candidates stay preview-only.
import confirmed from "../data/zh-tw-confirmed.json";
import { classLabel } from "./french";
import { affixSlots, type ParsedItem, type ParsedMod } from "./parser";
import { canSpawn, type ModData, type ModDef } from "./possible-mods";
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
  if (!resolved) return item;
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
