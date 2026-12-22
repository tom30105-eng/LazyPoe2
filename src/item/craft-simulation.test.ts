import { describe, expect, it } from "vitest";
import modData from "../data/mod-data.json";
import rareGloves from "./fixtures/rare-gloves.txt?raw";
import magicSword from "./fixtures/magic-sword.txt?raw";
import { craftContext, craftMethods, freeSlots, methodOmens, methodStatus, methodTargets, type SimulatedMod } from "./craft-catalogue";
import { currentState, newSession, startCraft, stepsCost, unrolled, type CraftStage, type CraftState } from "./craft-simulation";
import { INSTIL_PASSIVES } from "./instilling";
import { affixSlots, maxAffixes, parseItem, type ParsedItem } from "./parser";
import type { ModData } from "./possible-mods";

const data = modData as unknown as ModData;
const methods = craftMethods(data);
const gloves = parseItem(rareGloves)!;
const normal: ParsedItem = { ...gloves, rarity: "Normal", name: undefined, mods: [], isAdvancedCopy: true };
const stateOf = (item: ParsedItem): CraftState => newSession(item).start;
function start(name: string, state: CraftState, omens: string[] = []): CraftStage {
  const method = methods.find((m) => m.name === name)!;
  const ctx = craftContext(state.item, data, omens, state.assumptions);
  return startCraft(method, methodStatus(method, ctx), ctx, state);
}
/** Answers every question with its first valid choice (or the one picked). */
function finish(stage: CraftStage, pick: (s: CraftStage) => number = () => 0) {
  for (let i = 0; i < 20; i++) {
    if (stage.type === "done" || stage.type === "blocked") return stage;
    if (stage.type === "mods") {
      const open = stage.options.filter((o) => !o.blocked);
      stage = stage.next([open[Math.min(pick(stage), open.length - 1)].index]);
    } else if (stage.type === "family") {
      const all = [...stage.prefixes, ...stage.suffixes];
      const family = all[Math.min(pick(stage), all.length - 1)];
      stage = stage.next(family, family.tiers[0]);
    } else if (stage.type === "instil") stage = stage.next(INSTIL_PASSIVES[pick(stage)]!);
    else if (stage.type === "text") stage = stage.next(pick(stage));
    else if (stage.type === "number") stage = stage.next(stage.max, false);
    else stage = stage.next();
  }
  throw new Error("never ends");
}
function run(name: string, state: CraftState, omens: string[] = [], pick?: (s: CraftStage) => number) {
  const end = finish(start(name, state, omens), pick);
  if (end.type === "blocked") throw new Error(`${name}: ${end.reason}`);
  return end;
}

