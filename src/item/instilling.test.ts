import { describe, expect, it } from "vitest";
import raw from "../data/instilling.json";
import { modData, readItem } from "../mod-data";
import distorted from "./fixtures/distorted-amulet.txt?raw";
import rareGloves from "./fixtures/rare-gloves.txt?raw";
import { TRADE_DATA } from "./advanced-trade";
import { craftContext, craftMethods, INSTILLING, methodStatus, searchMethods } from "./craft-catalogue";
import { INSTIL_REPLACES, newSession, startCraft, type CraftState } from "./craft-simulation";
import {
  emotionMaterials, INSTIL_PASSIVES, instilledLimit, instilledOn, INSTILLING_EMOTIONS, INSTILLING_SOURCE, isRavenTouched, localInstilled, otherOrders, readInstilled, searchPassives, withEmotions,
} from "./instilling";

const passive = (name: string) => INSTIL_PASSIVES.find((p) => p.name === name)!;
const amulet = (more = "", rarity = "Rare\nTest Charm") =>
  `Item Class: Amulets\nRarity: ${rarity}\nGold Amulet\n--------\nItem Level: 75\n--------\n${more}{ Prefix Modifier "Virile" (Tier: 3) — Life }\n+92(85-99) to maximum Life`;
const method = craftMethods(modData).find((m) => m.name === INSTILLING)!;
const statusOf = (copy: string, name = INSTILLING) => methodStatus(craftMethods(modData).find((m) => m.name === name)!, craftContext(readItem(copy)!, modData));
function open(state: CraftState) {
  const ctx = craftContext(state.item, modData, [], state.assumptions);
  const stage = startCraft(method, methodStatus(method, ctx), ctx, state);
  if (stage.type !== "instil") throw new Error(stage.type);
  return stage;
}
function instil(state: CraftState, name: string) {
  const end = open(state).next(passive(name));
  if (end.type !== "done") throw new Error(end.type);
  return end;
}
const start = (copy: string) => newSession(readItem(copy)!).start;

describe("the recipes", () => {
  it("are the 960 passives the trade site lists as instilled, and no other", () => {
    const listed = TRADE_DATA.stats.filter(([id, , groups]) => id.startsWith("stat_2954116742|") && groups.some((g) => TRADE_DATA.statGroups[g]!.id === "enchant"));
    expect(new Map(INSTIL_PASSIVES.map((p) => [p.skill, `Allocates ${p.name}`]))).toEqual(new Map(listed.map(([id, text]) => [Number(id.split("|")[1]), text])));
    expect(INSTIL_PASSIVES).toHaveLength(960);
    expect(INSTILLING_SOURCE).toMatchObject({ version: "1.0.0", commit: expect.stringMatching(/^[0-9a-f]{40}$/), date: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) });
  });
  it("each have an effect and three known emotions, in an order no other passive has", () => {
    expect(INSTIL_PASSIVES.filter((p) => !p.effect.trim() || /[[\]|]/.test(p.effect)).map((p) => p.name)).toEqual([]);
    expect(INSTIL_PASSIVES.filter((p) => p.emotions.length !== 3 || p.emotions.some((e) => !e)).map((p) => p.name)).toEqual([]);
    expect(new Set(INSTIL_PASSIVES.map((p) => p.emotions.join())).size).toBe(960);
    expect(INSTIL_PASSIVES.filter((p) => withEmotions(p.emotions).length !== 1).map((p) => p.name)).toEqual([]);
  });
  it("only use emotions the game says instil amulets, and all of them", () => {
    const said = craftMethods(modData).filter((m) => /Instil Amulets/.test(m.directions ?? "")).map((m) => m.name);
    expect([...INSTILLING_EMOTIONS].sort()).toEqual(said.sort());
    expect(new Set(INSTIL_PASSIVES.flatMap((p) => p.emotions))).toEqual(new Set(INSTILLING_EMOTIONS));
  });
  it("stay small", () => expect(JSON.stringify(raw).length).toBeLessThan(200_000));
});

describe("finding a passive", () => {
  it("by name, by effect, in the three languages, names first", () => {
    expect(searchPassives(INSTIL_PASSIVES, "cataclysm")[0]).toMatchObject({ name: "Cataclysm", emotions: ["Liquid Envy", "Concentrated Liquid Suffering", "Concentrated Liquid Isolation"] });
    expect(searchPassives(INSTIL_PASSIVES, "secours auxiliaire").map((p) => p.name)).toEqual(["Succour"]);
    expect(searchPassives(INSTIL_PASSIVES, "socorro").map((p) => p.name)).toEqual(["Succour"]);
    expect(searchPassives(INSTIL_PASSIVES, "aftershock molten").map((p) => p.name)).toContain("Cataclysm");
    expect(searchPassives(INSTIL_PASSIVES, "zzzz")).toEqual([]);
    expect(searchPassives(INSTIL_PASSIVES, "devastation").filter((p) => p.name === "Devastation")).toHaveLength(2);
    // The method answers the passive's name too.
    expect(searchMethods(craftMethods(modData), "Cataclysm").map((m) => m.name)).toContain(INSTILLING);
  });
  it("by emotions: the order counts", () => {
    const { emotions } = passive("Cataclysm");
    expect(withEmotions(emotions).map((p) => p.name)).toEqual(["Cataclysm"]);
    expect(withEmotions(emotions.slice(0, 1)).every((p) => p.emotions[0] === "Liquid Envy")).toBe(true);
    const reversed = [...emotions].reverse();
    expect(withEmotions(reversed).map((p) => p.name)).not.toContain("Cataclysm");
    expect(otherOrders(reversed).map((p) => p.name)).toContain("Cataclysm");
    expect(withEmotions(["Liquid Unknown"])).toEqual([]);
    expect(otherOrders(["Liquid Unknown", "x", "y"])).toEqual([]);
  });
});

