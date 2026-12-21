import { expect, it } from "vitest";
import confirmed from "./data/zh-tw-confirmed.json";
import { modData, readItem } from "./mod-data";
import { extractPage, validateSource, sourceVersion, type LocalSource } from "./zh-tw-source";
import { localCraft } from "./zh-tw-craft-local";
import { possibleMods } from "./item/possible-mods";

const canon = modData.mods.find(mod => mod.id === "Dexterity6")!;
const row = { name: canon.name, kind: "suffix" as const, level: canon.level, family: canon.groups, spawn: ["quiver"], text: canon.text };
const tw = { ...row, name: "合成測試詞綴", text: "+(25-27)測試數值" };
const page = { itemClass: "Quiver", classLabel: "箭袋", bases: {}, mods: [row] };
const evidence = (): LocalSource => ({ kind: "poe2db-pairs-v1", canonicalVersion: sourceVersion, observedOn: "2026-12-21", pairs: [{ category: "Quivers", us: page, tw: { ...page, mods: [tw] } }], repoe: {} });

const item = `物品種類: 箭袋
稀有度: 魔法
聖禮箭袋 合成測試詞綴
--------
物品等級: 70
--------
{ 固定詞綴 }
攻擊每擊中一名敵人，獲得2(2-3)生命
--------
{ 後綴 "合成測試詞綴"(階層：3) }
+26(25-27)測試數值
--------
持弓時才可裝備。`;

it("recomputes a unique canonical tuple and uses it through the normal clipboard path", async () => {
  const validated = await validateSource(evidence(), modData, confirmed);
  expect(validated.counts.affixes).toBe(1);
  try {
    localCraft.value = validated;
    const parsed = readItem(item)!;
    expect(parsed.mods[1].canonicalId).toBe(canon.id);
    expect(possibleMods(parsed, modData)).toBeDefined();
    expect(possibleMods(readItem(item.replace("+26(25-27)", "+29(25-27)"))!, modData)).toBeUndefined();
    expect(possibleMods(parsed, { ...modData, version: "stale" })).toBeUndefined();
  } finally { localCraft.value = undefined; }
});

it("refuses conflicts, changed ranges, versions and unpinned base input", async () => {
  const duplicate = evidence();
  duplicate.pairs[0].tw.mods = [tw, { ...tw, name: "另一個測試" }];
  expect((await validateSource(duplicate, modData, confirmed)).counts.affixes).toBe(0);
  const mismatch = evidence();
  mismatch.pairs[0].tw.mods = [{ ...tw, text: "+(24-26)測試數值" }];
  expect((await validateSource(mismatch, modData, confirmed)).counts.affixes).toBe(0);
  await expect(validateSource({ ...evidence(), canonicalVersion: "stale" }, modData, confirmed)).rejects.toThrow();
  await expect(validateSource({ ...evidence(), repoe: { Bow: "{}" } }, modData, confirmed)).rejects.toThrow();
});

it("extracts original ModsView fields and non-positional anchors without evaluating HTML", () => {
  const raw = { baseitem: { cn: "Quiver", link_name: "<a>箭袋</a>" }, normal: [{ Name: "測試", Level: "2", ModGenerationTypeID: "1", ModFamilyList: ["Test"], spawn_no: ["quiver"], str: "<span>+(2<span>—</span>4)</span>測試" }] };
  const html = `<a class="whiteitem Quiver" href="Test_Base">測試底材</a><script>new ModsView(${JSON.stringify(raw)}, {})</script>`;
  expect(extractPage(html)).toMatchObject({ itemClass: "Quiver", bases: { Test_Base: ["測試底材"] }, mods: [{ kind: "prefix", level: 2, text: "+(2-4)測試" }] });
});
