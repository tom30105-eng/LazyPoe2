// Offline paired PoE2DB evidence. No translated weights or trade identifiers are consumed.
import type { ModData, ModDef } from "./item/possible-mods";
import type { ZhTwCatalog } from "./item/zh-tw";
import implicitHashes from "./data/zh-tw-implicit-hashes.json" with { type: "json" };

export const sourceVersion = "1.0.0.5.3";
export const baseHashes: Record<string, string> = {
  Bow: "2a61e2e8579da8d5f8913c902c1a3fe8a9fa02f684edab722120fec29010b686",
  Ring: "52e07b1c2b296c8c08e3a4130fbfab7dcd4bf4275692a4142c5423b3e3a933e9",
  "Body Armour": "11e497a726695d070fc89ed4c0cd925c24c3c17d0047b72c38d633307bdcc0a7",
  Quiver: "6af9db3fefff11566624c9dc836eff67fa0e80f8abf1ab7eb3722f115316a117",
};

interface Row {
  name: string; kind: "prefix" | "suffix"; level: number; family: string[];
  spawn: string[]; text: string; code?: string;
}
interface Page { itemClass: string; classLabel: string; bases: Record<string, string[]>; mods: Row[]; implicit?: Record<string, string[]> }
interface ImplicitProof { domain: string; type: string; stats: { id: string; min: number; max: number }[]; text: string }
export interface SourcePair { category: string; us: Page; tw: Page }
export interface LocalSource { kind: "poe2db-pairs-v1"; canonicalVersion: string; observedOn: string; pairs: SourcePair[]; repoe: Record<string, string>; implicitProofs?: Record<string, ImplicitProof> }

const plain = (value: string) => value.replace(/<br\s*\/?\s*>/gi, "\n").replace(/<[^>]*>/g, "")
  .replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/&#039;|&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
  .replace(/[–—]/g, "-").normalize("NFC").trim();
const safe = (s: unknown): s is string => typeof s === "string" && !!s.trim() && s.length <= 1200 && !/[<>\u0000-\u0008\u000b-\u001f\u007f]/.test(s);
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.length > 0 && v.length < 100 && v.every(safe);
const same = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join("\0") === [...b].sort().join("\0");

/** Extract the JSON argument, without executing scripts or loading page resources. */
export function extractPage(html: string): Page {
  const marker = "new ModsView(";
  const start = html.indexOf(marker) + marker.length;
  if (start < marker.length || html[start] !== "{") throw new Error("ModsView missing");
  let depth = 0, quoted = false, escaped = false, end = start;
  for (; end < html.length; end++) {
    const c = html[end];
    if (quoted) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) break;
  }
  const payload = JSON.parse(html.slice(start, end + 1));
  const bases: Record<string, string[]> = Object.create(null);
  const implicit: Record<string, string[]> = Object.create(null);
  for (const match of html.matchAll(/<a\b([^>]+)>([^<]+)<\/a>/gi)) {
    const [, attrs, text] = match;
    if (!/\bclass="[^"]*\bwhiteitem\b/.test(attrs)) continue;
    const href = /\bhref="([\w%-]+)"/.exec(attrs)?.[1];
    const label = plain(text);
    if (href && safe(label)) {
      (bases[href] ??= []).push(label);
      const remainder = html.slice(match.index + match[0].length, match.index + match[0].length + 4000);
      // Level 1 bases (e.g. Lazuli Ring) have no requirements block before the implicit.
      const block = /^<div>(?:<div class="requirements">(?:(?!<div)[\s\S])*?<\/div><div class="separator"><\/div>)?<div class="implicitMod">((?:(?!<div)[\s\S])+?)<\/div><\/div><\/div><\/div><\/div>/.exec(remainder);
      if (block && safe(plain(block[1]))) (implicit[href] ??= []).push(plain(block[1]));
    }
  }
  const mods: Row[] = [];
  for (const row of payload.normal ?? []) {
    const kind = row.ModGenerationTypeID === "1" ? "prefix" : row.ModGenerationTypeID === "2" ? "suffix" : undefined;
    const name = typeof row.Name === "string" && plain(row.Name);
    const text = typeof row.str === "string" && plain(row.str);
    if (!kind || !safe(name) || !safe(text) || !strings(row.ModFamilyList) || !strings(row.spawn_no)) continue;
    const level = Number(row.Level);
    if (!Number.isSafeInteger(level) || level < 1) continue;
    mods.push({ name, text, kind, level, family: row.ModFamilyList, spawn: row.spawn_no, ...(safe(row.Code) ? { code: row.Code } : {}) });
  }
  return { itemClass: payload.baseitem.cn, classLabel: plain(payload.baseitem.link_name), bases, mods, implicit };
}

