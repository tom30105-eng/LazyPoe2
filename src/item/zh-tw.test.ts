import { describe, expect, it } from "vitest";
import advanced from "./fixtures/synthetic-zh-tw-advanced-quiver.txt?raw";
import simple from "./fixtures/synthetic-zh-tw-simple-quiver.txt?raw";
import english from "./fixtures/synthetic-en-advanced-quiver.txt?raw";
import { modData, readItem } from "../mod-data";
import { canPriceCheck } from "./gem-trade";
import { currentModTiers, findBaseName, possibleMods, desecratedMods, bloodforgedMods } from "./possible-mods";
import { parseItem, isSimpleCopy } from "./parser";
import { resolveZhTw } from "./zh-tw";

// Original synthetic lines using observed clipboard syntax; no full player reports.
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

  it("resolves the verified base and suffix to the same identities as synthetic English", () => {
    const tw = readItem(advanced)!;
    const en = readItem(english)!;
    expect(findBaseName(tw, modData)).toBe(findBaseName(en, modData));
    expect(tw.itemClass).toBe(en.itemClass);
    expect(tw.mods[0]).toMatchObject({
      kind: en.mods[0].kind, name: en.mods[0].name, tier: en.mods[0].tier,
      canonicalId: "ArrowPierceChance4", nameLabel: "串起之", lines: [suffixLine],
    });
    expect(currentModTiers(tw, modData)).toEqual(currentModTiers(en, modData));
    expect(possibleMods(tw, modData)).toEqual(possibleMods(en, modData));
    expect(possibleMods(tw, modData)?.suffixes.some((mod) => mod.type === "ChanceToPierce")).toBe(false);
  });

  it.each([
    advanced.replace("階層：2", "階層：1"),
    advanced.replace("+22(21-23)", "+23(24-26)"),
    advanced.replace("物品等級: 70", "物品等級: 60"),
    advanced.replace(suffixLine, "未查證的詞綴"),
    advanced + '{ 後綴 "測試後綴"(階層：2) }\n未查證的詞綴\n',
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
    const retained = resolveZhTw(parseItem(advanced)!, { ...modData, generatedAt: "2099-01-01" });
    expect(retained.mods[0].canonicalId).toBe(suffix.id);
    for (const mods of [
      modData.mods.filter((mod) => mod !== suffix),
      [...modData.mods, { ...suffix, id: "ambiguous-test-id" }],
      modData.mods.map((mod) => mod === suffix ? { ...mod, text: "Changed definition" } : mod),
    ]) {
      const refreshed = { ...modData, mods };
      expect(resolveZhTw(parseItem(advanced)!, refreshed).mods[0].canonicalId).toBeUndefined();
      expect(possibleMods(retained, refreshed)).toBeUndefined();
    }
  });
});
