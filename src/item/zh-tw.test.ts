import { describe, expect, it } from "vitest";
import advancedRaw from "./fixtures/synthetic-zh-tw-advanced-quiver.txt?raw";
import simple from "./fixtures/synthetic-zh-tw-simple-quiver.txt?raw";
import english from "./fixtures/synthetic-en-complete-quiver.txt?raw";
import completeRaw from "./fixtures/synthetic-zh-tw-complete-quiver.txt?raw";
import confirmed from "../data/zh-tw-confirmed.json";
import { modData, readItem } from "../mod-data";
import { canPriceCheck } from "./gem-trade";
import { currentModTiers, findBaseName, possibleMods, desecratedMods, bloodforgedMods } from "./possible-mods";
import { affixSlots, parseItem, isSimpleCopy } from "./parser";
import { resolveZhTw, verifiedZhTwMods, type ZhTwCatalog } from "./zh-tw";

// Original synthetic lines using observed clipboard syntax; no full player reports.
const advanced = advancedRaw.replace(/\r\n/g, "\n");
const complete = completeRaw.replace(/\r\n/g, "\n");
const suffixLine = "有+22(21-23)%滿溢機率穿透一個目標";

describe("zh-TW clipboard", () => {
  it("reads ordinary copies without inventing an affix identity", () => {
    const item = readItem(simple)!;
    expect(item).toMatchObject({
      language: "zh-TW", itemClassLabel: "箭袋", rarity: "Rare", name: "測試箭袋",
      baseLabel: "聖禮箭袋", baseType: "Sacral Quiver", itemLevel: 70, isAdvancedCopy: false,
      mods: [{ kind: "other", lines: ["有+22%滿溢機率穿透一個目標"] }],
    });
    expect(isSimpleCopy(item)).toBe(true);
    expect(item.mods[0].canonicalId).toBeUndefined();
    expect(possibleMods(item, modData)).toBeUndefined();
    expect(canPriceCheck(item)).toBe(false);
  });

  it("extracts prefix, implicit, suffix, tier and literal lines from CRLF text", () => {
    const text = advanced.replace("物品種類:", "物品種類：").replace('{ 後綴', [
      '{ 固定詞綴 — 生命,攻擊 }',
      '攻擊每擊中一名敵人，獲得4(3-5)生命',
      '{ 前綴 "測試前綴"(階層: 7) — 攻擊，測試 }',
      '+12.5(10.5-15.5)% 測試數值',
      '{ 後綴',
    ].join("\n")).replace(/\n/g, "\r\n");
    const item = parseItem(text)!;
    expect(item).toMatchObject({ language: "zh-TW", rarity: "Magic", itemLevel: 70, isAdvancedCopy: true });
    expect(item.mods).toEqual([
      { kind: "implicit", tags: ["生命", "攻擊"], lines: ["攻擊每擊中一名敵人，獲得4(3-5)生命"] },
      { kind: "prefix", name: "測試前綴", tier: 7, tags: ["攻擊", "測試"], lines: ["+12.5(10.5-15.5)% 測試數值"] },
      { kind: "suffix", name: "串起之", tier: 2, tags: [], lines: [suffixLine] },
    ]);
    const resolved = readItem(text)!;
    expect(resolved.mods[2].canonicalId).toBe("ArrowPierceChance4");
    for (const predict of [possibleMods, desecratedMods, bloodforgedMods]) {
      expect(predict(resolved, modData)).toBeUndefined();
    }
  });

  it("finds the base of a Taiwanese magic name written without spaces", () => {
    // Live client: prefix, suffix and base are joined (乳白色的喜悅之紅玉戒指), unlike the spaced synthetic name.
    expect(complete).toContain("聖禮箭袋 串起之");
    const joined = readItem(complete.replace("聖禮箭袋 串起之", "串起之聖禮箭袋"))!;
    expect(joined.baseType).toBe(readItem(complete)!.baseType);
    expect(joined.mods.map(m => m.canonicalId)).toEqual(readItem(complete)!.mods.map(m => m.canonicalId));
    expect(possibleMods(joined, modData)).toEqual(possibleMods(readItem(complete)!, modData));
    expect(possibleMods(readItem(complete.replace("聖禮箭袋 串起之", "串起之聖禮箭袋X"))!, modData)).toBeUndefined();
  });

  it("reads catalyst quality as a property and crafted/desecrated headers as qualified mods", () => {
    // Line shapes seen on the Taiwanese client: 品質（火焰詞綴）, { 已工藝 後綴 … }, { 已褻瀆 後綴 … }.
    const withQuality = complete.replace("--------\n需求", "--------\n品質（火焰詞綴）: +10% (augmented)\n--------\n需求");
    expect(withQuality).not.toBe(complete);
    expect(readItem(withQuality)!.mods).toEqual(readItem(complete)!.mods);
    expect(possibleMods(readItem(withQuality)!, modData)).toEqual(possibleMods(readItem(complete)!, modData));
    for (const [word, qualifier] of [["已工藝", "Crafted"], ["已褻瀆", "Desecrated"]]) {
      const qualified = readItem(complete.replace("{ 後綴 ", `{ ${word} 後綴 `))!;
      expect(qualified.mods[1]).toMatchObject({ kind: "suffix", qualifier, tier: 2, lines: ["有+22(21-23)%滿溢機率穿透一個目標"] });
      // Qualified modifiers are not verified identities yet: no prediction rather than a guess.
      expect(possibleMods(qualified, modData)).toBeUndefined();
    }
  });

  it("resolves the verified base and suffix to the same identities as synthetic English", () => {
    const tw = readItem(complete)!;
    const en = readItem(english)!;
    expect(findBaseName(tw, modData)).toBe(findBaseName(en, modData));
    expect(tw.itemClass).toBe(en.itemClass);
    expect(tw).toMatchObject({ requiredLevel: 52, footer: ["持弓時才可裝備。"] });
    expect(tw.mods[0]).toMatchObject({ kind: "implicit", canonicalId: "QuiverImplicitLifeGainPerTarget1" });
    expect(tw.mods[1]).toMatchObject({
      kind: en.mods[1].kind, name: en.mods[1].name, tier: en.mods[1].tier,
      canonicalId: "ArrowPierceChance4", nameLabel: "串起之", lines: [suffixLine],
    });
    expect(affixSlots(tw)).toEqual({ prefixes: { used: 0, max: 1 }, suffixes: { used: 1, max: 1 } });
    expect(currentModTiers(tw, modData)).toEqual(currentModTiers(en, modData));
    expect(possibleMods(tw, modData)).toEqual(possibleMods(en, modData));
    expect(possibleMods(tw, modData)?.suffixes.some((mod) => mod.type === "ChanceToPierce")).toBe(false);
  });

  it.each([
    advanced.replace("階層：2", "階層：1"),
    advanced.replace("+22(21-23)", "+23(24-26)"),
    advanced.replace("物品等級: 70", "物品等級: 60"),
    advanced.replace(suffixLine, "未查證的詞綴"),
  ])("leaves incompatible or conflicting text unresolved", (text) => {
    const item = readItem(text)!;
    expect(item.mods.every((mod) => mod.canonicalId === undefined)).toBe(true);
    expect(possibleMods(item, modData)).toBeUndefined();
  });

  it("does not infer a base by substring or an affix from a plain magic name", () => {
    const unknown = readItem(advanced.replace("聖禮箭袋 串起之", "陌生的聖禮箭袋 串起之"))!;
    expect(findBaseName(unknown, modData)).toBeUndefined();
    const plain = readItem(advanced.replace('{ 後綴 "串起之"(階層：2) }\n', ""))!;
    expect(findBaseName(plain, modData)).toBe("Sacral Quiver");
    expect(plain.mods[0].canonicalId).toBeUndefined();
    expect(possibleMods(plain, modData)).toBeUndefined();
  });

  it("keeps unknown brace blocks visible without attaching them to a known suffix", () => {
    const item = readItem(advanced + "{ 未知標頭 }\n+5未知數值\n")!;
    expect(item.mods[0]).toMatchObject({ canonicalId: "ArrowPierceChance4", lines: [suffixLine] });
    expect(item.mods[1]).toMatchObject({ kind: "other", lines: ["{ 未知標頭 }", "+5未知數值"] });
    expect(possibleMods(item, modData)).toBeUndefined();
  });

  it("rejects unrecognised headers and ambiguous metadata", () => {
    expect(parseItem(advanced.replace("物品種類", "物品种类"))).toBeNull();
    expect(parseItem(advanced.replace("魔法", "未知"))).toBeNull();
    expect(parseItem(advanced.replace("稀有度: 魔法", "稀有度: 魔法\n稀有度: 稀有"))).toBeNull();
    expect(parseItem(advanced.replace("物品等級: 70", "物品等級: 70\n物品等級: 80"))).toBeNull();
  });

  it("survives a data payload with no zh-TW field and fails closed for changed or duplicate defs", () => {
    const suffix = modData.mods.find((mod) => mod.id === "ArrowPierceChance4")!;
    const retained = resolveZhTw(parseItem(complete)!, { ...modData, generatedAt: "2099-01-01" });
    expect(retained.mods[1].canonicalId).toBe(suffix.id);
    expect(possibleMods(retained, modData)).toBeDefined();
    for (const mods of [
      modData.mods.filter((mod) => mod !== suffix),
      [...modData.mods, { ...suffix, id: "ambiguous-test-id" }],
      modData.mods.map((mod) => mod === suffix ? { ...mod, text: "Changed definition" } : mod),
    ]) {
      const refreshed = { ...modData, mods };
      expect(resolveZhTw(parseItem(complete)!, refreshed).mods[1].canonicalId).toBeUndefined();
      expect(possibleMods(retained, refreshed)).toBeUndefined();
    }
  });
});

