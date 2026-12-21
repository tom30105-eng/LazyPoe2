// zh-TW items identified with the bundled EE2 cmn-Hant texts (FR/ES mechanism), compared with the same
// item copied from the English client. Taiwanese lines are built from the data itself (template + rolls),
// without spaces, like the live client: no hand-written mod text that could be wrong.
import { describe, expect, it } from "vitest";
import { modData, readItem } from "../mod-data";
import { statKey, statValues } from "./french";
import { currentModTiers, modPool, possibleMods, type ModDef } from "./possible-mods";

const zh = modData.zhTW!;
const zhName = (english: string) => Object.keys(zh.bases).find((name) => zh.bases[name] === english)!;

/** A rolled English line ("+(10-19) to maximum Life" -> "+15(10-19) to maximum Life"). */
const rolled = (line: string) => line.replace(/\((\d+)-(\d+)\)/g, (_, low, high) => `${low}(${low}-${high})`);
/** The same line as the Taiwanese client copies it. */
function zhLine(english: string): string {
  const template = zh.toFrench[statKey(english)];
  if (!template) throw new Error(`no zh-TW text for ${english}`);
  const values = statValues(english);
  let i = 0;
  return template.replace(/\+#/g, "#").replace(/#/g, () => values[i++] ?? "#").replace(/\s+/g, "");
}

/** Picks prefixes and suffixes of the base (distinct groups, one line each, a known Chinese text). */
function pick(base: string, prefixes: number, suffixes: number, itemLevel: number) {
  const pool = modPool(base, modData);
  const taken = new Set<string>();
  const chosen: { def: ModDef; tier: number }[] = [];
  for (const [kind, count] of [["prefix", prefixes], ["suffix", suffixes]] as const) {
    let left = count;
    for (const def of [...pool].sort((x, y) => y.level - x.level)) {
      if (!left) break;
      if (def.kind !== kind || def.level > itemLevel || def.text.includes("\n") || def.groups.some((g) => taken.has(g))) continue;
      if (!zh.toFrench[statKey(def.text)]) continue;
      const family = pool.filter((d) => d.kind === kind && statKey(d.text) === statKey(def.text)).sort((a, b) => b.level - a.level);
      if (family.filter((d) => d.level === def.level).length !== 1) continue;
      chosen.push({ def, tier: family.indexOf(def) + 1 });
      def.groups.forEach((g) => taken.add(g));
      left--;
    }
  }
  return chosen;
}

function copies(base: string, rarity: "Magic" | "Rare", itemLevel: number, prefixes: number, suffixes: number) {
  const mods = pick(base, prefixes, suffixes, itemLevel);
  const cls = modData.bases[base].itemClass;
  const kindZh = { prefix: "前綴", suffix: "後綴" } as const;
  const kindEn = { prefix: "Prefix", suffix: "Suffix" } as const;
  const zhBlocks = mods.map(({ def, tier }) => `{ ${kindZh[def.kind as "prefix"]} "測試"(階層：${tier}) }\n${zhLine(rolled(def.text))}`);
  const enBlocks = mods.map(({ def, tier }) => `{ ${kindEn[def.kind as "prefix"]} Modifier "${def.name}" (Tier: ${tier}) }\n${rolled(def.text)}`);
  const zhTitle = rarity === "Rare" ? `測試 名稱\n${zhName(base)}` : `乳白色的喜悅之${zhName(base)}`;
  const enTitle = rarity === "Rare" ? `Test Name\n${base}` : `${base}`;
  return {
    mods,
    zh: `物品種類: 測試\n稀有度: ${rarity === "Rare" ? "稀有" : "魔法"}\n${zhTitle}\n--------\n物品等級: ${itemLevel}\n--------\n${zhBlocks.join("\n")}`,
    en: `Item Class: ${cls}\nRarity: ${rarity}\n${enTitle}\n--------\nItem Level: ${itemLevel}\n--------\n${enBlocks.join("\n")}`,
  };
}

describe("zh-TW with EE2 texts", () => {
  it.each([
    ["Heavy Belt", "Rare", 79, 3, 3],
    ["Chiming Staff", "Rare", 29, 2, 2],
    ["Iron Ring", "Magic", 30, 1, 1],
    ["Ruby Ring", "Magic", 70, 1, 1],
    ["Lazuli Ring", "Rare", 75, 2, 2],
    ["Studded Vest", "Rare", 70, 3, 2],
  ] as const)("reads %s like the English copy", (base, rarity, itemLevel, prefixes, suffixes) => {
    const { mods, zh: zhText, en } = copies(base, rarity, itemLevel, prefixes, suffixes);
    expect(mods.length).toBe(prefixes + suffixes);
    const tw = readItem(zhText)!;
    const english = readItem(en)!;
    expect(tw.zhTwSource).toBe("ee2");
    expect(tw.baseType).toBe(base);
    expect(tw.mods.map((m) => [m.kind, m.name, m.tier])).toEqual(english.mods.map((m) => [m.kind, m.name, m.tier]));
    expect(possibleMods(tw, modData)).toBeDefined();
    expect(possibleMods(tw, modData)).toEqual(possibleMods(english, modData));
    expect(currentModTiers(tw, modData)).toEqual(currentModTiers(english, modData));
  });

  const belt = () => copies("Heavy Belt", "Rare", 79, 2, 2).zh;

  it("fails closed on an unknown modifier text", () => {
    expect(possibleMods(readItem(`${belt()}\n{ 後綴 "測試"(階層：1) }\n這是一條不存在的詞綴`)!, modData)).toBeUndefined();
  });

  it("fails closed without tiers (plain copy) or with a tier the family does not have", () => {
    expect(possibleMods(readItem(belt().replace(/\{[^}]*\}\n/g, ""))!, modData)).toBeUndefined();
    expect(possibleMods(readItem(belt().replace(/階層：\d+/, "階層：99"))!, modData)).toBeUndefined();
  });

  it("fails closed on a tier above the item level", () => {
    const { mods, zh: text } = copies("Heavy Belt", "Rare", 79, 2, 2);
    const highest = Math.max(...mods.map(({ def }) => def.level));
    expect(highest).toBeGreaterThan(1);
    expect(possibleMods(readItem(text)!, modData)).toBeDefined();
    expect(possibleMods(readItem(text.replace("物品等級: 79", `物品等級: ${highest - 1}`))!, modData)).toBeUndefined();
  });

  it("does not guess a base: unknown names, rare names by substring, magic names with trailing text", () => {
    expect(readItem(belt().replace("重革腰帶", "不存在的腰帶"))!.zhTwSource).toBeUndefined();
    expect(readItem(belt().replace("重革腰帶", "某某重革腰帶"))!.zhTwSource).toBeUndefined();
    const magic = copies("Ruby Ring", "Magic", 70, 1, 1).zh;
    expect(readItem(magic)!.baseType).toBe("Ruby Ring");
    expect(readItem(magic.replace("紅玉戒指", "紅玉戒指X"))!.zhTwSource).toBeUndefined();
  });

  it("reads lines observed on the Taiwanese client and POE2DB tw (not generated from EE2)", () => {
    // Real lines: a live Heavy Belt copy and POE2DB tw pages. The tier comes from the English data.
    const lines = ["+121(120-139)最大生命", "+38(36-40)%閃電抗性", "+30(26-30)%火焰抗性", "+6(5-8)點力量"];
    const english = ["+(120-139) to maximum Life", "+(36-40)% to Lightning Resistance", "+(26-30)% to Fire Resistance", "+(5-8) to Strength"];
    const pool = modPool("Heavy Belt", modData);
    const blocks = english.map((text, i) => {
      const def = pool.find((d) => d.text === text)!;
      const family = pool.filter((d) => d.kind === def.kind && d.type === def.type).sort((a, b) => b.level - a.level);
      return { def, block: `{ ${def.kind === "prefix" ? "前綴" : "後綴"} "測試"(階層：${family.indexOf(def) + 1}) }\n${lines[i]}` };
    });
    const item = readItem(`物品種類: 腰帶\n稀有度: 稀有\n腐屍 縛靈\n重革腰帶\n--------\n物品等級: 82\n--------\n${blocks.map((b) => b.block).join("\n")}`)!;
    expect(item.mods.map((m) => m.canonicalId)).toEqual(blocks.map((b) => b.def.id));
    expect(possibleMods(item, modData)).toBeDefined();
  });

  it("fails closed on crafted or desecrated modifiers, unknown blocks and other roll ranges", () => {
    const text = belt();
    for (const word of ["已工藝", "已褻瀆"]) expect(possibleMods(readItem(text.replace("{ 後綴 ", `{ ${word} 後綴 `))!, modData)).toBeUndefined();
    expect(possibleMods(readItem(`${text}\n{ 未知標頭 }\n+5未知數值`)!, modData)).toBeUndefined();
    const range = text.match(/\((\d+)-(\d+)\)/)!;
    expect(possibleMods(readItem(text.replace(range[0], `(${range[1]}-${Number(range[2]) + 1})`))!, modData)).toBeUndefined();
  });

  it("does not fall back to EE2 for a base the reviewed data knows but cannot verify", () => {
    // 聖禮箭袋 is a reviewed base: a wrong item class must stay unresolved, not be re-read through EE2.
    const quiver = readItem(`物品種類: 戒指\n稀有度: 稀有\n測試 名稱\n聖禮箭袋\n--------\n物品等級: 70`)!;
    expect(quiver.zhTwSource).toBeUndefined();
    expect(possibleMods(quiver, modData)).toBeUndefined();
  });

  it("fails closed on duplicate groups and on corrupted items", () => {
    const text = belt();
    const first = text.match(/\{ 前綴[^\n]*\n[^\n]*/)![0];
    expect(possibleMods(readItem(`${text}\n${first}`)!, modData)).toBeUndefined();
    expect(possibleMods(readItem(`${text}\n--------\n已汙染`)!, modData)).toBeUndefined();
  });
});