const number = /\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)|-?\d+(?:\.\d+)?/g;
function template(text: string) {
  const rolls: { min: number; max: number; integer: boolean }[] = [];
  const label = text.replace(number, (whole, low, high) => {
    const min = Number(low ?? whole), max = Number(high ?? whole);
    rolls.push({ min, max, integer: !whole.includes(".") });
    return "#";
  });
  return { label, rolls };
}
const rollKey = (text: string) => JSON.stringify(text.split("\n").map(line => template(line).rolls));
const tuple = (row: Row) => JSON.stringify([row.kind, row.level, [...row.family].sort(), [...row.spawn].sort(), rollKey(row.text), row.code ?? null]);
function validRow(row: Row) {
  return row && safe(row.name) && safe(row.text) && ["prefix", "suffix"].includes(row.kind) && Number.isSafeInteger(row.level) && row.level > 0 && strings(row.family) && strings(row.spawn) && (row.code === undefined || safe(row.code));
}
function validPage(page: Page) {
  return page && safe(page.itemClass) && safe(page.classLabel) && page.bases && typeof page.bases === "object" && Object.values(page.bases).every(strings) &&
    (!page.implicit || typeof page.implicit === "object" && Object.values(page.implicit).every(strings)) && Array.isArray(page.mods) && page.mods.length <= 4000 && page.mods.every(validRow);
}
function spawnable(mod: ModDef, base: ModData["bases"][string]) {
  return mod.domain === base.domain && (mod.spawn.find(([tag]) => base.tags.includes(tag))?.[1] ?? 0) > 0;
}

async function sha256(raw: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw))), b => b.toString(16).padStart(2, "0")).join("");
}

export function selectImplicitProofs(mods: Record<string, ImplicitProof>) {
  const result: Record<string, ImplicitProof> = {};
  for (const id of Object.keys(implicitHashes)) {
    const mod = mods[id];
    if (mod) result[id] = { domain: mod.domain, type: mod.type, stats: mod.stats, text: mod.text };
  }
  return result;
}

