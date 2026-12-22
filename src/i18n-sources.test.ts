import { expect, it } from "vitest";
import { ES } from "./i18n-es";
import frenchSource from "./i18n.ts?raw";
import { dictionaryKeys } from "./i18n-keys";
import { PENDING_TRANSLATION } from "./i18n-pending";
import { CRAFT_FAMILIES } from "./item/craft-catalogue";
import { TRADE_DATA } from "./item/advanced-trade";

const FR = new Set(dictionaryKeys(frenchSource, "FR"));
const PENDING = new Set(PENDING_TRANSLATION);
const missing = (texts: Iterable<string>) => [...new Set(texts)].filter((text) => !PENDING.has(text) && (!FR.has(text) || !(text in ES)));

it("beta English-only texts are listed once and have no translation yet", () => {
  expect(PENDING.size).toBe(PENDING_TRANSLATION.length);
  expect(PENDING_TRANSLATION.filter((text) => FR.has(text) || text in ES)).toEqual([]);
});
const unescape = (text: string) => text.replace(/\\(.)/g, "$1");

it("French and Spanish translate the same texts", () => {
  expect([...FR].filter((k) => !(k in ES))).toEqual([]);
  expect(Object.keys(ES).filter((k) => !FR.has(k))).toEqual([]);
});

