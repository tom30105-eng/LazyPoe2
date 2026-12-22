// Traditional Chinese (Taiwanese client) texts from Exiled Exchange 2's pinned cmn-Hant data (MIT),
// like the French and Spanish data: localized names and stat texts only. Never regenerates bases,
// modifiers, relics or weights. Agreement with POE2DB tw: scripts/compare-ee2-poe2db.mjs.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { statKey, zhTwStatKey } from "../src/item/french.ts";

export const EE2_COMMIT = "a025aebee21c7cda8076186806df482bba791204";
const ROOT = `https://raw.githubusercontent.com/Kvan7/Exiled-Exchange-2/${EE2_COMMIT}/renderer/public/data/`;
const SHA256 = {
  "cmn-Hant/items.ndjson": "dfdb92725bed683df3b75d26d775ab421861ea86dba176812b6c2e756066e84c",
  "cmn-Hant/stats.ndjson": "d2a596a3a346f3ba7aec715275b26e6e36a1ad813ab8e06a149068956b1d2fce",
  "en/stats.ndjson": "8235fab5262ae4776603af279c0eb688ba0826d4bfc4772a456b12d55201a542",
};

async function load(name) {
  const response = await fetch(ROOT + name, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  const text = await response.text();
  if (createHash("sha256").update(text).digest("hex") !== SHA256[name]) throw new Error(`${name}: not the pinned EE2 file`);
  return text.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
}

const direction = (text, up, down) => Number(up.test(text)) - Number(down.test(text));

/** { bases, names, toEnglish, toFrench } with zh-TW stat keys (zhTwStatKey), English keys as statKey. */
export async function loadZhTw(data) {
  const [items, stats, englishStats] = await Promise.all([load("cmn-Hant/items.ndjson"), load("cmn-Hant/stats.ndjson"), load("en/stats.ndjson")]);
  const flat = (rows) => rows.flatMap((row) => row.stats ?? [row]);
  const english = new Map(flat(englishStats).map((st) => [`${st.id}|${st.ref}`, st.matchers ?? []]));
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
  for (const st of flat(stats)) {
    if (!st.ref) continue;
    for (const m of st.matchers ?? []) {
      if (!m.string) continue;
      // The English text of the same matcher (same sign, same special value), not the ref: a ref can be
      // the negated text ("#% reduced Flask Charges used"), or only the singular ("Loads an additional bolt").
      const special = new Set(st.matchers.map((other) => other.value));
      const texts = english.get(`${st.id}|${st.ref}`) ?? [];
      for (const e of [...texts, ...(m.negate || m.value !== undefined ? [] : [{ string: st.ref }])]) {
        if (!e.string || !!e.negate !== !!m.negate) continue;
        // Chinese has no singular: an English text for one value ("+1 Cooldown Use") reads as the general one.
        if (e.value !== m.value && (m.value !== undefined || special.has(e.value))) continue;
        // Increased paired with 減少 (or the reverse): a mistake in the source, never kept.
        if (direction(e.string, /\b(?:increased|more)\b/i, /\b(?:reduced|less)\b/i) * direction(m.string, /增加|更多/, /減少|更少/) < 0) continue;
        const target = statKey(e.string), key = zhTwStatKey(m.string);
        (candidates.get(key) ?? candidates.set(key, new Set()).get(key)).add(target);
        const text = m.string.normalize("NFC").trim();
        toFrench[target] ??= e.value !== undefined && !target.includes("#") ? text.replace("#", String(e.value)) : text;
      }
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