export async function validateSource(input: LocalSource, data: ModData, confirmed: ZhTwCatalog) {
  if (input?.kind !== "poe2db-pairs-v1" || input.canonicalVersion !== sourceVersion || data.version !== sourceVersion ||
    !/^\d{4}-\d{2}-\d{2}$/.test(input.observedOn) || !Array.isArray(input.pairs) || input.pairs.length > 60 || !input.repoe || typeof input.repoe !== "object") throw new Error("source version or schema");
  const rawBases: Record<string, Record<string, unknown>> = {};
  for (const [cls, raw] of Object.entries(input.repoe)) {
    if (typeof raw !== "string" || !Object.prototype.hasOwnProperty.call(baseHashes, cls)) throw new Error("unrecognized base source");
    const hash = await sha256(raw);
    if (hash !== baseHashes[cls]) throw new Error("pinned base data hash mismatch");
    Object.assign(rawBases, JSON.parse(raw));
  }
  let bases = [...confirmed.bases];
  const implicit = [...confirmed.implicit];
  const proofs: Record<string, ImplicitProof> = {};
  for (const [id, mod] of Object.entries(input.implicitProofs ?? {})) {
    if (!Object.prototype.hasOwnProperty.call(implicitHashes, id) || await sha256(JSON.stringify(mod)) !== (implicitHashes as Record<string, string>)[id]) throw new Error("implicit source hash mismatch");
    proofs[id] = mod;
  }
  const affixes = [...confirmed.affixes];
  const counts = { enRows: 0, twRows: 0, paired: 0, unresolved: 0, twUnpaired: 0, baseUnresolved: 0, conflicts: 0, bases: 0, affixes: 0, implicit: 0 };
  const seenCategories = new Set<string>();
  const sourceMods = new Map<string, { entry: Omit<ZhTwCatalog["affixes"][number], "tier">; spawn: string[] }>();
  const conflictingMods = new Set<string>();
  const conflictingBases = new Set<string>();
  for (const { category, us, tw } of input.pairs) {
    if (!/^[A-Za-z_]+$/.test(category) || seenCategories.has(category) || !validPage(us) || !validPage(tw) || us.itemClass !== tw.itemClass) throw new Error("invalid category pair");
    seenCategories.add(category);
    counts.enRows += us.mods.length;
    counts.twRows += tw.mods.length;
    const sources = [`https://poe2db.tw/us/${category}`, `https://poe2db.tw/tw/${category}`];
    const usKeys = new Map<string, Row[]>(), twKeys = new Map<string, Row[]>();
    for (const [rows, index] of [[us.mods, usKeys], [tw.mods, twKeys]] as const) for (const row of rows) {
      const key = tuple(row);
      index.set(key, [...(index.get(key) ?? []), row]);
    }
    for (const [key, rows] of twKeys) if (rows.length !== 1 || usKeys.get(key)?.length !== 1) counts.twUnpaired += rows.length;
    for (const [key, rows] of usKeys) {
      const translated = twKeys.get(key);
      if (rows.length !== 1 || translated?.length !== 1) { counts.unresolved += rows.length; continue; }
      const [en] = rows, [zh] = translated;
      const matches = data.mods.filter(def => def.domain === "item" && def.kind === en.kind && def.level === en.level && def.name === en.name &&
        // POE2DB ModFamilyList is RePoE groups; RePoE type can differ (EvasionRating vs IncreasedEvasionRating).
        same(def.groups, en.family) && def.text === en.text && (!en.code || def.id === en.code) &&
        def.spawn.some(([tag, weight]) => weight > 0 && en.spawn.includes(tag)));
      if (matches.length !== 1) { counts.unresolved++; continue; }
      const [def] = matches;
      const lines = zh.text.split("\n").map((line, i) => ({ en: def.text.split("\n")[i], ...template(line) }));
      if (!lines.every(line => line.en && line.rolls.length && line.rolls.every(r => Number.isFinite(r.min) && r.min <= r.max))) { counts.unresolved++; continue; }
      counts.paired++;
      const record = { id: def.id, name: def.name, label: zh.name, kind: en.kind, family: def.type, groups: def.groups, domain: def.domain, level: def.level, lines, sources };
      const previous = sourceMods.get(def.id);
      if (previous && (previous.entry.label !== record.label || JSON.stringify(previous.entry.lines) !== JSON.stringify(record.lines) || !same(previous.spawn, en.spawn))) conflictingMods.add(def.id);
      else sourceMods.set(def.id, { entry: record, spawn: en.spawn });
    }
    for (const [href, names] of Object.entries(us.bases)) {
      const en = [...new Set(names)], zh = [...new Set(tw.bases[href] ?? [])];
      if (en.length !== 1 || zh.length !== 1 || !Object.prototype.hasOwnProperty.call(data.bases, en[0])) continue;
      const base = data.bases[en[0]];
      const candidates = Object.entries(rawBases).filter(([, row]) => row.name === en[0] && row.item_class === us.itemClass && row.domain === base.domain && row.drop_level === base.level && strings(row.tags) && same(row.tags, base.tags));
      if (candidates.length !== 1 || base.itemClass !== us.itemClass || candidates[0][1].release_state !== "released" ||
        en[0] === base.itemClass || !Array.isArray(candidates[0][1].implicits)) { counts.baseUnresolved++; continue; }
      const [id, raw] = candidates[0];
      const implicitIds = raw.implicits as string[];
      if (implicitIds.length) {
        const proof = implicitIds.length === 1 && proofs[implicitIds[0]];
        const enText = [...new Set(us.implicit?.[href] ?? [])], zhText = [...new Set(tw.implicit?.[href] ?? [])];
        if (!proof || enText.length !== 1 || zhText.length !== 1 || enText[0].includes("\n") || zhText[0].includes("\n")) { counts.baseUnresolved++; continue; }
        // Game text markup: [Id|Shown text] and bare [Shown text] (e.g. "to all [ElementalDamage|Elemental] [Resistances]").
        const english = proof.text.replace(/\[([^\]|]+)\|([^\]]+)\]/g, "$2").replace(/\[([^\]|]+)\]/g, "$1");
        if (enText[0] !== english || rollKey(enText[0]) !== rollKey(zhText[0])) { counts.baseUnresolved++; continue; }
        const { label, rolls } = template(zhText[0]);
        const stat = proof.stats[0];
        if (rolls.length !== 1 || rolls[0].min !== stat.min || rolls[0].max !== stat.max) { counts.baseUnresolved++; continue; }
        const line = { statId: stat.id, en: english, label, ...rolls[0] };
        const existing = implicit.find(entry => entry.id === implicitIds[0]);
        if (existing && (existing.lines.length !== 1 || existing.lines[0].label !== line.label || existing.lines[0].en !== line.en)) { counts.baseUnresolved++; continue; }
        if (!existing) implicit.push({ id: implicitIds[0], family: proof.type, lines: [line], sources });
      }
      const existing = bases.filter(b => b.name === en[0] || b.label === zh[0]);
      if (existing.length) {
        if (existing.length === 1 && existing[0].id === id && existing[0].label === zh[0] && existing[0].classLabel === tw.classLabel) continue;
        existing.forEach(b => conflictingBases.add(b.id));
        conflictingBases.add(id);
        counts.conflicts++;
        continue;
      }
      const footer = confirmed.bases.find(b => b.itemClass === base.itemClass)?.footer;
      bases.push({ id, name: en[0], label: zh[0], itemClass: base.itemClass, classLabel: tw.classLabel, domain: base.domain, tags: base.tags, level: base.level, implicitIds, sources, ...(footer ? { footer } : {}) });
    }
  }
  const confirmedBaseIds = new Set(confirmed.bases.map(b => b.id));
  bases = bases.filter(b => confirmedBaseIds.has(b.id) || !conflictingBases.has(b.id));
  counts.bases = bases.length - confirmed.bases.length;
  for (const [id, { entry, spawn }] of sourceMods) {
    if (conflictingMods.has(id) || confirmed.affixes.some(a => a.id === id)) { counts.conflicts++; continue; }
    const def = data.mods.find(m => m.id === id)!;
    const byTier = new Map<number, string[]>();
    for (const base of bases) {
      const canonical = data.bases[base.name];
      const applicableTag = canonical && def.spawn.find(([tag]) => canonical.tags.includes(tag));
      if (!canonical || !spawnable(def, canonical) || !applicableTag || !spawn.includes(applicableTag[0])) continue;
      const family = data.mods.filter(m => m.kind === def.kind && m.type === def.type && spawnable(m, canonical)).sort((a,b) => b.level - a.level);
      const tier = family.indexOf(def) + 1;
      if (tier < 1 || family.filter(m => m.level === def.level).length !== 1) continue;
      byTier.set(tier, [...(byTier.get(tier) ?? []), base.name]);
    }
    if (!byTier.size) continue;
    for (const [tier, baseNames] of byTier) affixes.push({ ...entry, tier, baseNames });
    counts.affixes++;
  }
  counts.implicit = implicit.filter(entry => !confirmed.implicit.some(old => old.id === entry.id) && bases.some(base => base.implicitIds.includes(entry.id))).length;
  const displayNames = new Map<string, string | undefined>();
  const displayStats = new Map<string, string | undefined>();
  const add = (index: Map<string, string | undefined>, key: string, value: string) =>
    index.set(key, index.has(key) && index.get(key) !== value ? undefined : value);
  for (const { name, label } of [...bases, ...affixes]) add(displayNames, name, label);
  for (const { lines } of [...affixes, ...implicit]) for (const line of lines) {
    const rolls = "rolls" in line ? line.rolls : [line];
    let i = 0;
    const translated = line.label.replace(/#/g, () => {
      const roll = rolls[i++];
      return roll ? roll.min === roll.max ? String(roll.min) : `(${roll.min}-${roll.max})` : "#";
    });
    if (i === rolls.length) add(displayStats, line.en, translated);
  }
  return { catalog: { ...confirmed, bases, affixes, implicit }, counts, displayNames, displayStats, observedOn: input.observedOn };
}
