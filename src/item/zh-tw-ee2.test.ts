// zh-TW items identified with the bundled EE2 cmn-Hant texts (FR/ES mechanism), compared with the same
// item copied from the English client. Taiwanese lines are built from the data itself (template + rolls),
// without spaces, like the live client: no hand-written mod text that could be wrong.
import { describe, expect, it } from "vitest";
import { modData, readItem } from "../mod-data";
import { statKey, statValues } from "./french";
import { parseItem } from "./parser";
import { resolveZhTw, unreadZhTwLines, type ZhTwCatalog } from "./zh-tw";
import confirmed from "../data/zh-tw-confirmed.json";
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

const LIVE = {
  ruby: `物品種類: 戒指
稀有度: 稀有
測試 名稱
紅玉戒指
--------
物品等級: 41
--------
{ 固定詞綴 }
+23(20-30)%火焰抗性
--------
{ 前綴 "嗡嗡的"(階層：8) }
攻擊附加1至14(10-15)閃電傷害
{ 前綴 "綠寶石的"(階層：12) }
+10(10-14)最大魔力
{ 後綴 "溫暖之"(階層：3) }
增加12(8-12)%魔力回復率
增加5%照亮範圍
{ 後綴 "包覆之"(階層：3) }
每個被擊殺的敵人，獲得14(10-14)魔力
{ 後綴 "暴風之"(階層：6) }
+17(16-20)%閃電抗性`,
  heavyBelt: `物品種類: 腰帶
稀有度: 稀有
測試 名稱
重革腰帶
--------
物品等級: 58
--------
{ 固定詞綴 }
增加25(20-30)%暈眩門檻
--------
{ 前綴 "翠綠的"(階層：2) }
藥劑每秒獲得0.55(0.5-0.55)充能
{ 後綴 "海豹之"(階層：8) }
+10(6-10)%冰冷抗性
{ 後綴 "品味之"(階層：3) }
減少17(19-17)%藥劑充能使用
{ 後綴 "窯爐之"(階層：5) }
+24(21-25)%火焰抗性`,
  dagger: `物品種類: 匕首
稀有度: 稀有
測試 名稱
充能短劍
--------
物品等級: 61
--------
{ 固定詞綴 }
以此武器施加的穿刺為觸電穿刺
--------
{ 前綴 "電震的"(階層：4) }
附加2(1-6)至89(85-107)閃電傷害
{ 前綴 "旅人的"(階層：7) }
增加23(20-24)%物理傷害
+42(21-46)命中值
{ 後綴 "聲望之"(階層：5) }
增加15(14-16)%攻擊速度
{ 後綴 "衝突之"(階層：3) }
全部近戰技能的等級+2
{ 後綴 "光明之"(階層：2) }
+34(21-40)命中值
增加10%照亮範圍`,
  staff: `物品種類: 長杖
稀有度: 魔法
火花的瞳孔之電流長杖
--------
物品等級: 5
--------
賦予技能: 等級 2 雷彈
--------
{ 前綴 "火花的"(階層：5) — 閃電, 法術 }
+1全部閃電法術技能等級
{ 後綴 "瞳孔之"(階層：8) — 屬性 }
+7(5-8)點智慧`,
  coldstaff: `物品種類: 長杖
稀有度: 稀有
不祥 之曲
極寒長杖
--------
物品等級: 25
--------
賦予技能: 等級 7 冰凍裂片
--------
{ 前綴 "咒術師的"(階層：6) — 法術, 魔力 }
18(15-18)%更多法術傷害
+47(41-48)最大魔力
{ 前綴 "結冰的"(階層：5) }
+1全部冰冷法術技能等級
{ 前綴 "綠寶石的"(階層：11) }
+21(20-28)最大魔力
{ 後綴 "浩劫之"(階層：5) }
增加58(50-59)%法術暴擊率
{ 後綴 "靈活應變之"(階層：6) }
增加20(19-23)%施法速度`,
  focus: `物品種類: 法器
稀有度: 稀有
苦痛 榮耀之紋
螺旋法器
--------
能量護盾: 117 (augmented)
--------
需求: 等級 52, 73 (unmet) 智慧
--------
物品等級: 65
--------
{ 前綴 "熾烈的"(階層：4) }
+53(48-60)最大能量護盾
{ 前綴 "深藍的"(階層：2) }
+141(125-149)最大魔力
{ 前綴 "寧靜的"(階層：5) }
增加17(14-20)%能量護盾
+12(9-16)最大魔力
{ 後綴 "血禍之"(階層：2) }
增加52(47-53)%法術暴擊率
{ 後綴 "瞳孔之"(階層：8) }
+6(5-8)點智慧`,
  sword: `物品種類: 雙手劍
稀有度: 稀有
迷途 利勾
恐懼長劍
--------
雙手劍
品質: +20% (augmented)
物理傷害: 174 到 372 (augmented)
火焰傷害: 59 到 88 (fire)
--------
需求: 等級 61, 180 (augmented) 力量, 127 (augmented) 敏捷
--------
物品等級: 67
--------
增加36%物理傷害 (rune)
--------
{ 固定詞綴 }
擊殺時威嚇處於你存在範圍中的敵人
--------
{ 前綴 "砥礪的"(階層：6) }
附加11(10-16)至27(18-28)物理傷害
{ 前綴 "狠毒的"(階層：5) }
增加87(85-109)%物理傷害
{ 前綴 "焚燒的"(階層：4) }
附加59(51-64)至88(77-98)火焰傷害
{ 後綴 "浩劫之"(階層：5) }
增加21(17-26)%暴擊率
{ 後綴 "技巧之"(階層：8) }
增加6(5-7)%攻擊速度
{ 後綴 "戰鬥之"(階層：3) }
增加56(51-60)%暈眩累積
--------
備註: ~b/o 6 chaos`,
  boots: `物品種類: 鞋子
稀有度: 稀有
勝利 電球
醒目鎧靴
--------
護甲值: 135 (augmented)
閃避值: 123 (augmented)
--------
需求: 等級 61, 45 力量, 45 敏捷
--------
物品等級: 68
--------
+18%冰冷抗性 (rune)
--------
{ 前綴 "運動員的"(階層：1) — 生命 }
+159(140-159)最大生命
{ 前綴 "瞪羚的"(階層：3) — 速度 }
增加25%移動速度
{ 前綴 "統帥的"(階層：6) — 防禦 }
增加7(6-13)%護甲值和閃避
暈眩門檻+11(8-13)
{ 後綴 "窯爐之"(階層：5) }
+24(21-25)%火焰抗性
{ 後綴 "石膚之"(階層：6) }
暈眩門檻+99(98-124)
{ 後綴 "暴風雨之"(階層：4) }
+27(26-30)%閃電抗性`,
  gloves: `物品種類: 手套
稀有度: 稀有
迷途 護手
符鍛加固長手套
--------
護甲值: 89 (augmented)
保護: 21
--------
需求: 等級 30, 35 力量
--------
物品等級: 34
--------
+18%火焰抗性 (rune)
--------
{ 已破裂 前綴 "寒風的"(階層：6) — 傷害,元素,冰冷,攻擊 }
攻擊附加7(7-8)至14(12-14)冰冷傷害
{ 已破裂 前綴 "砥礪的"(階層：6) — 傷害,物理,攻擊 }
攻擊附加5(4-6)至11(8-11)物理傷害
{ 已破裂 前綴 "巨螯的"(階層：5) — 生命,護甲 }
增加19(14-20)%護甲值
+12(11-19)最大生命
{ 已破裂 後綴 "考古之"(階層：1) — 丟置 }
增加17(15-18)%找到的物品稀有度
{ 後綴 "威脅之"(階層：5) }
增加14(10-14)%暴擊率
{ 後綴 "覆蓋之"(階層：5) }
+14(14-19)%的護甲值也會套用至元素傷害
--------
破裂之物`,
  gloves2: `物品種類: 手套
稀有度: 稀有
活屍 護手
鉚接長手套
--------
護甲值: 38
--------
需求: 等級 11, 16 力量
--------
物品等級: 15
--------
{ 前綴 "結霜的"(階層：9) }
攻擊附加1至3(2-3)冰冷傷害
{ 後綴 "戰意之"(階層：2) }
全部近戰技能的等級+1
{ 後綴 "企鵝之"(階層：7) }
+14(11-15)%冰冷抗性`,
  ring: `物品種類: 戒指
稀有度: 稀有
巨龍 圓環
三相戒指
--------
物品等級: 80
--------
{ 固定詞綴 }
+7(7-10)%全元素抗性
--------
{ 前綴 "陽剛的"(階層：1) }
+120(120-139)最大生命
{ 前綴 "火山的"(階層：2) }
增加30(29-34)%火焰傷害
{ 前綴 "氣態的"(階層：3) }
+160(142-174)閃避值
{ 後綴 "掠奪之"(階層：3) }
增加8(6-10)%找到的物品稀有度
{ 後綴 "雪人之"(階層：5) }
+24(21-25)%冰冷抗性
{ 已工藝 後綴 "出境之"(階層：3) — 混沌, 抗性 }
+17(16-19)%混沌抗性`,
} as const;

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

  /** Predictions stay, the unread lines are named (owner decision 2026-12-23). */
  function expectUnread(text: string, lines?: string[]) {
    const item = readItem(text)!;
    expect(possibleMods(item, modData)).toBeDefined();
    if (lines) expect(unreadZhTwLines(item)).toEqual(lines);
    else expect(unreadZhTwLines(item).length).toBeGreaterThan(0);
  }

  it("still predicts with an unknown modifier text, names it and keeps the groups of the others taken", () => {
    const text = `${belt()}\n{ 後綴 "測試"(階層：1) }\n這是一條不存在的詞綴`;
    expectUnread(text, ["這是一條不存在的詞綴"]);
    expect(unreadZhTwLines(readItem(belt())!)).toEqual([]);
    expect(possibleMods(readItem(text)!, modData)).toEqual(possibleMods(readItem(belt())!, modData));
  });

  it("fails closed without tiers (plain copy); a tier the family does not have is unread", () => {
    expect(possibleMods(readItem(belt().replace(/\{[^}]*\}\n/g, ""))!, modData)).toBeUndefined();
    expectUnread(belt().replace(/階層：\d+/, "階層：99"));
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

  it("reads crafted, desecrated and fractured modifiers like the others; unknown blocks and other roll ranges are unread", () => {
    const text = belt();
    for (const word of ["已工藝", "已褻瀆", "已破裂", "已破裂 已工藝"]) {
      const item = readItem(text.replace("{ 後綴 ", `{ ${word} 後綴 `))!;
      expect(item.mods.some((m) => m.qualifier)).toBe(true);
      expect(possibleMods(item, modData)).toBeDefined();
    }
    expectUnread(text.replace("{ 後綴 ", "{ 已褻瀆 後綴 ").replace(/(\{ 已褻瀆 後綴[^\n]*\n)[^\n]*/, "$1未揭露的褻瀆後綴"), ["未揭露的褻瀆後綴"]);
    expectUnread(`${text}\n{ 未知標頭 }\n+5未知數值`);
    const range = text.match(/\((\d+)-(\d+)\)/)!;
    expectUnread(text.replace(range[0], `(${range[1]}-${Number(range[2]) + 1})`));
  });

  // Live copies (2026-12-22, transcribed from screenshots): properties, requirements on one line, granted
  // skills, runes, notes, the fractured marker. None of these is a modifier.
  it.each([
    ["staff", "Voltaic Staff"], ["coldstaff", "Gelid Staff"], ["focus", "Whorl Focus"], ["sword", "Dread Longsword"],
    ["boots", "Bold Sabatons"], ["gloves2", "Riveted Mitts"], ["ring", "Prismatic Ring"],
    ["ruby", "Ruby Ring"], ["heavyBelt", "Heavy Belt"], ["dagger", "Charged Dirk"],
  ] as const)("reads the live %s copy", (name, base) => {
    const item = readItem(LIVE[name])!;
    expect(item.baseType).toBe(base);
    expect(item.mods.filter((m) => m.kind === "prefix" || m.kind === "suffix").every((m) => m.canonicalId)).toBe(true);
    expect(possibleMods(item, modData)).toBeDefined();
  });

  it("keeps live metadata out of the modifiers", () => {
    expect(readItem(LIVE.staff)!.grantedSkills).toEqual(["賦予技能: 等級 2 雷彈"]);
    expect(readItem(LIVE.sword)!.runes).toEqual(["增加36%物理傷害"]);
    expect(readItem(LIVE.boots)!.requiredLevel).toBe(61);
    expect(readItem(LIVE.gloves)!.mods.filter((m) => m.qualifier === "Fractured")).toHaveLength(4);
  });

  it("reads a live item whose tier is above its item level (fractured T1 rarity, level 40, item level 34)", () => {
    const gloves = readItem(LIVE.gloves)!;
    expect(gloves.mods.every((mod) => mod.kind === "implicit" || mod.canonicalId)).toBe(true);
    expect(possibleMods(gloves, modData)).toBeDefined();
  });

  it("reads through EE2 what the local POE2DB catalog can't (a crafted modifier on a base it knows)", () => {
    const { itemClass, domain, level, tags } = modData.bases["Prismatic Ring"];
    const catalog = { ...confirmed, bases: [...confirmed.bases, { ...confirmed.bases[0], name: "Prismatic Ring", label: "三相戒指", classLabel: "戒指", itemClass, domain, level, tags, footer: undefined, implicitIds: [] }] } as unknown as ZhTwCatalog;
    expect(LIVE.ring).toContain("已");
    const item = resolveZhTw(parseItem(LIVE.ring)!, modData, catalog);
    expect(item.zhTwSource).toBe("ee2");
    expect(possibleMods(item, modData)).toBeDefined();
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
