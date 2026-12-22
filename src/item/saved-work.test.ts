import { describe, expect, it } from "vitest";
import { modData, readItem } from "../mod-data";
import { activeOmens, currentState, newSession, startCraft, type CraftSession, type CraftStage } from "./craft-simulation";
import { craftContext, craftMethods, methodStatus } from "./craft-catalogue";
import { INSTIL_PASSIVES } from "./instilling";
import from033 from "./fixtures/saved-craft-0.3.33.json";
import { buildExchangeQuery, buildQuery, emptyExchange, emptySearch, setFilter, startFromItem, type AdvancedSearch } from "./advanced-trade";
import { aboutCraft, itemLabel, mainMethod, openCraft, openTrade, packCraft, packTrade, readEntry, tradeLabel, type TradeForm } from "./saved-work";

const fixtures = import.meta.glob<string>("./fixtures/*.txt", { query: "?raw", import: "default", eager: true });
const gloves = fixtures["./fixtures/rare-gloves.txt"]!;
/** Through the file and back. */
const disk = <T,>(x: T): any => JSON.parse(JSON.stringify(x));

/** One more step: the first choice each time. */
function step(session: CraftSession, name: string, omens: string[] = [], instil = 0): CraftSession {
  const state = currentState(session);
  const method = craftMethods(modData).find((m) => m.name === name)!;
  const ctx = craftContext(state.item, modData, omens, state.assumptions);
  let stage: CraftStage = startCraft(method, methodStatus(method, ctx), ctx, state);
  for (let i = 0; stage.type !== "done"; i++) {
    if (i > 9 || stage.type === "blocked") throw new Error(`${name}: ${stage.type}`);
    if (stage.type === "mods") stage = stage.next([stage.options.find((o) => !o.blocked)!.index]);
    else if (stage.type === "family") { const f = [...stage.prefixes, ...stage.suffixes][0]!; stage = stage.next(f, f.tiers[0]!); }
    else if (stage.type === "instil") stage = stage.next(INSTIL_PASSIVES[instil]!);
    else if (stage.type === "text") stage = stage.next(0);
    else if (stage.type === "number") stage = stage.next(stage.min, false);
    else stage = stage.next();
  }
  return { ...session, steps: [...session.steps, { method, omens: activeOmens(method, ctx), materials: stage.materials, log: stage.log, state: stage.state }] };
}
const crafted = () => ["Chaos Orb", "Orb of Annulment", "Chaos Orb", "Divine Orb"].reduce((s, name) => step(s, name), newSession(readItem(gloves)!));
const NO_DRAFT = { method: null, omens: [], marks: [] };

