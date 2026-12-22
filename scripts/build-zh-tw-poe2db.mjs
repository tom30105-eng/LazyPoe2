// Run using Node 24+ against locally obtained paired pages and pinned RePoE base files.
import { readFile, readdir, realpath, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { extractPage, validateSource, baseHashes, sourceVersion, selectImplicitProofs } from "../src/zh-tw-source.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const [directory, output, observedOn] = process.argv.slice(2);
if (!directory || !output || !/^\d{4}-\d{2}-\d{2}$/.test(observedOn ?? "")) throw new Error("Usage: node scripts/build-zh-tw-poe2db.mjs <local-source-dir> <external-output.json> <observation-date YYYY-MM-DD>");
const target = join(await realpath(dirname(resolve(output))), basename(output));
const outside = relative(await realpath(root), target);
if (!outside.startsWith("../") && !outside.startsWith("..\\")) throw new Error("Output must be outside the checkout");
const files = await readdir(directory);
const pairs = [];
for (const file of files.filter(name => /^[A-Za-z_]+-us\.html$/.test(name)).sort()) {
  const category = file.slice(0, -8);
  const us = extractPage(await readFile(join(directory, file), "utf8"));
  const tw = extractPage(await readFile(join(directory, `${category}-tw.html`), "utf8"));
  pairs.push({ category, us, tw });
}
if (!pairs.length) throw new Error("No paired category pages found");
const repoe = {};
for (const cls of Object.keys(baseHashes)) if (files.includes(`${cls}.json`)) repoe[cls] = await readFile(join(directory, `${cls}.json`), "utf8");
const data = JSON.parse(await readFile(join(root, "src/data/mod-data.json"), "utf8"));
const confirmed = JSON.parse(await readFile(join(root, "src/data/zh-tw-confirmed.json"), "utf8"));
const implicitProofs = files.includes("mods.json") ? selectImplicitProofs(JSON.parse(await readFile(join(directory, "mods.json"), "utf8"))) : {};
const evidence = { kind: "poe2db-pairs-v1", canonicalVersion: sourceVersion, observedOn, pairs, repoe, implicitProofs };
const { counts } = await validateSource(evidence, data, confirmed);
const json = JSON.stringify(evidence);
try {
  await writeFile(target, json, { flag: "wx" });
} catch (error) {
  if (error.code !== "EEXIST" || await readFile(target, "utf8") !== json) throw error;
}
console.log(JSON.stringify({ categories: pairs.map(p => p.category), counts }));
