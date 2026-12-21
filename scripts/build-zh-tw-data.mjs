// Local candidate audit only. No generated candidate data is bundled or committed.
import { createHash } from "node:crypto";
import { readFile, realpath, writeFile } from "node:fs/promises";
import { dirname, basename, join, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { statKey } from "./build-spanish-data.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const commit = "a025aebee21c7cda8076186806df482bba791204";
const source = `https://raw.githubusercontent.com/Kvan7/Exiled-Exchange-2/${commit}/renderer/public/data/cmn-Hant/`;
const expected = {
  items: "dfdb92725bed683df3b75d26d775ab421861ea86dba176812b6c2e756066e84c",
  stats: "d2a596a3a346f3ba7aec715275b26e6e36a1ad813ab8e06a149068956b1d2fce",
};

function rows(text, input) {
  const parsed = text.split(/\r?\n/).flatMap((line, i) => {
    if (!line.trim()) return [];
    try {
      const row = JSON.parse(line);
      if (!row || typeof row !== "object" || Array.isArray(row)) throw new Error("expected an object");
      return [row];
    } catch (error) {
      throw new Error(`${input}:${i + 1}: ${error.message}`);
    }
  });
  if (!parsed.length) throw new Error(`${input}: empty input`);
  return parsed;
}

const localizedKey = (text) => statKey(text.normalize("NFC"));

function indexCandidates(entries, reviewed) {
  const index = new Map();
  for (const [key, identity] of entries) {
    if (!index.has(key)) index.set(key, new Map());
    index.get(key).set(JSON.stringify(identity), identity);
  }
  const confirmed = new Map();
  for (const [key, identity] of reviewed) {
    if (!confirmed.has(key)) confirmed.set(key, []);
    confirmed.get(key).push(identity);
  }
  const counts = { eligible: entries.length, uniqueKeys: index.size, duplicates: 0, confirmed: 0, candidate: 0, conflicting: 0 };
  const records = [...index].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, candidates]) => {
    const identities = [...candidates.values()];
    const authority = confirmed.get(key);
    const matches = authority?.some((entry) => JSON.stringify(entry) === JSON.stringify(identities[0]));
    const status = identities.length > 1 || (authority && !matches) ? "conflicting" : matches ? "confirmed" : "candidate";
    counts[status]++;
    return { key, status, identities };
  });
  counts.duplicates = entries.length - records.reduce((total, record) => total + record.identities.length, 0);
  return { counts, records };
}

export function buildZhTwCandidates(itemsText, statsText, canonical, confirmed) {
  const items = rows(itemsText, "items.ndjson");
  const stats = rows(statsText, "stats.ndjson");
  const verifiedLines = [...confirmed.affixes, ...confirmed.implicit].flatMap(({ lines }) => lines);
  const canonicalStats = new Set([
    ...canonical.mods.flatMap(({ text }) => [statKey(text), ...text.split("\n").map(statKey)]),
    ...verifiedLines.map(({ en }) => statKey(en)),
  ]);
  const bases = indexCandidates(
    items.filter((row) => row.namespace === "ITEM" && typeof row.name === "string" && row.name.trim() &&
      typeof row.refName === "string" && Object.hasOwn(canonical.bases, row.refName))
      .map((row) => [row.name.normalize("NFC").trim(), { ref: row.refName }]),
    confirmed.bases.map(({ label, name }) => [label, { ref: name }]),
  );
  const templates = indexCandidates(
    stats.flatMap((row) => row.stats ?? [row]).flatMap((row) => {
      if (typeof row.ref !== "string" || !canonicalStats.has(statKey(row.ref))) return [];
      return (row.matchers ?? []).filter((matcher) => typeof matcher.string === "string" && matcher.string.trim())
        .map((matcher) => [localizedKey(matcher.string), {
          ref: statKey(row.ref), statId: typeof row.id === "string" ? row.id : null, negate: !!matcher.negate,
        }]);
    }),
    verifiedLines.map(({ label, en, statId }) => [localizedKey(label), { ref: statKey(en), statId, negate: false }]),
  );
  return {
    locale: "zh-TW", source, commit, canonicalVersion: canonical.version,
    inputRows: { items: items.length, stats: stats.length }, bases, templates,
  };
}

async function main() {
  const [input, output] = process.argv.slice(2);
  if (!input || !output) throw new Error("Usage: node scripts/build-zh-tw-data.mjs <external input dir> <external output.json>");
  const target = join(await realpath(dirname(resolve(output))), basename(output));
  const checkout = await realpath(root);
  const outside = relative(checkout, target);
  if (!outside.startsWith("../") && !outside.startsWith("..\\")) throw new Error("Output must be outside the checkout");
  const [items, stats, canonical, confirmed] = await Promise.all([
    readFile(join(input, "items.ndjson")), readFile(join(input, "stats.ndjson")),
    readFile(join(root, "src/data/mod-data.json"), "utf8").then(JSON.parse),
    readFile(join(root, "src/data/zh-tw-confirmed.json"), "utf8").then(JSON.parse),
  ]);
  for (const [name, bytes] of [["items", items], ["stats", stats]]) {
    if (createHash("sha256").update(bytes).digest("hex") !== expected[name]) throw new Error(`${name}.ndjson does not match pinned input`);
  }
  const result = buildZhTwCandidates(items.toString("utf8"), stats.toString("utf8"), canonical, confirmed);
  const json = JSON.stringify({ ...result, inputSha256: expected }, null, 2) + "\n";
  try {
    await writeFile(target, json, { flag: "wx" });
  } catch (error) {
    if (error.code !== "EEXIST" || await readFile(target, "utf8") !== json) throw error;
  }
  console.log(JSON.stringify({ inputRows: result.inputRows, bases: result.bases.counts, templates: result.templates.counts }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
