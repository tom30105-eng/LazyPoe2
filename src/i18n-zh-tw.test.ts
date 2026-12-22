import { afterEach, expect, it } from "vitest";
import { language, gameName, modText, t } from "./i18n";
import dictionary from "./data/ui-zh-tw.json";
import currencies from "../docs/zh-tw-currency-reference.json";
import { ES } from "./i18n-es";

afterEach(() => { language.value = "en"; });

it("covers the existing interface dictionary and preserves every placeholder", () => {
  expect(Object.keys(dictionary).sort()).toEqual(Object.keys(ES).sort());
  const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
  for (const [original, translated] of Object.entries(dictionary)) {
    expect(placeholders(translated), original).toEqual(placeholders(original));
  }
});

it("uses the checked currency names and visibly falls back for unknown terms", () => {
  language.value = "zh-TW";
  for (const { en, zhTW } of currencies.entries) expect(gameName(en)).toBe(zhTW);
  expect(t("Item check")).toBe("物品檢視");
  expect(t("{n} sections", { n: 3 })).toBe("3 個區段");
  expect(t("3 sections")).toBe("3 個區段");
  expect(t("An untranslated sentence.")).toBe("An untranslated sentence.〔英文原文〕");
  expect(gameName("Unknown Currency")).toBe("Unknown Currency〔英文原文〕");
  expect(modText("+(21-23)% Surpassing chance to Pierce a target")).toBe("有+(21-23)%滿溢機率穿透一個目標");
});
