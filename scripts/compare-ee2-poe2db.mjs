// Compares pinned EE2 cmn-Hant (items/stats.ndjson, outside the checkout) with validated POE2DB tw/us pairs.
// Usage: node scripts/compare-ee2-poe2db.mjs <zh-tw-local-source.json> <ee2-cmn-Hant-dir> <external-report.txt>
import { readFile, writeFile } from "node:fs/promises";
const repo = new URL("../", import.meta.url).href;
const { validateSource } = await import(repo + "src/zh-tw-source.ts");
const { statKey } = await import(repo + "scripts/build-spanish-data.mjs");
const [srcPath, ee2Dir, outPath] = process.argv.slice(2);
const source = JSON.parse(await readFile(srcPath, "utf8"));
const data = JSON.parse(await readFile(new URL("src/data/mod-data.json", repo), "utf8"));
const confirmed = JSON.parse(await readFile(new URL("src/data/zh-tw-confirmed.json", repo), "utf8"));
const v = await validateSource(source, data, confirmed);
const nd = async n => (await readFile(`${ee2Dir}/${n}.ndjson`, "utf8")).split(/\r?\n/).filter(Boolean).map(l => JSON.parse(l));
const [items, stats] = await Promise.all([nd("items"), nd("stats")]);
const squash = s => statKey(s.normalize("NFC")).replace(/\s+/g, "");

// 1. Base names: every uniquely named href on the four POE2DB page pairs.
const ee2Items = new Map();
for (const it of items) if (it.refName && it.name) (ee2Items.get(it.refName) ?? ee2Items.set(it.refName, new Set()).get(it.refName)).add(it.name);
const base = { total: 0, same: 0, differ: [], missing: [] };
for (const { us, tw } of source.pairs) for (const [href, names] of Object.entries(us.bases)) {
  const en = [...new Set(names)], zh = [...new Set(tw.bases[href] ?? [])];
  if (en.length !== 1 || zh.length !== 1) continue;
  base.total++;
  const got = ee2Items.get(en[0]);
  if (!got) base.missing.push(`${en[0]} = ${zh[0]}`);
  else if (got.has(zh[0])) base.same++;
  else base.differ.push(`${en[0]}: 編年史「${zh[0]}」 EE2「${[...got].join("/")}」`);
}

// 2. Stat lines of validated affixes and innate modifiers.
const ee2Stats = new Map();
for (const s of stats.flatMap(row => row.stats ?? [row])) if (s.ref) for (const m of s.matchers ?? []) if (m.string) {
  const k = statKey(s.ref); (ee2Stats.get(k) ?? ee2Stats.set(k, []).get(k)).push(m.string);
}
const lines = new Map();
for (const a of [...v.catalog.affixes, ...v.catalog.implicit]) for (const l of a.lines) if (l.en && l.label) lines.set(statKey(l.en) + "\u0000" + l.label, l);
const stat = { total: 0, same: 0, sameButSpacing: 0, differ: [], missing: [] };
for (const l of lines.values()) {
  stat.total++;
  const cands = ee2Stats.get(statKey(l.en));
  if (!cands) { stat.missing.push(`${l.en} = ${l.label}`); continue; }
  const key = statKey(l.label.normalize("NFC"));
  if (cands.some(c => statKey(c.normalize("NFC")) === key)) stat.same++;
  else if (cands.some(c => squash(c) === squash(l.label))) stat.sameButSpacing++;
  else stat.differ.push(`${l.en}\n   編年史「${l.label}」\n   EE2「${[...new Set(cands)].join(" | ")}」`);
}
const affixNames = new Set(v.catalog.affixes.map(a => a.label)).size;
const report = { pinned: "a025aebee21c7cda8076186806df482bba791204", bases: { total: base.total, same: base.same, differ: base.differ.length, missing: base.missing.length }, statLines: { total: stat.total, same: stat.same, sameButSpacing: stat.sameButSpacing, differ: stat.differ.length, missing: stat.missing.length }, affixNamesOnlyInPoe2db: affixNames };
console.log(JSON.stringify(report, null, 1));
await writeFile(outPath, JSON.stringify(report, null, 1) + "\n\n## base differ\n" + base.differ.join("\n") + "\n\n## base missing\n" + base.missing.join("\n") + "\n\n## stat differ\n" + stat.differ.join("\n") + "\n\n## stat missing\n" + stat.missing.join("\n"));
