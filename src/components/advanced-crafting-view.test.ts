// @vitest-environment view
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { type Component } from "vue";
import AdvancedCrafting from "./AdvancedCrafting.vue";
import { click, createViewApp, ViewNode } from "./view-nodes";
import { craftMethods, CRAFT_FAMILIES } from "../item/craft-catalogue";
import { parseItem } from "../item/parser";
import { modData } from "../mod-data";
import currency from "../item/fixtures/currency-divine.txt?raw";
import magicSword from "../item/fixtures/magic-sword.txt?raw";
import normalFlask from "../item/fixtures/normal-flask.txt?raw";
import normalRelic from "../item/fixtures/normal-relic.txt?raw";
import rareGloves from "../item/fixtures/rare-gloves.txt?raw";
import rareWaystone from "../item/fixtures/rare-waystone.txt?raw";
import uniqueBelt from "../item/fixtures/unique-belt.txt?raw";

vi.hoisted(() => {
  vi.stubGlobal("window", { addEventListener() {} });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem() {} });
});

// The view itself, without a browser.
beforeAll(() => { vi.stubGlobal("document", { activeElement: null }); });
afterAll(() => { vi.unstubAllGlobals(); });

function open(copy: string) {
  const root = new ViewNode("root");
  const app = createViewApp(AdvancedCrafting as Component, { item: parseItem(copy)!, units: ["exalted"], showChances: true });
  const problems: string[] = [];
  app.config.warnHandler = (message) => problems.push(message);
  app.config.errorHandler = (error) => problems.push(String(error));
  app.mount(root);
  if (problems.length) throw new Error(problems[0]);
  return { root, problems, close: () => app.unmount() };
}
const names = craftMethods(modData).map((m) => m.name).sort();

it("every crafting method of the catalogue is in the view, one click from its family, and opens", async () => {
  const { root, problems, close } = open(rareGloves);
  expect(root.all("button", "family")).toHaveLength(CRAFT_FAMILIES.length);
  for (let i = 0; i < CRAFT_FAMILIES.length; i++) await click(root.all("button", "family")[i]!);
  const shown = root.all("button", "method").map((b) => b.all("span", "text")[0]!.children[0]!.text.trim());
  expect([...shown].sort()).toEqual(names);
  for (let i = 0; i < shown.length; i++) {
    await click(root.all("button", "method")[i]!);
    expect(root.all("h3", "name")[0]?.text).toContain(shown[i]);
    await click(root.all("button", "all")[0]!);
  }
  expect(problems).toEqual([]);
  close();
}, 120_000);

it.each([["magic", magicSword], ["normal", normalFlask], ["unique", uniqueBelt], ["waystone", rareWaystone], ["relic", normalRelic], ["currency", currency]])("the view lists every method on a %s item too", async (_, copy) => {
  const { root, problems, close } = open(copy);
  for (let i = 0; i < CRAFT_FAMILIES.length; i++) await click(root.all("button", "family")[i]!);
  expect(root.all("button", "method")).toHaveLength(names.length);
  expect(problems).toEqual([]);
  close();
});

it("a method that removes a modifier gives no result until one is clicked on the item", async () => {
  const { root, problems, close } = open(rareGloves);
  const side = () => root.all("div", "side")[0]!;
  const picks = () => side().all("button", "mod-pick");
  const marked = () => picks().filter((b) => b.props["aria-pressed"] === true);
  const stage = () => root.all("div", "stage")[0]!;
  const results = () => [...stage().all("button", "apply"), ...stage().all("button", "tier"), ...stage().all("button", "choice")];
  const all = async () => { const back = root.all("button", "all")[0]; if (back) await click(back); };
  const choose = async (name: string) => { await all(); await click(root.all("button", "method").find((b) => b.all("span", "text")[0]!.children[0]!.text.trim() === name)!); };
  for (let i = 0; i < CRAFT_FAMILIES.length; i++) await click(root.all("button", "family")[i]!);
  let marking = 0;
  const usable = root.all("button", "method").filter((b) => !(b.props.class as string).includes("off")).map((b) => b.all("span", "text")[0]!.children[0]!.text.trim());
  for (const name of usable) {
    await choose(name);
    if (!side().all("div", "ask").length) { expect([name, picks().length]).toEqual([name, 0]); continue; }
    marking++;
    expect([name, results().length, marked().length, picks().length > 0]).toEqual([name, 0, 0, true]);
    await click(picks()[0]!);
    expect([name, results().length > 0, marked().length]).toEqual([name, true, 1]);
    await click(picks()[0]!);
    expect([name, results().length, marked().length]).toEqual([name, 0, 0]);
  }
  expect(marking).toBeGreaterThan(10);

  // A mark never outlives its method, its omens or its step.
  await choose("Orb of Annulment");
  await click(picks()[1]!);
  await choose("Chaos Orb");
  expect(marked()).toHaveLength(0);
  await click(picks()[1]!);
  await click(root.all("button", "omen")[0]!);
  expect([marked().length, picks().length]).toEqual([0, 3]);
  await click(root.all("button", "omen")[0]!);
  await choose("Orb of Annulment");
  const before = side().all("div", "mod").length + picks().length;
  const gone = picks()[1]!.all("span", "line")[0]!.text;
  await click(picks()[1]!);
  await click(stage().all("button", "apply")[0]!);
  expect([marked().length, picks().length, picks().some((b) => b.text.includes(gone))]).toEqual([0, before - 1, false]);
  await click(picks()[0]!);
  await click(root.all("button", "undo")[0]!);
  expect([marked().length, picks().length, picks()[1]!.text.includes(gone)]).toEqual([0, before, true]);
  await click(picks()[1]!);
  await click(stage().all("button", "apply")[0]!);
  await click(picks()[0]!);
  await click(root.all("button", "reset")[0]!);
  expect([marked().length, picks().length]).toEqual([0, before]);
  expect(problems).toEqual([]);
  close();
}, 120_000);

