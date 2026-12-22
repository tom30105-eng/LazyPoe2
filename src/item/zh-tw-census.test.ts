// Every modifier of every kind of base, written as the Taiwanese client does and read back. A text that
// can't be read has to be listed below: a data refresh that breaks one fails here, not on a live item.
import { describe, expect, it } from "vitest";
import { modData, readItem } from "../mod-data";
import { frenchModText, statKey } from "./french";
import { canSpawn, modPool, type ModDef } from "./possible-mods";

const zh = modData.zhTW!;
const zhBase: Record<string, string> = {};
for (const [name, en] of Object.entries(zh.bases)) zhBase[en] ??= name;

/** One roll inside each range: 12(8-12), as advanced copies show them. */
const rolled = (text: string) => text.replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, "$2($1-$2)");

/** The lines the client shows, or undefined when the data has no Chinese text for one. */
function copied(text: string): string[] | undefined {
  const whole = text.replace(/\n/g, " ");
  const known = (line: string) => Object.prototype.hasOwnProperty.call(zh.toFrench, statKey(line));
  const parts = text.split("\n").every(known) ? text.split("\n") : known(whole) ? [whole] : undefined;
  return parts?.flatMap((line) => rolled(frenchModText(line, zh)).replace(/\+\+/g, "+").split("\n")).map((line) => line.replace(/ /g, ""));
}

function read(base: string, def: ModDef, tier: number, lines: string[]) {
  return readItem(`物品種類: 測試\n稀有度: 稀有\n測試 名稱\n${zhBase[base]}\n--------\n物品等級: 100\n--------\n` +
    `{ ${def.kind === "prefix" ? "前綴" : "後綴"} "測試"(階層：${tier}) }\n${lines.join("\n")}`)?.mods[0]?.canonicalId;
}

/** Texts without a Taiwanese wording in the pinned EE2 data: these stay unread, and the item says so. */
const NO_TEXT = [
  "(30-50)% of Elemental Damage is taken from Mana before Life",
  "Monsters deal (12-9)% reduced Damage",
  "Monsters deal (8-7)% reduced Damage",
  "Monsters deal 6% reduced Damage",
  "Spells which do not already consume Power Charges consume a Power Charge if able to deal (10-15)% more Damage",
];
const NO_TEXT_SPECIAL = [
  "Curse Skills have (-30-50)% increased Skill Effect Duration",
  "Grants Skill: Heart of Ice",
  "Grants Skill: Sigil of Power",
  "Inflicts Corrupted Blood equal to (25-35)% of Physical Hit Damage",
  "Legacy of Legacy of &lt;Utility Flask&gt;",
  "Trigger Accelerated Growth when you Drench an enemy",
  "Trigger Elemental Discharge when you Consume Ignite",
  "Walking Calamity remains active in Werewolf and Wyvern Forms",
];
const NO_TEXT_ESSENCE = [
  "Allocates a random Notable Passive Skill",
  "Increases and Reductions to Cold and Fire Damage in Radius are transformed to apply to Lightning Damage",
  "Increases and Reductions to Cold and Lightning Damage in Radius are transformed to apply to Fire Damage",
  "Increases and Reductions to Fire and Lightning Damage in Radius are transformed to apply to Cold Damage",
  "Mark of the Abyssal Lord",
  "Notable Passive Skills in Radius also grant +(5-7)% to Cold Resistance",
  "Notable Passive Skills in Radius also grant +(5-7)% to Lightning Resistance",
  "Upgrades Radius to Large25% reduced Effect of Small Passive Skills in Radiuslocal jewel effect base radius 300",
];
/** Two definitions with the same text and groups: either one is right. */
const SAME = [["AbyssModGenWeaponKurgalSuffixAttackCostEfficiency", "AbyssModAllMacesKurgalSuffixCostEfficiencyOfAttackSkills"], ["AbyssModDaggerKurgalSuffixShadeLimit", "MaximumShades1"]];
const same = (id: string | undefined, def: ModDef) => id === def.id || SAME.some((ids) => ids.includes(id ?? "") && ids.includes(def.id));

function census(poolOf: (base: string) => ModDef[], tiered: boolean) {
  const seen = new Set<string>(), noText = new Set<string>(), wrong: string[] = [];
  let total = 0, found = 0;
  for (const base of Object.keys(modData.bases)) {
    if (!zhBase[base]) continue;
    const pool = poolOf(base), regular = modPool(base, modData);
    const signature = [...pool, ...regular].map((def) => def.id).join();
    if (!pool.length || seen.has(signature)) continue;
    seen.add(signature);
    for (const def of pool) {
      if (def.kind !== "prefix" && def.kind !== "suffix") continue;
      total++;
      const lines = copied(def.text);
      if (!lines) { noText.add(def.text.replace(/\n/g, " | ")); continue; }
      const tier = tiered ? pool.filter((d) => d.kind === def.kind && d.type === def.type).sort((a, b) => b.level - a.level).indexOf(def) + 1 : 1;
      const ids = [lines, [...lines].reverse()].map((order) => read(base, def, tier, order));
      if (ids.every((id) => same(id, def))) found++;
      else wrong.push(`${base} ${def.id} -> ${ids.join("/")} ${lines.join("|")}`);
    }
  }
  return { pools: seen.size, total, found, noText: [...noText].sort(), wrong };
}

describe("zh-TW census", () => {
  it("reads every regular modifier, in either line order", () => {
    const result = census((base) => modPool(base, modData), true);
    expect(result.wrong).toEqual([]);
    expect(result.noText).toEqual(NO_TEXT);
    expect(result.total).toBeGreaterThan(11000);
  }, 120000);

  it("reads abyssal and bloodforged modifiers", () => {
    const result = census((base) => [...modData.desecrated, ...(modData.bloodforged ?? [])].filter((def) => canSpawn(def, modData.bases[base])), false);
    expect(result.wrong).toEqual([]);
    expect(result.noText).toEqual(NO_TEXT_SPECIAL);
    expect(result.total).toBeGreaterThan(1000);
  }, 120000);

  it("reads essence, alloy and emotion modifiers", () => {
    const unread = new Set<string>();
    for (const { targets } of modData.essences) for (const target of targets) {
      const base = Object.keys(modData.bases).find((name) => zhBase[name] && modPool(name, modData).length &&
        (target.bases ? target.bases.includes(name) : target.classes.includes(modData.bases[name].itemClass)));
      const lines = copied(target.text.replace(/([a-z])(?=[+(\d])/g, "$1\n").replace("Strength, Dexterity or Intelligence", "Strength"));
      if (!base || !lines || !read(base, { kind: target.kind ?? "prefix" } as ModDef, 1, lines)) unread.add(target.text);
    }
    expect([...unread].sort()).toEqual(NO_TEXT_ESSENCE);
  });
});