describe("saved crafts", () => {
  it("comes back the same after several steps: items, marks, omens, costs and undo", () => {
    const session = step(crafted(), "Chaos Orb", ["Omen of Whittling"]);
    expect(session.steps[4]!.omens).toEqual(["Omen of Whittling"]);
    const draft = { method: "Orb of Annulment", omens: ["Omen of Light"], marks: [1] };
    const back = openCraft(disk(packCraft(session, draft)), 1, modData)!;
    expect(back.problems).toEqual([]);
    expect(disk(back.session)).toEqual(disk(session));
    expect(back.draft).toEqual(draft);
    // The steps know their method again, and go on from there.
    expect(back.session.steps[0]!.method).toBe(craftMethods(modData).find((m) => m.name === "Chaos Orb"));
    expect(currentState(back.session).item.mods.some((m: any) => m.change === "Added")).toBe(true);
    expect(step(back.session, "Orb of Annulment").steps).toHaveLength(6);
    // Undo: the item of the step before.
    expect(disk(back.session.steps[2]!.state)).toEqual(disk(session.steps[2]!.state));
    expect(aboutCraft(back.session)).toEqual(aboutCraft(session));
    expect(aboutCraft(session).materials).toContainEqual({ name: "Chaos Orb", count: 3 });
    expect(mainMethod(session)).toBe("Chaos Orb");
    expect(mainMethod(newSession(session.start.item))).toBe("");
  });

  // Written by the code of 0.3.33 itself: an instilled amulet, three steps.
  it("a craft saved with 0.3.33 opens whole, and can be instilled", () => {
    const entry = readEntry(disk(from033))!;
    const back = openCraft(entry.data, entry.version, modData)!;
    expect(back.problems).toEqual([]);
    expect(back.draft.method).toBe("Liquid Envy");
    expect(disk(packCraft(back.session, back.draft))).toEqual(from033.data);
    expect(currentState(back.session).item.enchants).toHaveLength(2);
    const two = { ...back.session, steps: back.session.steps.slice(0, 2) };
    expect(currentState(step(two, "Instilling")).item.enchants).toEqual([`Allocates ${INSTIL_PASSIVES[0]!.name}`]);
  });
  it("instilled passives come back too, known or not", () => {
    const amulet = readItem("Item Class: Amulets\nRarity: Rare\nTest Charm\nGold Amulet\n--------\nItem Level: 75\n--------\nAllocates Something New (enchant)")!;
    const session = step(step(newSession(amulet), "Instilling"), "Instilling", [], 1);
    const draft = { method: "Instilling", omens: [], marks: [] };
    const back = openCraft(disk(packCraft(session, draft)), 1, modData)!;
    expect(back.problems).toEqual([]);
    expect(disk(back.session)).toEqual(disk(session));
    expect(back.draft).toEqual(draft);
    expect(aboutCraft(back.session).materials!.reduce((n, m) => n + m.count, 0)).toBe(6);
  });

  it("every kind of item comes back as it was copied", () => {
    for (const [file, copy] of Object.entries(fixtures)) {
      const item = readItem(copy);
      if (!item) continue;
      const back = openCraft(disk(packCraft(newSession(item), NO_DRAFT)), 1, modData);
      expect([file, back?.problems]).toEqual([file, []]);
      expect(disk(back!.session.start.item)).toEqual(disk(item));
      expect(itemLabel(item)).toBeTruthy();
    }
  });

  it("opens what it can of a damaged craft, and says what is missing", () => {
    const data = () => disk(packCraft(crafted(), NO_DRAFT));
    const cut = data();
    cut.steps[2].state = "damaged";
    let back = openCraft(cut, 1, modData)!;
    expect(back.session.steps).toHaveLength(2);
    expect(back.problems).toEqual([{ text: "Step {n} can't be read: this craft stops before it.", vars: { n: 3 } }]);

    const noStart = data();
    delete noStart.start.item.itemClass;
    back = openCraft(noStart, 1, modData)!;
    expect(back.session.steps).toHaveLength(3);
    expect(back.problems[0]!.vars).toEqual({ n: 1 });

    const badMod = data();
    badMod.start.item.mods[0] = { kind: "prefix" };
    badMod.start.item.weapon = 7;
    badMod.start.item.quality = "20";
    back = openCraft(badMod, 1, modData)!;
    expect(back.problems).toEqual([{ text: "{n} modifiers of the item can't be read: they are left out.", vars: { n: 1 } }]);
    expect(back.session.start.item).not.toHaveProperty("quality");
    for (const nothing of [undefined, null, 3, "x", [], {}, { start: {} }, { start: { item: { itemClass: 1 } }, steps: [{}] }]) expect(openCraft(nothing, 1, modData)).toBeUndefined();
  });

  it("a method that no longer exists keeps its step, and is named", () => {
    const data = disk(packCraft(crafted(), { method: "Orb of Yesterday", omens: ["Omen of Yesterday"], marks: [0] }));
    data.steps[1].method = "Lost Orb";
    data.steps[1].omens = ["Lost Omen"];
    const { session, draft, problems } = openCraft(data, 2, modData)!;
    expect(session.steps.map((s) => s.method.name)).toEqual(["Chaos Orb", "Lost Orb", "Chaos Orb", "Divine Orb"]);
    expect(draft).toEqual(NO_DRAFT);
    expect(problems.map((p) => p.vars?.names ?? p.vars?.name ?? p.text)).toEqual(["Saved by a newer LazyPoe2: what this version doesn't know is left out.", "Lost Orb, Lost Omen", "Orb of Yesterday"]);
  });
});

function trade(): TradeForm {
  const search: AdvancedSearch = { ...emptySearch("online"), term: "ring", sort: { key: "stat.explicit.stat_3299347043", dir: "desc" } };
  setFilter(search, "type_filters", "category", { option: "armour.boots" });
  setFilter(search, "type_filters", "ilvl", { min: 80 });
  setFilter(search, "trade_filters", "price", { max: 5, option: "divine" });
  setFilter(search, "trade_filters", "account", { input: "Seller#1" });
  search.off = ["trade_filters"];
  search.stats = [
    { type: "and", rows: [{ id: "explicit.stat_3299347043", min: 50 }, { id: "pseudo.pseudo_number_of_empty_prefix_mods", min: 1, disabled: true }] },
    { type: "count", min: 1, max: 2, rows: [{ id: "explicit.stat_3372524247", min: 20, max: 30 }, { id: "explicit.stat_4220027924" }] },
    { type: "not", disabled: true, rows: [{ id: "explicit.stat_1671376347" }] },
    { type: "weight", min: 10, rows: [{ id: "explicit.stat_3299347043", weight: 2.5 }] },
  ];
  return { tab: "exchange", search, exchange: { ...emptyExchange("any"), want: ["divine"], have: ["exalted"], minimum: 3, fulfillable: true, account: "Me", collapse: true }, league: "Standard" };
}