describe("reading an instilled passive", () => {
  it("from the item's enchantment, whatever its language or apostrophe", () => {
    expect(instilledOn(readItem(amulet("Allocates Succour (enchant)\n--------\n"))!)).toMatchObject([{ index: 0, name: "Succour", passives: [{ name: "Succour" }] }]);
    expect(readInstilled("Attribue Secours auxiliaire")!.passives.map((p) => p.name)).toEqual(["Succour"]);
    expect(readInstilled("Asigna Socorro")!.passives.map((p) => p.name)).toEqual(["Succour"]);
    expect(readInstilled("Allocates Zarokh’s Gift")!.passives.map((p) => p.name)).toEqual(["Zarokh's Gift"]);
    expect(localInstilled("Allocates Succour", "fr")).toBe("Attribue Secours auxiliaire");
    expect(readInstilled("+10 to Strength")).toBeUndefined();
  });
  it("tells homonyms and names it doesn't know, without failing", () => {
    expect(readInstilled("Allocates Strike True")!.passives).toHaveLength(2);
    expect(readInstilled("Allocates Something New")).toEqual({ name: "Something New", passives: [] });
    expect(localInstilled("Allocates Something New", "fr")).toBeUndefined();
  });
  it("leaves the passives a Distorted Amulet allocates by itself", () => {
    const item = readItem(distorted)!;
    expect(instilledOn(item)).toEqual([]);
    const { state } = instil(newSession(item).start, "Cataclysm");
    expect(state.item.allocations).toEqual(item.allocations);
    expect(state.item.enchants).toEqual(["Allocates Cataclysm"]);
  });
});

describe("the simulated step", () => {
  it("adds the passive for its three emotions, and nothing else", () => {
    const before = start(amulet());
    const { state, materials, log } = instil(before, "Cataclysm");
    expect(state).toEqual({ ...before, item: { ...before.item, enchants: ["Allocates Cataclysm"] } });
    expect(materials).toEqual([{ name: "Liquid Envy", count: 1 }, { name: "Concentrated Liquid Suffering", count: 1 }, { name: "Concentrated Liquid Isolation", count: 1 }]);
    expect(log[log.length - 1]!.vars).toEqual({ first: "Liquid Envy", second: "Concentrated Liquid Suffering", third: "Concentrated Liquid Isolation" });
    const twice = INSTIL_PASSIVES.find((p) => new Set(p.emotions).size === 2)!;
    expect(emotionMaterials(twice).map((m) => m.count).sort()).toEqual([1, 2]);
  });
  it("every passive can be instilled", () => {
    const stage = open(start(amulet()));
    expect(INSTIL_PASSIVES.filter((p) => stage.next(p).type !== "done").map((p) => p.name)).toEqual([]);
  });
  it("replaces the one there, even unknown, and says it is a deduction", () => {
    for (const name of ["Succour", "Something New"]) {
      const { state, log } = instil(start(amulet(`Allocates ${name} (enchant)\n--------\n`)), "Cataclysm");
      expect(state.item.enchants).toEqual(["Allocates Cataclysm"]);
      expect(state.notes).toEqual([INSTIL_REPLACES]);
      expect(log[0]).toMatchObject({ mod: `Allocates ${name}` });
    }
    expect(open(start(amulet("Allocates Succour (enchant)\n--------\n"))).next(passive("Succour")).type).toBe("blocked");
  });
  it("other enchantments stay, and an item that can have more keeps its passives until it is full", () => {
    const item = { ...readItem(amulet())!, enchants: ["(10-15)% increased Rarity of Items found"] };
    item.mods = [{ kind: "unique", tags: [], lines: ["Can have 3 additional Instilled Modifiers"] }];
    expect(instilledLimit(item)).toBe(4);
    let state = newSession(item).start;
    for (const name of ["Cataclysm", "Succour", "Abasement", "Acceleration"]) state = instil(state, name).state;
    expect(state.item.enchants).toHaveLength(5);
    expect(state.notes).toEqual([]);
    const which = open(state).next(passive("Adaptive Skin"));
    if (which.type !== "text") throw new Error(which.type);
    expect(which.options).toHaveLength(4);
    const end = which.next(1);
    expect(end.type === "done" && end.state.item.enchants).toEqual(["(10-15)% increased Rarity of Items found", "Allocates Cataclysm", "Allocates Adaptive Skin", "Allocates Abasement", "Allocates Acceleration"]);
  });
  it("is for amulets and Raven-Touched items; what isn't established is said", () => {
    expect(statusOf(amulet()).state).toBe("yes");
    expect(statusOf(amulet() + "\n--------\nCorrupted")).toMatchObject({ state: "maybe", reason: expect.stringContaining("Not established") });
    expect(statusOf(rareGloves)).toMatchObject({ state: "no", reason: expect.stringContaining("Only amulets") });
    const helmet = { ...readItem(rareGloves)!, runes: ["Helmets: Raven-Touched"] };
    expect([isRavenTouched(helmet), methodStatus(method, craftContext(helmet, modData)).state]).toEqual([true, "yes"]);
    // An emotion alone: sent to the method.
    expect(statusOf(amulet(), "Liquid Envy").reason).toContain("see Instilling");
    expect(statusOf(rareGloves, "Liquid Envy").reason).toBe("It has no modifier for this item type.");
  });
});