describe("a chain of simulated steps", () => {
  it("goes from a Normal item to a full Rare one, one modifier at a time", () => {
    let state = stateOf(normal);
    for (const [name, rarity, count] of [["Orb of Transmutation", "Magic", 1], ["Orb of Augmentation", "Magic", 2], ["Regal Orb", "Rare", 3], ["Exalted Orb", "Rare", 4], ["Exalted Orb", "Rare", 5], ["Exalted Orb", "Rare", 6]] as const) {
      state = run(name, state).state;
      expect([name, state.item.rarity, state.item.mods.length]).toEqual([name, rarity, count]);
    }
    expect(affixSlots(state.item)).toEqual({ prefixes: { used: 3, max: 3 }, suffixes: { used: 3, max: 3 } });
    expect(start("Exalted Orb", state)).toMatchObject({ type: "blocked" });
    // Its modifiers' sides are known, although a Normal item's copy never says any.
    expect(craftContext(state.item, data).unsure).toBeUndefined();
    // The copied item itself never changes.
    expect(normal.mods).toEqual([]);
  });
  it("never puts two modifiers of a family on the item", () => {
    for (let n = 0; n < 12; n++) {
      const { item } = run("Orb of Alchemy", stateOf(normal), [], () => n).state;
      const families = (item.mods as { family?: string }[]).map((m) => m.family);
      expect(item.mods).toHaveLength(4);
      expect(new Set(families).size).toBe(4);
      expect(affixSlots(item).prefixes.used).toBeLessThanOrEqual(maxAffixes(item));
    }
  });
  it("Chaos Orb: the new modifier goes on the side left free, of the level asked", () => {
    const stage = start("Perfect Chaos Orb", stateOf(gloves));
    if (stage.type !== "mods") throw new Error(stage.type);
    expect(stage.options).toHaveLength(6);
    expect(stage.chance).toBeCloseTo(1 / 6);
    const next = stage.next([0]);
    if (next.type !== "family") throw new Error(next.type);
    expect(next.suffixes).toEqual([]);
    expect(next.prefixes.length).toBeGreaterThan(0);
    expect(next.prefixes.flatMap((f) => f.tiers).every((t) => t.level >= 50)).toBe(true);
    expect(run("Perfect Chaos Orb", stateOf(gloves)).log.map((l) => l.text)).toEqual(["Removed: {mod}", "Added: {mod}"]);
  });
  it("never removes a Fractured modifier", () => {
    const { state } = run("Fracturing Orb", stateOf(gloves));
    expect(state.item.mods[0].qualifier).toBe("Fractured");
    const stage = start("Orb of Annulment", state);
    expect(stage.type === "mods" && stage.options.map((o) => o.blocked)).toEqual(["Fractured: it can't be changed.", ...Array(5).fill(undefined)]);
  });
  it("omens change the step and are paid with it", () => {
    const state = stateOf({ ...gloves, mods: gloves.mods.slice(0, 1) });
    const end = run("Exalted Orb", state, ["Omen of Greater Exaltation"]);
    expect(end.state.item.mods).toHaveLength(3);
    expect(end.materials).toEqual([{ name: "Exalted Orb", count: 1 }, { name: "Omen of Greater Exaltation", count: 1 }]);
    const dextral = start("Exalted Orb", state, ["Omen of Dextral Exaltation"]);
    expect(dextral.type === "family" && [dextral.prefixes.length, dextral.suffixes.length > 0]).toEqual([0, true]);
    // An omen of another currency isn't used.
    expect(run("Orb of Annulment", state, ["Omen of Whittling"]).materials).toHaveLength(1);
  });
  it("a full item loses a modifier before it is desecrated, and is desecrated once", () => {
    const { state, log } = run("Preserved Rib", stateOf(gloves));
    expect(log.map((l) => l.text)).toEqual(["Removed: {mod}", "Desecrated: {mod}"]);
    expect(state.item.mods).toHaveLength(6);
    expect(start("Preserved Rib", state)).toMatchObject({ type: "blocked" });
    expect(run("Orb of Annulment", state, ["Omen of Light"]).state.item.mods.some((m) => m.qualifier)).toBe(false);
    // The side the omen asks for: removing from the other one leaves no result.
    const sided = start("Preserved Rib", stateOf(gloves), ["Omen of Sinistral Necromancy"]);
    expect(sided.type === "mods" && sided.options.map((o) => !!o.blocked)).toEqual([false, false, false, true, true, true]);
  });
  it("Forgemarks: one material a mark, each result Fractured and on its side", () => {
    const stage = start("Scarlet Hide", stateOf(gloves));
    if (stage.type !== "mods") throw new Error(stage.type);
    const end = finish(stage.next([0, 4]));
    if (end.type !== "done") throw new Error(end.type);
    expect(end.materials).toEqual([{ name: "Scarlet Hide", count: 2 }]);
    expect(affixSlots(end.state.item)).toMatchObject({ prefixes: { used: 3 }, suffixes: { used: 3 } });
    expect(end.state.item.mods.filter((m) => m.qualifier === "Fractured").map((m) => m.kind)).toEqual(["prefix", "suffix"]);
  });
  it("a guaranteed modifier only replaces one that makes room for it", () => {
    const usable = methods.filter((m) => m.engine.by === "guaranteed" && methodStatus(m, craftContext(gloves, data)).state === "yes");
    expect(usable.length).toBeGreaterThan(3);
    for (const m of usable) {
      const end = finish(start(m.name, stateOf(gloves)));
      if (end.type !== "done") continue;
      const slots = affixSlots(end.state.item);
      expect([m.name, slots.prefixes.used <= 3, slots.suffixes.used <= 3]).toEqual([m.name, true, true]);
    }
    const magic = parseItem(magicSword)!;
    const essence = methods.find((m) => m.engine.by === "guaranteed" && methodStatus(m, craftContext(magic, data)).state === "yes" && finish(start(m.name, stateOf(magic))).type === "done")!;
    expect(run(essence.name, stateOf(magic)).state.item.rarity).toBe("Rare");
  });
  it("Divine Orb shows ranges, not invented values, and Vaal Orb ends the crafting", () => {
    expect(unrolled("+36(33-41) to maximum Life")).toBe("+(33-41) to maximum Life");
    expect(unrolled("Leech 5.88(5-5.9)% of Physical Attack Damage as Mana")).toBe("Leech (5-5.9)% of Physical Attack Damage as Mana");
    expect(unrolled("-12(-15--10)% to Fire Resistance")).toBe("(-15--10)% to Fire Resistance");
    expect(run("Divine Orb", stateOf(gloves)).state.item.mods[0].lines[1]).toBe("+(33-41) to maximum Life");
    const { state } = run("Vaal Orb", stateOf(gloves));
    expect(state.item.corrupted).toBe(true);
    expect(start("Chaos Orb", state)).toMatchObject({ type: "blocked" });
  });
  it("sockets and augments follow the assumptions entered, never a guess", () => {
    const state = stateOf(gloves);
    expect(start("Artificer's Orb", state)).toMatchObject({ type: "blocked", reason: expect.stringMatching(/assumptions/) });
    const assumed = { ...state, assumptions: { socketLimit: 2, emptySockets: 1, augmentRestrictionsChecked: true } };
    const two = run("Artificer's Orb", assumed).state;
    expect([two.item.augmentSockets, two.assumptions.emptySockets]).toEqual([2, 2]);
    const filled = run("Adept Rune", two).state;
    expect([filled.item.runes.length, filled.assumptions.emptySockets]).toEqual([gloves.runes.length + 1, 1]);
  });
  it("every method either gives a result or says why it can't", () => {
    for (const item of [gloves, normal, parseItem(magicSword)!]) {
      for (const m of methods) {
        const stage = start(m.name, stateOf(item));
        if (stage.type === "blocked") expect([m.name, stage.reason]).toEqual([m.name, expect.stringMatching(/\w/)]);
        else expect(["done", "blocked"]).toContain(finish(stage).type);
      }
    }
  });
});

