// Optional local validation with legitimately obtained input. The generated source stays outside Git.
// @ts-expect-error Node-only test, without @types/node in the frontend project.
import { readFileSync } from "node:fs";
// @ts-expect-error Node-only test, without @types/node in the frontend project.
import process from "node:process";
import { expect, it } from "vitest";
import confirmed from "./data/zh-tw-confirmed.json";
import { modData, readItem } from "./mod-data";
import { possibleMods } from "./item/possible-mods";
import { unreadZhTwLines } from "./item/zh-tw";
import { validateSource } from "./zh-tw-source";
import { localCraft } from "./zh-tw-craft-local";
import { gameName, language, modText } from "./i18n";

const localInput = process.env.LAZYPOE2_TW_SOURCE;

it.skipIf(!localInput)("compares weapon, armour and jewellery with real paired source evidence", async () => {
  const validated = await validateSource(JSON.parse(readFileSync(localInput!, "utf8")), modData, confirmed);
  const cases = [
    { base: "Crude Bow", zh: "粗製弓", cls: "Bows", twCls: "弓", property: "物理傷害: 7-12\n暴擊率: 5.00%\n每秒攻擊次數: 1.20", prefixTier: 8, prefixId: "LocalIncreasedPhysicalDamagePercent1", prefix: "重量的", zhLine: "增加45(40-49)%物理傷害", enLine: "45(40-49)% increased Physical Damage", suffixId: "Dexterity1", suffix: "貓鼬之", suffixLine: "+6(5-8)點敏捷", suffixEn: "+6(5-8) to Dexterity" },
    { base: "Rusted Cuirass", zh: "生鏽胸甲", cls: "Body Armours", twCls: "胸甲", property: "護甲值: 20", prefixTier: 13, prefixId: "IncreasedLife1", prefix: "健壯之", zhLine: "+15(10-19)最大生命", enLine: "+15(10-19) to maximum Life", suffixId: "Strength1", suffix: "野蠻之", suffixLine: "+6(5-8)點力量", suffixEn: "+6(5-8) to Strength" },
    { base: "Ruby Ring", zh: "紅玉戒指", cls: "Rings", twCls: "戒指", property: "", prefixTier: 8, prefixId: "IncreasedLife1", prefix: "健壯之", zhLine: "+15(10-19)最大生命", enLine: "+15(10-19) to maximum Life", suffixId: "Strength1", suffix: "野蠻之", suffixLine: "+6(5-8)點力量", suffixEn: "+6(5-8) to Strength", implicit: "RingImplicitFireResistance1" },
  ];
  // Original synthetic item bodies, never a player's complete pasted item.
  try {
    localCraft.value = validated;
    language.value = "zh-TW";
    expect(gameName("Ruby Ring")).toBe("紅玉戒指");
    expect(modText("+(10-19) to maximum Life")).toBe("+(10-19)最大生命");
    for (const example of cases) {
      const prefix = modData.mods.find(m => m.id === example.prefixId)!;
      const suffix = modData.mods.find(m => m.id === example.suffixId)!;
      const implicitTw = example.implicit ? "\n--------\n{ 固定詞綴 }\n+25(20-30)%火焰抗性" : "";
      const implicitEn = example.implicit ? "\n--------\n{ Implicit Modifier }\n+25(20-30)% to Fire Resistance" : "";
      const property = example.property ? `\n--------\n${example.property}` : "";
      const tw = `物品種類: ${example.twCls}\n稀有度: 稀有\n合成測試物品\n${example.zh}${property}\n--------\n需求:\n等級: 10\n--------\n物品等級: 75${implicitTw}\n--------\n{ 前綴 "${example.prefix}"(階層：${example.prefixTier}) }\n${example.zhLine}\n--------\n{ 後綴 "${example.suffix}"(階層：8) }\n${example.suffixLine}`;
      const en = `Item Class: ${example.cls}\nRarity: Rare\nSynthetic item\n${example.base}\n--------\nItem Level: 75${implicitEn}\n--------\n{ Prefix Modifier "${prefix.name}" (Tier: ${example.prefixTier}) }\n${example.enLine}\n--------\n{ Suffix Modifier "${suffix.name}" (Tier: 8) }\n${example.suffixEn}`;
      const parsed = readItem(tw)!;
      expect(parsed.baseType, example.base).toBe(example.base);
      expect(parsed.mods.map(mod => mod.canonicalId), example.base).toEqual([...(example.implicit ? [example.implicit] : []), example.prefixId, example.suffixId]);
      expect(possibleMods(parsed, modData), example.base).toBeDefined();
      expect(possibleMods(parsed, modData)).toEqual(possibleMods(readItem(en)!, modData));
      const unread = readItem(`${tw}\n--------\n未知詞綴`)!;
      expect(possibleMods(unread, modData)).toBeDefined();
      expect(unreadZhTwLines(unread)).toEqual(["未知詞綴"]);
      // Without its implicit the POE2DB path can't verify the item; EE2 reads it (implicits aren't predicted from).
      if (example.implicit) expect(readItem(tw.replace(implicitTw, ""))!.zhTwSource).toBe("ee2");
    }
    // Live-client shapes: bare [Resistances] markup in the implicit proof, an evasion prefix whose RePoE
    // type differs from its group, and a magic name without spaces.
    const prismatic = readItem("物品種類: 戒指\n稀有度: 稀有\n合成測試物品\n三相戒指\n--------\n物品等級: 56\n--------\n{ 固定詞綴 }\n+8(7-10)%全元素抗性\n--------\n{ 前綴 \"雜技的\"(階層：7) }\n+41(39-51)閃避值\n--------\n{ 後綴 \"獵鷹之\"(階層：5) }\n+18(17-20)點敏捷")!;
    expect(prismatic.mods.map(mod => mod.canonicalId)).toEqual(["RingImplicitAllResistances1", "IncreasedEvasionRating3", "Dexterity4"]);
    expect(possibleMods(prismatic, modData)).toBeDefined();
    const crafted = readItem("物品種類: 戒指\n稀有度: 稀有\n合成測試物品\n三相戒指\n--------\n物品等級: 80\n--------\n{ 固定詞綴 }\n+8(7-10)%全元素抗性\n--------\n{ 已工藝 後綴 \"出境之\"(階層：3) }\n+17(16-19)%混沌抗性")!;
    expect(crafted.zhTwSource).toBe("ee2");
    expect(possibleMods(crafted, modData)).toBeDefined();
    const magic = readItem("物品種類: 戒指\n稀有度: 魔法\n乳白色的喜悅之紅玉戒指\n--------\n物品等級: 70\n--------\n{ 固定詞綴 }\n+26(20-30)%火焰抗性\n--------\n{ 前綴 \"乳白色的\"(階層：6) }\n+83(80-89)最大魔力\n--------\n{ 後綴 \"喜悅之\"(階層：5) }\n增加29(20-29)%魔力回復率")!;
    expect(magic.baseType).toBe("Ruby Ring");
    // Level 1 base: no requirements block before its implicit on the source page.
    const lazuli = readItem("物品種類: 戒指\n稀有度: 稀有\n合成測試物品\n青金石戒指\n--------\n物品等級: 59\n--------\n{ 固定詞綴 }\n+26(20-30)最大魔力\n--------\n{ 前綴 \"雪白的\"(階層：3) }\n增加23(23-28)%冰冷傷害\n--------\n{ 後綴 \"掃蕩之\"(階層：2) }\n增加12(11-14)%找到的物品稀有度\n--------\n{ 後綴 \"多彩之\"(階層：2) }\n+13(12-14)%全元素抗性")!;
    expect(lazuli.baseType).toBe("Lazuli Ring");
    expect(lazuli.mods[0].canonicalId).toBe("RingImplicitIncreasedMana1");
    expect(possibleMods(lazuli, modData)).toBeDefined();
    expect(possibleMods(magic, modData)).toBeDefined();
  } finally { localCraft.value = undefined; language.value = "en"; }
});
