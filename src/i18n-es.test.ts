import { expect, it } from "vitest";
import { ES } from "./i18n-es";
import { dictionaryKeys } from "./i18n-keys";
import spanishSource from "./i18n-es.ts?raw";
import frenchSource from "./i18n.ts?raw";

const source = new Set(dictionaryKeys(frenchSource, "FR"));
const entries = Object.entries(ES);
const sorted = (text: string, pattern: RegExp) => (text.match(pattern) ?? []).sort();
/** Entries whose Spanish text doesn't hold the same pieces as the English one. */
const differing = (pattern: RegExp) => entries.filter(([en, es]) => `${sorted(en, pattern)}` !== `${sorted(es, pattern)}`).map(([en]) => en);

it("has only keys of the source dictionary, each written once", () => {
  const keys = dictionaryKeys(spanishSource, "ES");
  expect(source.size).toBeGreaterThan(800);
  expect(keys.length).toBe(entries.length);
  expect(keys.filter((k) => !source.has(k))).toEqual([]);
  expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual([]);
});

it("has no empty text and keeps the spaces around a text", () => {
  expect(entries.filter(([, es]) => !es.trim()).map(([en]) => en)).toEqual([]);
  const edges = (text: string) => [/^\s*/.exec(text)![0], /\s*$/.exec(text)![0]].join("|");
  expect(entries.filter(([en, es]) => edges(en) !== edges(es)).map(([en]) => en)).toEqual([]);
});

it("keeps variables, tags, numbers, symbols and product names", () => {
  expect(differing(/\{\w+\}/g)).toEqual([]);
  expect(differing(/<\/?\w[^>]*>/g)).toEqual([]);
  expect(differing(/\d+(?:[.,]\d+)*/g)).toEqual([]);
  expect(differing(/[★⚠⛔◆◀↖↗⚙→]/gu)).toEqual([]);
  expect(differing(/LazyPoe2|Path of Exile|Path of Building|Exiled Exchange|poe\.ninja|poe2db|pathofexile\.com|Client\.txt|PayPal|Discord|GitHub|Windows|GGG|RePoE|\/hideout|\b(?:Ctrl|Alt|Shift|Enter(?! an?\b| account\b)|F\d+)\b/g)).toEqual([]);
});