describe("a modifier is removed only once marked on the item", () => {
  const dagger = parseItem(`Item Class: Daggers
Rarity: Rare
Viper Stinger
Charged Dirk
--------
Quality: +10% (augmented)
--------
Item Level: 60
--------
{ Prefix Modifier "Serrated" (Tier: 7) — Damage, Physical, Attack }
53(50-64)% increased Physical Damage
{ Prefix Modifier "Champion's" (Tier: 4) — Damage, Physical, Attack }
53(45-54)% increased Physical Damage
+120(98-123) to Accuracy Rating
{ Suffix Modifier "of Shining" (Tier: 3) — Attack }
+10(10-20) to Accuracy Rating
5% increased Light Radius`)!;
  const fractured = { ...gloves, mods: gloves.mods.map((m, i) => (i === 1 ? { ...m, qualifier: "Fractured" } : m)) };
  const desecrated = { ...gloves, mods: gloves.mods.map((m, i) => (i === 4 ? { ...m, qualifier: "Desecrated" } : m)) };
  const jewel = parseItem(`Item Class: Jewels
Rarity: Rare
Dusk Shard
Emerald
--------
Item Level: 80
--------
{ Prefix Modifier "Fletcher's" (Tier: 1) — Damage, Attack }
12(6-16)% increased Damage with Bows
{ Suffix Modifier "of Haste" (Tier: 1) — Attack, Speed }
3(2-4)% increased Attack Speed`)!;
  const items = { jewel, dagger, gloves, fractured, desecrated, sword: parseItem(magicSword)! };
  const key = (m: { kind: string; name?: string; lines: string[] }) => `${m.kind} ${m.name} ${m.lines.map(unrolled).join("/")}`;
  type Marks = Extract<CraftStage, { type: "mods" }>;
  /** The marking stage of a step, past the guaranteed modifier to choose when there are several. */
  const marking = (stage: CraftStage): CraftStage => (stage.type === "text" ? stage.next(0) : stage);

  it("for every method, item and omen: no result without the marks, and only the marked modifiers go", () => {
    const covered = new Set<string>();
    const rerollAll = new Set<string>();
    for (const [label, item] of Object.entries(items)) {
      const { itemClass } = craftContext(item, data);
      for (const m of methods) {
        const omenSets = [[], ...methodOmens(m, itemClass).map((o) => [o.name])];
        for (const omens of omenSets) {
          const where = `${m.name} ${omens} ${label}`;
          const stage = start(m.name, stateOf(item), omens);
          if (m.engine.by === "currency" && m.engine.currency === "vaal") continue; // Its first answer is a corruption, not a removal.
          const step = marking(stage);
          if (step.type !== "mods") {
            const end = finish(stage);
            if (end.type !== "done") continue;
            const left = end.state.item.mods.map(key);
            // Without a mark, every modifier is still there, unless the method rerolls them all.
            if (item.mods.some((mod) => !left.includes(key(mod)))) rerollAll.add(m.name);
            continue;
          }
          covered.add(m.name);
          const open = step.options.filter((o) => !o.blocked).map((o) => o.index);
          expect(step.next([]), where).toMatchObject({ type: "blocked" });
          if (!step.multiple && open.length > 1) expect(step.next(open.slice(0, 2)), where).toMatchObject({ type: "blocked" });
          for (const o of step.options) {
            if (item.mods[o.index].qualifier?.includes("Fractured")) expect(o.blocked, where).toBeTruthy();
            if (o.blocked) expect(step.next([o.index]), where).toMatchObject({ type: "blocked" });
          }
          for (const index of open) {
            const end = finish(step.next([index]));
            if (end.type !== "done") throw new Error(`${where}: ${end.reason}`);
            const after = end.state.item.mods;
            // The others stay in place, unless the marked one left without a replacement.
            const others = item.mods.filter((_, i) => i !== index);
            if (after.length === item.mods.length) expect(after.filter((_, i) => i !== index).map(key), where).toEqual(others.map(key));
            else expect(after.map(key), where).toEqual(others.map(key));
            const slots = affixSlots(end.state.item);
            expect(slots.prefixes.used <= slots.prefixes.max && slots.suffixes.used <= slots.suffixes.max, where).toBe(true);
          }
        }
      }
    }
    // What rerolls everything has nothing to choose.
    expect([...rerollAll]).toEqual(["Orb of Alchemy"]);
    const kinds = new Set(methods.filter((m) => covered.has(m.name)).map((m) => (m.engine.by === "currency" ? `${m.engine.currency}` : m.engine.by === "guaranteed" ? m.engine.essence.category ?? "essence" : m.engine.by)));
    expect([...kinds].sort()).toEqual(["alloy", "annul", "chaos", "desecrate", "emotion", "essence", "fracture", "reforge"]);
  }, 60_000);
  it("every method the engine says removes modifiers asks for a mark, or doesn't go on", () => {
    for (const item of Object.values(items)) {
      const ctx = craftContext(item, data);
      for (const m of methods) {
        const { outcome, state } = methodStatus(m, ctx);
        if (state !== "yes" || !outcome?.removable || m.name === "Orb of Alchemy") continue;
        expect([m.name, ["mods", "blocked"].includes(marking(start(m.name, stateOf(item))).type)]).toEqual([m.name, true]);
      }
    }
  });
  it("omens restrict what can be marked, and say so", () => {
    const refused = (name: string, omen: string, item = gloves) => (start(name, stateOf(item), [omen]) as Marks).options.map((o) => o.blocked);
    const prefix = "The active omen only removes a prefix.";
    const suffix = "The active omen only removes a suffix.";
    expect(refused("Chaos Orb", "Omen of Sinistral Erasure")).toEqual([undefined, undefined, undefined, prefix, prefix, prefix]);
    expect(refused("Orb of Annulment", "Omen of Dextral Annulment")).toEqual([suffix, suffix, suffix, undefined, undefined, undefined]);
    expect(refused("Orb of Annulment", "Omen of Light", desecrated).filter((x) => !x)).toHaveLength(1);
    const whittled = refused("Chaos Orb", "Omen of Whittling");
    expect(whittled.filter((x) => !x)).toHaveLength(1);
    expect(whittled.filter((x) => x)).toEqual(Array(5).fill("The active omen removes the lowest level modifier."));
  });
  it("every step marks what it adds or changes on the item, and nothing else", () => {
    const added = new Set<string>();
    const others = new Map<string, Set<string>>();
    for (const item of [...Object.values(items), normal, { ...dagger, itemLevel: 35 }, { ...items.sword, mods: items.sword.mods.filter((m) => m.kind !== "suffix") }]) {
      const ctx = craftContext(item, data);
      for (const m of methods) {
        const status = methodStatus(m, ctx);
        if (status.state !== "yes") continue;
        const end = finish(startCraft(m, status, ctx, stateOf(item)));
        if (end.type !== "done") continue;
        const after = end.state.item;
        for (const mod of after.mods as SimulatedMod[]) expect([m.name, !!mod.change]).toEqual([m.name, !item.mods.includes(mod)]);
        const shown = (after.mods as SimulatedMod[]).filter((mod) => mod.change === "Added").map((mod) => mod.lines.join(" / "));
        const logged = end.log.filter((l) => ["Added: {mod}", "Desecrated: {mod}", "Revealed: {mod}"].includes(l.text)).map((l) => l.mod!);
        expect([m.name, [...shown].sort()]).toEqual([m.name, [...logged].sort()]);
        if (shown.length) added.add(m.engine.by === "currency" ? m.engine.currency : m.engine.by);
        for (const mod of after.mods as SimulatedMod[]) if (mod.change && mod.change !== "Added") others.set(mod.change, (others.get(mod.change) ?? new Set()).add(m.engine.by === "currency" ? m.engine.currency : m.name));
      }
    }
    expect([...added].sort()).toEqual(["alch", "aug", "chaos", "desecrate", "exalted", "guaranteed", "reforge", "regal", "transmute"]);
    expect([...others].map(([change, by]) => [change, [...by]]).sort()).toEqual([["Fractured in a step", ["fracture"]], ["Rerolled", ["divine"]], ["Upgraded", ["reforge"]]]);
  }, 60_000);
  it("the mark follows the modifier through later steps", () => {
    const changes = (state: CraftState) => (state.item.mods as SimulatedMod[]).map((m) => m.change);
    const one = run("Exalted Orb", stateOf(dagger)).state;
    expect(changes(one)).toEqual([undefined, undefined, undefined, "Added"]);
    const two = run("Exalted Orb", one).state;
    const three = run("Orb of Annulment", two).state;
    expect(changes(three)).toEqual([undefined, undefined, "Added", "Added"]);
    // Rerolled, an added modifier is still one the user added.
    expect(changes(run("Divine Orb", three).state)).toEqual(["Rerolled", "Rerolled", "Added", "Added"]);
    expect(dagger.mods.some((m) => "change" in m)).toBe(false);
  });
  describe("Perfect Essence of Battle, a suffix, on the dagger", () => {
    const suffix = (name: string, line: string) => ({ kind: "suffix" as const, name, tags: [], lines: [line] });
    const extra = [suffix("of Ease", "9(8-10)% increased Attack Speed"), suffix("of Menace", "12(10-14)% increased Critical Hit Chance")];
    const full: ParsedItem = { ...dagger, mods: [...dagger.mods, ...extra] };
    const essence = methods.find((m) => m.name === "Perfect Essence of Battle")!;
    const step = (item: ParsedItem, omens: string[] = []) => start(essence.name, stateOf(item), omens) as Marks;
    it("counts the free slots of its side on the item as it is", () => {
      const sides = methodTargets(essence).map((x) => x.side);
      expect(new Set(sides)).toEqual(new Set(["suffix"]));
      expect(freeSlots(craftContext(dagger, data), "suffix")).toBe(2);
      expect(freeSlots(craftContext(run("Exalted Orb", stateOf(dagger), ["Omen of Dextral Exaltation"]).state.item, data), "suffix")).toBe(1);
      expect(freeSlots(craftContext(full, data), "suffix")).toBe(0);
      expect(freeSlots(craftContext(full, data), "prefix")).toBe(1);
      expect(freeSlots(craftContext(full, data), "unknown")).toBeUndefined();
      expect(freeSlots(craftContext(normal, data), "suffix")).toBeUndefined();
    });
    it("a side with room: any modifier can go, with the engine's count", () => {
      const marks = step(dagger);
      expect(marks.options.map((o) => o.blocked)).toEqual([undefined, undefined, undefined]);
      expect([marks.removal, marks.chance]).toEqual([undefined, 1 / 3]);
    });
    it("a full side: only its modifiers can go, without the engine's count or a chance", () => {
      const marks = step(full);
      const no = "The result is a suffix and the suffixes are full: removing a prefix makes no room for it.";
      expect(marks.options.map((o) => o.blocked)).toEqual([no, no, undefined, undefined, undefined]);
      expect(marks.chance).toBeUndefined();
      expect(marks.removal).toMatchObject({ text: expect.stringMatching(/^Removes one of the \{n\} modifiers outlined/), vars: { n: 3 } });
      expect(marks.removal!.text).not.toMatch(/%/);
      const end = finish(marks.next([3]));
      expect(end.type === "done" && affixSlots(end.state.item)).toEqual({ prefixes: { used: 2, max: 3 }, suffixes: { used: 3, max: 3 } });
      expect(end.type === "done" && end.log.map((l) => l.side)).toEqual([undefined, "suffix"]);
      // The omen that removes a suffix leaves the engine's text true.
      expect(step(full, ["Omen of Dextral Crystallisation"])).toMatchObject({ removal: undefined, chance: 1 / 3 });
      // The one that removes a prefix leaves nothing to mark.
      expect(step(full, ["Omen of Sinistral Crystallisation"])).toEqual({ type: "blocked", reason: no });
    });
    it("the same essence again: only the modifier it gave can go", () => {
      const again = step(run(essence.name, stateOf(dagger)).state.item);
      const open = again.options.filter((o) => !o.blocked);
      expect(open).toHaveLength(1);
      expect(again.options.find((o) => o.blocked)!.blocked).toBe("Another modifier of the same family as the result would stay on the item.");
      expect([again.random, again.removal?.text]).toEqual([false, "Removes the modifier outlined on the item: removing another one leaves no valid result."]);
    });
  });
  it("a guaranteed modifier's side is the game data's, or said unknown", () => {
    for (const m of methods)
      if (m.engine.by === "guaranteed") expect(methodTargets(m).map((x) => x.side)).toEqual(m.engine.essence.targets.map((x) => x.kind ?? "unknown"));
      else expect(methodTargets(m).every((x) => x.side === undefined)).toBe(true);
    expect(methods.filter((m) => methodTargets(m).some((x) => x.side === "unknown")).map((m) => m.name).sort()).toEqual(["Celestial Alloy", "Essence of Delirium", "Essence of the Abyss", "Transcendent Alloy"]);
  });
  it("Sanguine Iron on the dagger: the results take the place of the marked modifiers", () => {
    const step = start("Sanguine Iron", stateOf(dagger)) as Marks;
    expect([step.type, step.multiple, step.random]).toEqual(["mods", true, false]);
    const end = finish(step.next([2, 0]));
    if (end.type !== "done") throw new Error(end.type);
    const { mods } = end.state.item;
    expect(mods.map((m) => [m.kind, m.qualifier])).toEqual([["prefix", "Fractured"], ["prefix", undefined], ["suffix", "Fractured"]]);
    expect(mods[1]).toBe(dagger.mods[1]);
    expect(end.materials).toEqual([{ name: "Sanguine Iron", count: 2 }]);
  });
  it("says when the game picks at random", () => {
    const random = (name: string, omens: string[] = []) => (marking(start(name, stateOf(gloves), omens)) as Marks).random;
    expect([random("Chaos Orb"), random("Orb of Annulment"), random("Preserved Rib"), random("Scarlet Hide"), random("Bloodvial of Eldra"), random("Chaos Orb", ["Omen of Whittling"])]).toEqual([true, true, true, false, false, false]);
  });
});

it("the running total adds what has a price and names what doesn't", () => {
  const steps = [run("Orb of Transmutation", stateOf(normal)), run("Exalted Orb", stateOf({ ...gloves, mods: [] }), ["Omen of Greater Exaltation"])];
  expect(stepsCost(steps, { "Orb of Transmutation": 2, "Exalted Orb": 5 })).toEqual({ total: 7, missing: ["Omen of Greater Exaltation"] });
  expect(stepsCost([], undefined)).toEqual({ total: 0, missing: [] });
  expect(currentState(newSession(gloves)).item).toBe(gloves);
});
