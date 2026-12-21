// Traditional Chinese (Taiwanese client) texts from Exiled Exchange 2's pinned cmn-Hant data (MIT),
// like the French and Spanish data: localized names and stat texts only. Never regenerates bases,
// modifiers, relics or weights. Agreement with POE2DB tw: scripts/compare-ee2-poe2db.mjs.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { statKey, zhTwStatKey } from "../src/item/french.ts";

export const EE2_COMMIT = "a025aebee21c7cda8076186806df482bba791204";
const ROOT = `https://raw.githubusercontent.com/Kvan7/Exiled-Exchange-2/${EE2_COMMIT}/renderer/public/data/cmn-Hant/`;
const SHA256 = {
  "items.ndjson": "dfdb92725bed683df3b75d26d775ab421861ea86dba176812b6c2e756066e84c",
  "stats.ndjson": "d2a596a3a346f3ba7aec715275b26e6e36a1ad813ab8e06a149068956b1d2fce",
};

async function load(name) {
  const response = await fetch(ROOT + name, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  const text = await response.text();
  if (createHash("sha256").update(text).digest("hex") !== SHA256[name]) throw new Error(`${name}: not the pinned EE2 file`);
  return text.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
}

/** { bases, names, toEnglish, toFrench } with zh-TW stat keys (zhTwStatKey), English keys as statKey. */
export async function loadZhTw(data) {
  const [items, stats] = await Promise.all([load("items.ndjson"), load("stats.ndjson")]);
  const bases = {}, names = {}, toEnglish = {}, toFrench = {};
  const shared = new Set();
  for (const it of items) {
    if (it.namespace !== "ITEM" || !it.refName || !it.name) continue;
    const name = it.name.normalize("NFC");
    if (Object.hasOwn(data.bases, it.refName)) {
      // One Chinese name for two English bases (e.g. 緊繃十字弓): keep neither.
      if (Object.hasOwn(bases, name) && bases[name] !== it.refName) shared.add(name);
      bases[name] = it.refName;
    }
    names[it.refName] ??= name;
  }
  for (const name of shared) delete bases[name];
  // English stat keys of everything the app reads from items (one line each).
  // Equipment ("item" domain) first: a map/tablet or jewel variant of the same text never wins over it.
  const used = new Set(), equipmentUsed = new Set();
  for (const def of [...data.mods, ...data.desecrated, ...data.corruptions, ...(data.bloodforged ?? [])])
    for (const line of def.text.split("\n")) (def.domain === "item" ? equipmentUsed : used).add(statKey(line));
  for (const essence of data.essences) for (const target of essence.targets) for (const line of target.text.split("\n")) used.add(statKey(line));
  const candidates = new Map();
  for (const st of stats.flatMap((row) => row.stats ?? [row])) {
    if (!st.ref) continue;
    const en = statKey(st.ref);
    for (const m of st.matchers ?? []) {
      if (!m.string) continue;
      const opposite = en.replace(/\bincreased\b/, "reduced").replace(/\bmore\b/, "less");
      if (m.negate && opposite === en) continue;
      const target = m.negate ? opposite : en;
      const key = zhTwStatKey(m.string);
      (candidates.get(key) ?? candidates.set(key, new Set()).get(key)).add(target);
      toFrench[target] ??= m.string.normalize("NFC").trim();
    }
  }
  // One Chinese text, several English stats (trade "total" pseudo stats, map variants): keep the one
  // equipment data uses; when none or several do, keep none (no guess).
  let conflicts = 0;
  for (const [key, targets] of candidates) {
    const list = [...targets], equipment = list.filter((t) => equipmentUsed.has(t)), other = list.filter((t) => used.has(t));
    if (list.length === 1) toEnglish[key] = list[0];
    else if (equipment.length === 1) toEnglish[key] = equipment[0];
    else if (!equipment.length && other.length === 1) toEnglish[key] = other[0];
    else conflicts++;
  }
  if (Object.keys(bases).length < 500 || Object.keys(toEnglish).length < 300) throw new Error("Incomplete zh-TW data");
  return { bases, names, toEnglish, toFrench, conflicts };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const path = new URL("../src/data/mod-data.json", import.meta.url);
  const data = JSON.parse(await readFile(path, "utf8"));
  const { conflicts, ...zhTW } = await loadZhTw(data);
  data.zhTW = zhTW;
  await writeFile(path, JSON.stringify(data));
  console.log(`zh-TW only (EE2 ${EE2_COMMIT.slice(0, 7)}): ${Object.keys(zhTW.bases).length} bases, ${Object.keys(zhTW.toEnglish).length} stats, ${conflicts} ambiguous texts dropped; all existing fields preserved`);
}
