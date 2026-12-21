import { describe, expect, it } from "vitest";
import { buildZhTwCandidates } from "./build-zh-tw-data.mjs";

const ndjson = (values) => values.map((value) => JSON.stringify(value)).join("\r\n");
const canonical = {
  version: "synthetic-test",
  bases: { "Test Base": {}, "Other Base": {} },
  mods: [{ text: "Gain (2-4) Test A" }, { text: "Gain (4-6) Test B" }],
};
const confirmed = {
  bases: [{ name: "Test Base", label: "已確認底材" }],
  implicit: [],
  affixes: [{ lines: [{ en: "Gain (2-4) Test A", label: "測試甲+#", statId: "first" }] }],
};
const item = (name, refName) => ({ namespace: "ITEM", name, refName });
const stat = (ref, id, string, negate = false) => ({ ref, id, matchers: [{ string, negate }] });

describe("local zh-TW candidate generator", () => {
  it("keeps confirmed, candidate and conflicting identities separate and preserves canonical data", () => {
    const before = JSON.stringify(canonical);
    const bases = [
      item("已確認底材", "Test Base"), item("已確認底材", "Test Base"),
      item("候選底材", "Other Base"), item("歧義底材", "Test Base"), item("歧義底材", "Other Base"),
      item("未收錄底材", "Unknown Base"),
    ];
    const stats = [
      stat("Gain # Test A", "first", "測試甲#"),
      { stats: [stat("Gain # Test A", "first", "衝突#"), stat("Gain # Test B", "second", "衝突#")] },
      stat("Gain # Test B", null, "候選#"),
      stat("Gain # Missing", "unused", "未收錄#"),
    ];
    const result = buildZhTwCandidates(ndjson(bases), ndjson(stats), canonical, confirmed);
    expect(result.inputRows).toEqual({ items: 6, stats: 4 });
    expect(result.bases.counts).toEqual({ eligible: 5, uniqueKeys: 3, duplicates: 1, confirmed: 1, candidate: 1, conflicting: 1 });
    expect(result.templates.counts).toEqual({ eligible: 4, uniqueKeys: 3, duplicates: 0, confirmed: 1, candidate: 1, conflicting: 1 });
    expect(result.templates.records.find(({ key }) => key === "候選#").identities[0].statId).toBeNull();
    expect(buildZhTwCandidates(ndjson(bases), ndjson(stats), canonical, confirmed)).toEqual(result);
    expect(JSON.stringify(canonical)).toBe(before);
  });

  it("does not promote an otherwise matching negated or differently identified template", () => {
    const input = ndjson([item("已確認底材", "Other Base")]);
    for (const row of [
      stat("Gain # Test A", "first", "測試甲#", true),
      stat("Gain # Test A", "unexpected", "測試甲#"),
    ]) {
      const result = buildZhTwCandidates(input, ndjson([row]), canonical, confirmed);
      expect(result.bases.records[0].status).toBe("conflicting");
      expect(result.templates.records[0].status).toBe("conflicting");
    }
  });

  it("rejects empty and malformed input with source diagnostics", () => {
    expect(() => buildZhTwCandidates("", "{}", canonical, confirmed)).toThrow("items.ndjson: empty input");
    expect(() => buildZhTwCandidates("{}", "{}\nnot-json", canonical, confirmed)).toThrow("stats.ndjson:2:");
  });
});