it("an enchantment or a skill level a step changes is tagged on the item, not the copied ones", async () => {
  const { root, problems, close } = open(rareGloves);
  const extra = () => root.all("div", "side")[0]!.all("li", "extra").map((x) => x.all("span", "change").map((c) => c.text).join());
  expect(extra()).toEqual([""]);
  await click(root.all("button", "family").find((b) => b.text.includes("Corruption"))!);
  await click(root.all("button", "method").find((b) => b.text.includes("Vaal Orb"))!);
  await click(root.all("button", "choice")[1]!);
  expect(extra()).toEqual(["Added", ""]);
  await click(root.all("button", "reset")[0]!);
  expect(extra()).toEqual([""]);
  expect(problems).toEqual([]);
  close();
});

it("a guaranteed modifier shows its side and the free slots, at each step", async () => {
  const { root, problems, close } = open(rareGloves);
  const kinds = (cls: string) => root.all("div", cls)[0]!.all("span", "kind").map((x) => x.text);
  const bad = () => root.all("div", "detail")[0]!.all("p", "bad").map((x) => x.text).join();
  const show = async (family: string, name: string) => {
    const back = root.all("button", "all")[0];
    if (back) await click(back);
    if (!root.all("button", "method").some((b) => b.text.includes(name))) await click(root.all("button", "family").find((b) => b.text.includes(family))!);
    await click(root.all("button", "method").find((b) => b.text.includes(name))!);
  };
  await show("Essences", "Perfect Essence of Opulence");
  expect(kinds("targets")[0]).toBe("Suffix, full");
  // Six modifiers, three of them suffixes: the text counts what can be marked.
  expect(bad()).not.toMatch(/one of your 6|%/);
  await click(root.all("button", "mod-pick")[0]!);
  expect(kinds("stage")).toEqual(["Suffix"]);
  await show("Basic orbs", "Orb of Annulment");
  await click(root.all("button", "mod-pick").reverse()[0]!);
  await click(root.all("button", "apply")[0]!);
  await show("Essences", "Perfect Essence of Opulence");
  expect(kinds("targets")[0]).toBe("Suffix, 1 free");
  await show("Essences", "Essence of Delirium");
  expect(new Set(kinds("targets"))).toEqual(new Set(["Prefix or suffix: not known"]));
  expect(problems).toEqual([]);
  close();
});

it("a step is added, undone, and nothing changes the copied item", async () => {
  const { root, problems, close } = open(normalFlask);
  await click(root.all("button", "family")[0]!);
  await click(root.all("button", "method").find((b) => b.text.includes("Orb of Transmutation"))!);
  await click(root.all("button", "tier")[0]!);
  expect(root.all("ol", "steps")[0]!.all("li")).toHaveLength(1);
  const tags = () => root.all("div", "side")[0]!.all("span", "change").map((x) => x.text);
  expect(tags()).toEqual(["Added"]);
  await click(root.all("button", "undo")[0]!);
  expect(root.all("ol", "steps")).toHaveLength(0);
  expect(tags()).toEqual([]);
  expect(problems).toEqual([]);
  close();
});

it("instils an amulet: by effect, by emotions, replaced, then undone", async () => {
  const { root, problems, close } = open(`Item Class: Amulets\nRarity: Rare\nTest Charm\nGold Amulet\n--------\nItem Level: 75\n--------\nAllocates Something New (enchant)\n--------\n{ Prefix Modifier "Virile" (Tier: 3) — Life }\n+92(85-99) to maximum Life`);
  const family = root.all("button", "family")[CRAFT_FAMILIES.findIndex((f) => f.id === "instilling")]!;
  await click(family);
  await click(root.all("button", "method")[0]!);
  const picker = () => root.all("div", "instil")[0]!;
  const extras = () => root.all("div", "side")[0]!.all("li", "extra").map((x) => [x.all("span", "line")[0]!.text, x.hasClass("changed")]);
  expect(extras()).toEqual([["Allocates Something New", false]]);
  expect(picker().all("div", "now")[0]!.text).toContain("Not in LazyPoe2's data");
  // Envy, Suffering, Isolation: Cataclysm; the other way round, it is offered as another order.
  const place = (name: string) => click(picker().all("button", "emotion").find((b) => b.text.startsWith(name))!);
  for (const name of ["Concentrated Liquid Isolation", "Concentrated Liquid Suffering", "Liquid Envy"]) await place(name);
  expect(picker().all("button", "emotion")).toHaveLength(0);
  expect(picker().all("button", "passive").some((b) => b.text.includes("Cataclysm") && b.text.includes("Other order"))).toBe(true);
  for (let i = 0; i < 3; i++) await click(picker().all("button", "slot")[0]!);
  for (const name of ["Liquid Envy", "Concentrated Liquid Suffering", "Concentrated Liquid Isolation"]) await place(name);
  expect(picker().all("button", "passive")[0]!.text).toContain("Cataclysm");
  expect(picker().all("button", "apply")).toHaveLength(0);
  await click(picker().all("button", "passive")[0]!);
  await click(picker().all("button", "apply")[0]!);
  expect(extras()).toEqual([["Allocates Cataclysm", true]]);
  expect(root.all("ol", "steps")[0]!.text).toContain("Emotions, in order: Liquid Envy, Concentrated Liquid Suffering, Concentrated Liquid Isolation");
  await click(root.all("button", "undo")[0]!);
  expect(extras()).toEqual([["Allocates Something New", false]]);
  expect(problems).toEqual([]);
  close();
});