describe("saved trades", () => {
  it("every filter, group, sort and exchange option comes back", () => {
    const form = trade();
    const back = openTrade(disk(packTrade(form)), 1, "securable")!;
    expect(back).toEqual({ form, problems: [] });
    expect(buildQuery(back.form.search, true)).toEqual(buildQuery(form.search, true));
    expect(buildExchangeQuery(back.form.exchange)).toEqual(buildExchangeQuery(form.exchange));
    expect(tradeLabel(form)).toBe("Exalted Orb → Divine Orb");
    expect(tradeLabel({ ...form, tab: "items" })).toBe("ring: # to maximum Life, …");
    expect(tradeLabel({ ...form, tab: "items", search: emptySearch() })).toBe("");
  });

  it("the search of every kind of item comes back", () => {
    for (const [file, copy] of Object.entries(fixtures)) {
      const item = readItem(copy);
      if (!item) continue;
      const { search } = startFromItem(item, modData);
      const back = openTrade(disk(packTrade({ tab: "items", search, exchange: emptyExchange(), league: "" })), 1, "any");
      expect([file, back]).toEqual([file, { form: { tab: "items", search: disk(search), exchange: emptyExchange(), league: "" }, problems: [] }]);
    }
  });

  it("leaves out what the site no longer has, names it, and never sends it", () => {
    const data = disk(packTrade(trade()));
    data.search.status = "yesterday";
    data.search.filters.type_filters.category.option = "armour.capes";
    data.search.filters.type_filters.shine = { min: 3 };
    data.search.filters.old_filters = { x: { option: "y" } };
    data.search.stats[0].rows[0].id = "explicit.stat_0";
    data.names["explicit.stat_0"] = "+# to Yesterday";
    data.search.stats.push({ type: "maybe", rows: [] }, 5);
    data.search.name = "Lost Sword";
    data.exchange.want.push("lost-orb");
    data.names["exchange.lost-orb"] = "Lost Orb";
    data.search.sort.key = "beauty";
    const { form, problems } = openTrade(data, 1, "securable")!;
    expect(form.search.status).toBe("securable");
    expect(form.search.filters.type_filters).toEqual({ ilvl: { min: 80 } });
    expect(form.search.stats[0]!.rows[0]).toEqual({ id: "explicit.stat_0", min: 50, disabled: true });
    expect(form.search.stats).toHaveLength(4);
    expect(form.exchange.want).toEqual(["divine"]);
    expect(form.search.sort).toEqual({ key: "price", dir: "asc" });
    expect(JSON.stringify(buildQuery(form.search))).not.toMatch(/stat_0"|shine|old_filters|beauty|capes/);
    const said = problems.map((p) => JSON.stringify(p));
    for (const name of ["listing type", "Lost Sword", "armour.capes, shine, x y", "+# to Yesterday", "\"n\":2", "sort order", "Lost Orb"]) expect(said.filter((s) => s.includes(name)), name).toHaveLength(1);
  });

  it("opens a damaged trade as far as it can", () => {
    const half = openTrade({ search: { filters: "x", stats: [{ type: "and", rows: "x" }], off: 3, term: 5 } }, 1, "any")!;
    expect(half.form).toEqual({ tab: "items", search: emptySearch("any"), exchange: emptyExchange("any"), league: "" });
    for (const nothing of [undefined, null, 3, [], {}, { search: 5 }]) expect(openTrade(nothing, 1, "any")).toBeUndefined();
  });
});

it("a damaged entry of the list is left out or keeps its name", () => {
  expect(readEntry({ id: "a", kind: "craft", name: "Gloves" })).toMatchObject({ name: "Gloves", saved: 0, about: { label: "" } });
  expect(readEntry({ id: "a", kind: "craft", name: "Gloves", about: { label: 3, materials: [{ name: "Chaos Orb", count: 2 }, 4] } })!.about).toEqual({ label: "", materials: [{ name: "Chaos Orb", count: 2 }] });
  for (const x of [null, 3, {}, { id: "a", name: "b" }, { id: 1, kind: "craft", name: "b" }]) expect(readEntry(x)).toBeUndefined();
});