it("every text written in a t() of the interface has a French and a Spanish version", () => {
  const files = import.meta.glob(["./**/*.vue", "./**/*.ts", "!./**/*.test.ts", "!./i18n*.ts"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
  const texts: string[] = [];
  for (const source of Object.values(files)) {
    // The first argument of t(), up to its comma or its end: one text, or the two of a condition.
    for (const call of source.matchAll(/(?<![\w.$])t\(\s*((?:[^"'`(),]|(["'])(?:\\.|(?!\2).)*\2)*)/g)) {
      const argument = call[1]!.replace(/[=!]==?\s*(["'])(?:\\.|(?!\1).)*\1/g, "");
      for (const m of argument.matchAll(/(["'])((?:\\.|(?!\1).)+)\1/g)) texts.push(unescape(m[2]!));
    }
  }
  expect(texts.length).toBeGreaterThan(400);
  expect(missing(texts)).toEqual([]);
});

// Advanced Crafting: reasons, questions and families reach t() through data, marked by say() or listed.
it("every text of Advanced Crafting is listed", () => {
  const files = import.meta.glob(["./item/craft-catalogue.ts", "./item/craft-simulation.ts"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
  const texts: string[] = CRAFT_FAMILIES.map((f) => f.name);
  for (const source of Object.values(files)) for (const m of source.matchAll(/(?<![\w.$])say\(\s*(["'])((?:\\.|(?!\1).)+)\1/g)) texts.push(unescape(m[2]!));
  expect(texts.length).toBeGreaterThan(80);
  expect(missing(texts)).toEqual([]);
});

// Advanced Trading: the trade site's own labels and the texts marked by say().
it("every text of Advanced Trading is listed", () => {
  const files = import.meta.glob(["./item/advanced-trade.ts", "./components/AdvancedTrading.vue"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
  const texts: string[] = [...TRADE_DATA.statGroups, ...TRADE_DATA.items, ...TRADE_DATA.exchange].map((g) => g.label);
  for (const g of TRADE_DATA.filters) {
    if (g.title) texts.push(g.title);
    for (const f of g.filters) for (const text of [f.text, f.tip, f.input?.placeholder, ...(f.option?.options.map((o) => o.text) ?? [])]) if (text) texts.push(text);
  }
  for (const source of Object.values(files)) for (const m of source.matchAll(/(?:(?<![\w.$])say\(\s*|label: )(["'])((?:\\.|(?!\1).)+)\1/g)) texts.push(unescape(m[2]!));
  expect(texts.length).toBeGreaterThan(200);
  expect(missing(texts)).toEqual([]);
});

it("every text of the saved crafts and trades is listed", () => {
  const files = import.meta.glob(["./item/saved-work.ts", "./components/SavedList.vue", "../src-tauri/src/saved.rs"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
  const texts: string[] = [];
  // Marked by say(); in Rust, the errors shown: whole sentences.
  for (const source of Object.values(files)) for (const m of source.matchAll(/(?:(?<![\w.$])say\(\s*"((?:\\.|[^"\\])+)"|"([A-Z][^"]+\.)"\.into\(\))/g)) texts.push(unescape(m[1] ?? m[2]!));
  expect(texts.length).toBeGreaterThan(15);
  expect(missing(texts)).toEqual([]);
});

it("every message Wealth and Send /played can show has a French and a Spanish version", () => {
  const wealth = import.meta.glob(["./wealth/*.ts", "./components/WealthPanel.vue", "!./**/*.test.ts"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
  const rust = import.meta.glob(["../src-tauri/src/{wealth,played,chat_command}.rs"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
  const texts: string[] = [];
  for (const source of Object.values(wealth))
    for (const m of source.matchAll(/(?:new Error\(|reason: |hint: |canSend\.value \? |text: )(["`])((?:\\.|(?!\1).)+)\1/g)) texts.push(unescape(m[2]!));
  for (const source of Object.values(rust))
    for (const m of source.split("#[cfg(test)]")[0]!.matchAll(/(?:Err\((?:format!\()?|ok_or\(|map_err\(\|_\| )"((?:\\.|[^"])+)"/g)) texts.push(unescape(m[1]!));
  expect(texts.length).toBeGreaterThan(30);
  // Internal, replaced by "The saved Wealth data is damaged…" before being shown.
  const shown = texts.filter((text) => text !== "not a format 1 archive");
  // Whole, or sentence by sentence, as t() does; a value's name doesn't matter.
  const bare = (text: string) => text.replace(/\$?\{\w*\}/g, "{}");
  const known = new Set([...FR].filter((k) => k in ES).map(bare));
  const inSentence = "/played wasn't sent: {}.";
  const found = (text: string) => known.has(bare(text)) || known.has(inSentence.replace("{}", bare(text))) || text.split(/(?<=[.!?])\s+/).every((s) => known.has(bare(s)));
  expect(shown.filter((text) => !found(text))).toEqual([]);
});

it("no text is written straight in a template, without t()", () => {
  const files = import.meta.glob(["./**/*.vue"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
  // Names, formats and languages, the same everywhere; the fixed names of currencies in a list.
  const same = /^(LazyPoe2|LazyPoe2 TW Dev|Reddit|English|Français|Español|· ilvl|· div|OCR ON|POESESSID|Name#1234|XXXX-XXXX-XXXX-XXXX)$/;
  const found: string[] = [];
  for (const [file, source] of Object.entries(files)) {
    const template = source.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->|<option>[^<]*<\/option>/g, "").replace(/\{\{[\s\S]*?\}\}/g, "");
    // The tags first, with their quoted attributes (a ">" may be in one), then what is left between them.
    const tag = /<\/?[a-zA-Z](?:[^"'>]|"[^"]*"|'[^']*')*>/g;
    for (const m of template.matchAll(tag)) for (const a of m[0].matchAll(/\s(?:title|placeholder|alt|label|aria-label)="([^"]*)"/g)) found.push(`${file}: ${a[1]}`);
    for (const text of template.split(tag)) found.push(`${file}: ${text.replace(/\s+/g, " ").trim()}`);
  }
  expect(found.filter((f) => /[A-Za-z]{3}/.test(f.slice(f.indexOf(": ") + 2)) && !same.test(f.slice(f.indexOf(": ") + 2)))).toEqual([]);
});

// Feature descriptions and help steps reach t() through data, rather than a literal call.
it("feature descriptions and literal help steps are translated in French and Spanish", () => {
  const files = import.meta.glob(["./components/HelpGuide.vue", "./components/HelpPage.vue"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
  const texts: string[] = [];
  for (const source of Object.values(files)) {
    for (const m of source.matchAll(/text:\s*"((?:\\.|[^"\\])+)"/g)) texts.push(unescape(m[1]!));
    for (const list of source.matchAll(/steps:\s*\[([\s\S]*?)\]/g))
      for (const m of list[1]!.matchAll(/"((?:\\.|[^"\\])+)"/g)) texts.push(unescape(m[1]!));
  }
  expect(texts.length).toBeGreaterThan(10);
  expect(missing(texts)).toEqual([]);
});
