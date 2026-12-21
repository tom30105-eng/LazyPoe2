import { expect, it } from "vitest";
import { modData } from "./mod-data";
import { parseItem } from "./item/parser";
import { resolveZhTw } from "./item/zh-tw";
import { possibleMods } from "./item/possible-mods";
import { parseLocalPreview, provisionalGear, provisionalName } from "./zh-tw-local";

const commit = "a025aebee21c7cda8076186806df482bba791204";
const input = {
  locale: "zh-TW", canonicalVersion: modData.version, commit,
  source: `https://raw.githubusercontent.com/Kvan7/Exiled-Exchange-2/${commit}/renderer/public/data/cmn-Hant/`,
  bases: { records: [
    { key: "測試底材", status: "candidate", identities: [{ ref: "Sacral Quiver" }] },
    { key: "相同名稱", status: "confirmed", identities: [{ ref: "Sacral Quiver" }] },
    { key: "相同名稱", status: "candidate", identities: [{ ref: "Sacral Quiver" }] },
  ] },
  templates: { records: [{
    key: "命中測試+#%", status: "candidate",
    identities: [{ ref: "#% surpassing chance to pierce a target", statId: "base_chance_to_pierce_%", negate: false }],
  }] },
};

it("imports provisional names and numeric text without creating crafting identities", () => {
  const preview = parseLocalPreview(JSON.stringify(input));
  const item = resolveZhTw(parseItem(
    '物品種類: 箭袋\n稀有度: 魔法\n測試底材 測試詞綴\n--------\n物品等級: 68\n--------\n{ 後綴 "測試詞綴"(階層：2) }\n命中測試+22(21-23)%\n',
  )!, modData);
  expect(provisionalGear(item, modData, preview)).toEqual({
    base: "Sacral Quiver", stats: ["+22(21-23)% surpassing chance to pierce a target"],
  });
  expect(item.mods[0].lines).toEqual(["命中測試+22(21-23)%"]);
  expect(item.mods[0].canonicalId).toBeUndefined();
  expect(possibleMods(item, modData)).toBeUndefined();
  expect(preview.bases.has("相同名稱")).toBe(false);
  expect(provisionalName("Sacral Quiver", modData, preview)).toBe("測試底材");
  expect(preview.conflicts).toBe(1);
  expect(provisionalGear(item, { ...modData, version: "stale" }, preview)).toBeUndefined();
});

it("rejects unrecognised and incomplete reports", () => {
  expect(() => parseLocalPreview("{}")).toThrow();
  expect(() => parseLocalPreview(JSON.stringify({ ...input, templates: { records: [] } }))).toThrow();
  expect(() => parseLocalPreview(JSON.stringify({ ...input, commit: "changed" }))).toThrow();
});