describe("zh-TW prediction coverage", () => {
  it.each([
    advanced,
    complete + "--------\n已汙染\n",
    complete.replace("2(2-3)生命", "4(2-3)生命"),
    complete.replace("2(2-3)生命", "2.5(2-3)生命"),
    complete.replace("{ 固定詞綴", "{ 未知固定詞綴"),
    complete.replace("{ 後綴", "{ 未查證的後綴"),
    complete.replace("持弓時才可裝備。", "未知的底材說明。"),
    complete.replace("持弓時才可裝備。", ""),
    complete.replace("持弓時才可裝備。", "{ 後綴 \"未確認\"(階層：1) }\n+11未知效果\n--------\n持弓時才可裝備。"),
  ])("blocks missing, unfamiliar or malformed blocks", (text) => {
    const item = readItem(text)!;
    expect(possibleMods(item, modData)).toBeUndefined();
  });

  it("uses the verified inherent modifier of an advanced normal copy without adding an affix", () => {
    const normal = readItem(complete
      .replace("稀有度: 魔法\n聖禮箭袋 串起之", "稀有度: 普通\n聖禮箭袋")
      .replace(/\{ 後綴[^\n]*\n[^\n]*\n--------\n/, ""))!;
    expect(normal.mods.map(({ canonicalId }) => canonicalId)).toEqual(["QuiverImplicitLifeGainPerTarget1"]);
    expect(possibleMods(normal, modData)).toBeDefined();
  });

  it("does not accept a matching implicit after the live base binding changes", () => {
    const item = readItem(complete)!;
    const data = { ...modData, bases: { ...modData.bases, "Sacral Quiver": {
      ...modData.bases["Sacral Quiver"], tags: ["quiver"],
    } } };
    expect(possibleMods(item, data)).toBeUndefined();
    expect(possibleMods(item, { ...modData, version: "unverified" })).toBeUndefined();
    const unbound = { ...confirmed, bases: confirmed.bases.map((base) => ({ ...base, implicitIds: [] })) };
    expect(resolveZhTw(parseItem(complete)!, modData, unbound).mods[0].canonicalId).toBeUndefined();
  });

  it("validates multiple independent affixes including a multi-line definition using synthetic input data", () => {
    const affix = {
      ...confirmed.affixes[0],
      id: "SyntheticHybridPrefix", name: "Synthetic Hybrid", kind: "prefix",
      family: "SyntheticHybrid", groups: ["SyntheticHybrid"], label: "測試複合", tier: 1, level: 40,
      lines: [
        { statId: "synthetic_first", en: "Gain (2-4) to (5-7) Test A", label: "測試甲+#至+#",
          rolls: [{ min: 2, max: 4, integer: true }, { min: 5, max: 7, integer: true }] },
        { statId: "synthetic_second", en: "Gain (4-6) Test B", label: "測試乙+#", min: 4, max: 6, integer: true },
      ],
    };
    // This is structural test data, never a claim that these terms exist in the game.
    const catalog: ZhTwCatalog = { ...confirmed, affixes: [...confirmed.affixes, affix] };
    const data = { ...modData, mods: [...modData.mods, {
      id: affix.id, name: affix.name, kind: "prefix" as const, domain: affix.domain, type: affix.family,
      level: affix.level, text: affix.lines.map(({ en }) => en).join("\n"),
      spawn: modData.mods.find(({ id }) => id === "ArrowPierceChance4")!.spawn,
      groups: ["SyntheticHybrid"],
    }] };
    const text = complete.replace('{ 後綴', '{ 前綴 "測試複合"(階層：1) }\n測試甲+3(2-4)至+6(5-7)\n測試乙+5(4-6)\n--------\n{ 後綴');
    const item = resolveZhTw(parseItem(text)!, data, catalog);
    expect([...verifiedZhTwMods(item, data, catalog)!.values()].map(({ id }) => id)).toEqual([
      "SyntheticHybridPrefix", "ArrowPierceChance4",
    ]);
    const duplicate = { ...catalog, affixes: [...catalog.affixes, { ...affix, id: "AmbiguousHybrid" }] };
    expect(verifiedZhTwMods(item, data, duplicate)).toBeUndefined();
    const incomplete = resolveZhTw(parseItem(text.replace("測試乙+5(4-6)\n", ""))!, data, catalog);
    expect(verifiedZhTwMods(incomplete, data, catalog)).toBeUndefined();
    const invalidRoll = resolveZhTw(parseItem(text.replace("+6(5-7)", "+8(5-7)"))!, data, catalog);
    expect(verifiedZhTwMods(invalidRoll, data, catalog)).toBeUndefined();
  });
});
