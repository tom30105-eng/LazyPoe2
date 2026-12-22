// Imported data is a display aid. It never supplies identities to the crafting resolver.
import { shallowRef } from "vue";
import type { ParsedItem } from "./item/parser";
import type { ModData } from "./item/possible-mods";
import { statKey, statValues } from "./item/french";

const storageKey = "lazypoe2.zhTwPreview";
const limits = { bytes: 4_000_000, rows: 15_000 };
const commit = "a025aebee21c7cda8076186806df482bba791204";
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const validText = (value: unknown): value is string =>
  typeof value === "string" && !!value.trim() && value.length <= 600 &&
  !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(value);

interface LocalPreview {
  version: string;
  bases: Map<string, string>;
  stats: Map<string, string>;
  labels: Map<string, string>;
  conflicts: number;
}

function readIndex(section: unknown, stat: boolean) {
  if (!object(section) || !Array.isArray(section.records) || !section.records.length || section.records.length > limits.rows) throw new Error("records");
  const seen = new Map<string, string | undefined>();
  for (const row of section.records) {
    if (!object(row) || !validText(row.key) || !["candidate", "confirmed", "conflicting"].includes(String(row.status)) ||
        !Array.isArray(row.identities) || !row.identities.length || row.identities.length > 100 ||
        !row.identities.every((identity) => object(identity) && validText(identity.ref) &&
          (!stat || ((identity.statId === null || validText(identity.statId)) && typeof identity.negate === "boolean")))) throw new Error("identity");
    const key = stat ? statKey(row.key.normalize("NFC")) : row.key.normalize("NFC").trim();
    if (!key) throw new Error("key");
    const identity = row.identities[0];
    const unambiguous = row.status !== "conflicting" && row.identities.length === 1 && (!stat || !identity.negate);
    seen.set(key, !seen.has(key) && unambiguous ? identity.ref : undefined);
  }
  return {
    entries: new Map([...seen].filter((pair): pair is [string, string] => pair[1] !== undefined)),
    conflicts: [...seen.values()].filter((value) => value === undefined).length,
  };
}

export function parseLocalPreview(text: string): LocalPreview {
  if (text.length > limits.bytes) throw new Error("size");
  const input: unknown = JSON.parse(text);
  if (!object(input) || input.locale !== "zh-TW" || input.commit !== commit ||
      input.source !== `https://raw.githubusercontent.com/Kvan7/Exiled-Exchange-2/${commit}/renderer/public/data/cmn-Hant/` ||
      !validText(input.canonicalVersion)) throw new Error("source");
  const bases = readIndex(input.bases, false);
  const stats = readIndex(input.templates, true);
  const aliases = new Map<string, string | undefined>();
  for (const [label, ref] of bases.entries) aliases.set(ref, aliases.has(ref) ? undefined : label);
  return {
    version: input.canonicalVersion, bases: bases.entries, stats: stats.entries,
    labels: new Map([...aliases].filter((pair): pair is [string, string] => pair[1] !== undefined)),
    conflicts: bases.conflicts + stats.conflicts,
  };
}

export const localZhTw = shallowRef<LocalPreview>();
function restore() {
  try {
    const saved = localStorage.getItem(storageKey);
    localZhTw.value = saved ? parseLocalPreview(saved) : undefined;
  } catch {
    localZhTw.value = undefined;
  }
}
if (typeof window !== "undefined") {
  restore();
  window.addEventListener("storage", (event) => {
    if (event.key === storageKey || event.key === null) restore();
  });
}
export function saveLocalZhTw(text: string) {
  const parsed = parseLocalPreview(text);
  localStorage.setItem(storageKey, text);
  localZhTw.value = parsed;
}
export function clearLocalZhTw() {
  localStorage.removeItem(storageKey);
  localZhTw.value = undefined;
}

export function provisionalName(ref: string, data: ModData, preview = localZhTw.value) {
  if (preview?.version !== data.version || !Object.hasOwnProperty.call(data.bases, ref)) return undefined;
  return preview.labels.get(ref);
}

export function provisionalGear(item: ParsedItem, data: ModData, preview = localZhTw.value) {
  if (item.language !== "zh-TW" || !preview || preview.version !== data.version) return undefined;
  const raw = item.baseLabel ?? item.baseType;
  // Preview only exact bases and magic names wrapped by the actual parsed affix labels.
  const names = (kind: string) => ["", ...item.mods.filter((mod) => mod.kind === kind)
    .map((mod) => mod.nameLabel ?? mod.name).filter((name): name is string => !!name)];
  const labels = new Set([raw]);
  if (item.rarity === "Magic") for (const prefix of names("prefix")) for (const suffix of names("suffix")) {
    if ((!prefix || raw.startsWith(prefix + " ")) && (!suffix || raw.endsWith(" " + suffix))) {
      labels.add(raw.slice(prefix ? prefix.length + 1 : 0, suffix ? -suffix.length - 1 : undefined));
    }
  }
  const bases = [...new Set([...labels].map((label) => preview.bases.get(label.normalize("NFC").trim()))
    .filter((ref): ref is string => !!ref && Object.hasOwnProperty.call(data.bases, ref)))];
  const base = bases.length === 1 && !item.baseLabel ? bases[0] : undefined;
  const pool = new Set(data.mods.flatMap((def) => def.text.split("\n").map(statKey)));
  const stats = [...new Set(item.mods.filter((mod) => !mod.canonicalId).flatMap((mod) => mod.lines.flatMap((line) => {
    const ref = preview.stats.get(statKey(line.normalize("NFC")));
    const values = statValues(line);
    if (!ref || !pool.has(ref) || values.length !== (ref.match(/#/g)?.length ?? 0)) return [];
    let index = 0;
    return [ref.replace(/#/g, () => values[index++])];
  })))];
  return base || stats.length ? { base, stats } : undefined;
}
