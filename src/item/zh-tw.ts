// Only individually sourced mappings belong here. Candidate EE2 data stays outside the app.
import confirmed from "../data/zh-tw-confirmed.json";
import { classLabel } from "./french";
import { affixSlots, type ParsedItem, type ParsedMod } from "./parser";
import { canSpawn, type ModData, type ModDef } from "./possible-mods";

type Lines = typeof confirmed.affixes[number]["lines"];
export type ZhTwCatalog = Pick<typeof confirmed, "repoeVersion" | "bases" | "implicit" | "affixes">;

function unique<T>(matches: T[]): T | undefined {
  return matches.length === 1 ? matches[0] : undefined;
}

function matchesLines(lines: string[], templates: Lines): boolean {
  return lines.length === templates.length && templates.every(({ label, min, max, integer }, i) => {
    const [before, after, extra] = label.split("#");
    const line = lines[i].normalize("NFC");
    if (after === undefined || extra !== undefined || !line.startsWith(before) || !line.endsWith(after)) return false;
    const numeric = line.slice(before.length, line.length - after.length);
    const match = /^([+-]?\d+(?:\.\d+)?)(?:\(([+-]?\d+(?:\.\d+)?)-([+-]?\d+(?:\.\d+)?)\))?$/.exec(numeric);
    if (!match) return false;
    const [, value, low, high] = match;
    return Number(value) >= min && Number(value) <= max && (!integer || Number.isInteger(Number(value))) &&
      (min === max && low === undefined || Number(low) === min && Number(high) === max);
  });
}

function identifyBase(item: ParsedItem, data: ModData, catalog: ZhTwCatalog) {
  const label = (item.baseLabel ?? item.baseType).normalize("NFC");
  const exact = catalog.bases.filter((base) => base.label === label);
  const matches = exact.length || item.rarity !== "Magic" ? exact : catalog.bases.filter((base) => {
    const names = (kind: string) => catalog.affixes.filter((affix) => affix.kind === kind &&
      (!item.isAdvancedCopy || item.mods.some((mod) => mod.kind === kind && (mod.nameLabel ?? mod.name) === affix.label)))
      .map((affix) => affix.label);
    return ["", ...names("prefix")].some((prefix) => ["", ...names("suffix")].some((suffix) =>
      [prefix, base.label, suffix].filter(Boolean).join(" ") === label,
    ));
  });
  const record = unique(matches);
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
    const entry = unique(catalog.affixes.filter((affix) => affix.kind === mod.kind &&
      affix.label === (mod.nameLabel ?? mod.name)?.normalize("NFC") && affix.tier === mod.tier &&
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

export function resolveZhTw(item: ParsedItem, data: ModData, catalog: ZhTwCatalog = confirmed): ParsedItem {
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
export function verifiedZhTwMods(item: ParsedItem, data: ModData, catalog: ZhTwCatalog = confirmed): Map<ParsedMod, ModDef> | undefined {
  if (!item.isAdvancedCopy || !item.baseLabel || item.unidentified ||
      !["Magic", "Rare"].includes(item.rarity) || !Number.isSafeInteger(item.itemLevel)) return undefined;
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
  return explicit.size && resolved.record.implicitIds.every((id) => ids.has(id)) &&
    slots.prefixes.used <= slots.prefixes.max && slots.suffixes.used <= slots.suffixes.max ? explicit : undefined;
}
