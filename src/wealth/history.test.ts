import { describe, it, expect } from "vitest";
import {
  addReading, addTab, deleteAll, emptyArchive, loadArchive, OLD_KEY, pointsOf, RETENTION, removeTab, saveArchive, series, STORAGE_KEY,
  tabsOf, totalOf, unitPrice, type Archive, type Quote,
} from "./history";
import type { ReadSlot } from "./reader";
import type { Count } from "./count";

const exact = (value: number): Count => ({ kind: "exact", value });
const row = (name: string, count: Count): ReadSlot => ({ slot: name, name, count, frameScore: 0.9 });
// Prices in the league's primary currency: 1 div = 300 ex.
const quote: Quote = { league: "Standard", fetchedAt: 1, values: { "Divine Orb": 600, "Chaos Orb": 30, Unused: 5 }, units: { exalted: 2, divine: 600 } };
const withTabs = (...ids: string[]): Archive => ({ ...emptyArchive(), tabs: ids.map((id) => ({ id, name: id, league: "Standard" })) });
function storage(entries: Record<string, string> = {}) {
  const map = new Map(Object.entries(entries));
  return { map, getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
}

describe("totals in divines", () => {
  it("converts at the point's own rates and never counts an unknown as zero", () => {
    const a = addReading(withTabs("t"), "t", [
      row("Divine Orb", exact(2)), row("Chaos Orb", exact(10)), row("Vaal Orb", exact(3)), row("Regal Orb", exact(0)), row("Exalted Orb", { kind: "unknown" }),
    ], quote, 100, null);
    expect(totalOf(a.points[0]!)).toEqual({ divine: 2.5, unreadable: 1, unpriced: 1 });
    expect(unitPrice(a.points[0]!, "Chaos Orb", "exalted")).toBe(15);
    expect(a.points[0]!.quote!.values).not.toHaveProperty("Unused");
  });
  it("counts an abbreviated counter for its lower bound", () => {
    const a = addReading(withTabs("t"), "t", [row("Chaos Orb", { kind: "approximate", lower: 2000, upperExclusive: 2100 })], quote, 100, null);
    expect(totalOf(a.points[0]!).divine).toBe(100);
  });
  it("keeps each point's archived rates when the prices change", () => {
    const changing = structuredClone(quote);
    let a = addReading(withTabs("t"), "t", [row("Chaos Orb", exact(20))], changing, 100, null);
    changing.values["Chaos Orb"] = 60;
    a = addReading(a, "t", [row("Chaos Orb", exact(20))], changing, 200, null);
    expect(series(a, "standard").map((p) => p.value)).toEqual([1, 2]);
  });
  it("has no value, rather than zero, without a divine rate", () => {
    const a = addReading(withTabs("t"), "t", [row("Chaos Orb", exact(20))], { ...quote, units: { exalted: 2 } }, 100, null);
    expect(totalOf(a.points[0]!).divine).toBeNull();
    expect(series(a, "Standard")).toEqual([]);
  });
  it("refuses another league's prices", () => {
    expect(() => addReading(withTabs("t"), "t", [], { ...quote, league: "Other" }, 1, null)).toThrow(/league/);
  });
});

describe("tabs", () => {
  it("adds the latest reading of the other tabs to the total", () => {
    let a = addReading(withTabs("a", "b"), "a", [row("Divine Orb", exact(3))], quote, 100, null);
    a = addReading(a, "b", [row("Divine Orb", exact(4))], quote, 200, null);
    a = addReading(a, "a", [row("Divine Orb", exact(5))], quote, 300, null);
    expect(series(a, "Standard").map((p) => p.value)).toEqual([3, 7, 9]);
    expect(a.points[2]!.readings.b!.at).toBe(200);
  });
  it("removes a tab with its data, from every point", () => {
    let a = addReading(withTabs("a", "b"), "a", [row("Divine Orb", exact(3))], quote, 100, null);
    a = addReading(a, "b", [row("Divine Orb", exact(4))], quote, 200, null);
    a = addReading(a, "a", [row("Divine Orb", exact(5))], quote, 300, null);
    const left = removeTab(a, "a");
    expect(left.tabs.map((t) => t.id)).toEqual(["b"]);
    expect(JSON.stringify(left)).not.toContain('"a"');
    expect(series(left, "Standard").map((p) => [p.at, p.value])).toEqual([[200, 4], [300, 4]]);
    // It doesn't come back with the next reading, and removing the last one leaves nothing.
    expect(Object.keys(addReading(left, "b", [], quote, 400, null).points[2]!.readings)).toEqual(["b"]);
    expect(removeTab(left, "b")).toEqual(emptyArchive());
    expect(a.points).toHaveLength(3);
  });
  it("needs a name, once in a league", () => {
    const { archive, id } = addTab(emptyArchive(), " C ", "Standard");
    expect(archive.tabs).toEqual([{ id, name: "C", league: "Standard" }]);
    expect(() => addTab(archive, "c", "Standard")).toThrow(/already/);
    expect(() => addTab(archive, " ", "Standard")).toThrow(/name/);
    expect(tabsOf(addTab(archive, "C", "Other").archive, "Other")).toHaveLength(1);
  });
});

describe("storage", () => {
  it("comes back as saved, and keeps the last points only", () => {
    let a = withTabs("t");
    for (let i = 0; i < RETENTION + 5; i++) a = addReading(a, "t", [row("Chaos Orb", exact(i))], quote, i, null);
    expect(a.points).toHaveLength(RETENTION);
    const s = storage();
    saveArchive(s, a);
    expect(loadArchive(s)).toEqual(a);
  });
  it("keeps the last points of each league, whatever the others hold", () => {
    const other: Quote = { ...quote, league: "Other" };
    let a: Archive = { ...emptyArchive(), tabs: [{ id: "s", name: "s", league: "Standard" }, { id: "o", name: "o", league: "Other" }] };
    a = addReading(a, "o", [row("Chaos Orb", exact(1))], other, -1, null);
    // Points saved without a league name are a group of their own, never removed for another league.
    a.points.unshift({ ...a.points[0]!, id: "no league", league: "" });
    for (let i = 0; i < RETENTION + 5; i++) a = addReading(a, "s", [row("Chaos Orb", exact(i))], quote, i, null);
    expect(pointsOf(a, "standard").map((p) => p.at)).toEqual(Array.from({ length: RETENTION }, (_, i) => i + 5));
    expect(pointsOf(a, "Other").map((p) => p.at)).toEqual([-1]);
    expect(pointsOf(a, "").map((p) => p.id)).toEqual(["no league"]);
    // More points than one league keeps: read back whole, not taken for damaged data.
    const s = storage();
    saveArchive(s, a);
    expect(loadArchive(s)).toEqual(a);
  });
  it("refuses damaged data without touching it", () => {
    for (const bad of ["{", "null", '{"version":3}', '{"version":2,"tabs":[],"points":[{}]}']) {
      const s = storage({ [STORAGE_KEY]: bad });
      expect(() => loadArchive(s)).toThrow(/damaged/);
      expect(s.map.get(STORAGE_KEY)).toBe(bad);
    }
  });
});

describe("migration from the first format", () => {
  const owner = { profile: "p", league: "Standard", mode: "trade" };
  const oldQuote = { fetchedAt: 1, values: quote.values, units: { exalted: 2, divine: 600 }, league: "Standard" };
  const slots = (n: number) => [
    { slot: "0,0", name: "Divine Orb", count: exact(n), frameScore: 1, unitPrice: 300 },
    { slot: "0,90", name: "Chaos Orb", count: { kind: "unknown" } as Count, frameScore: 1, unitPrice: 15 },
    { slot: "117,630", name: null, count: { kind: "unknown" } as Count, frameScore: 1, unitPrice: null },
  ];
  const scan = (tabId: string, at: number, n: number) => ({ tabId, at, slots: slots(n), knownSubtotal: n * 300, priced: 1, unknown: 2 });
  const old = {
    version: 1,
    tabs: [{ id: "t1", name: "C", owner }, { id: "t2", name: "C", owner: { ...owner, profile: "q" } }, { id: "t3", name: "S", owner: { ...owner, mode: "SSF" } }, { id: "t4", name: "O", owner: { ...owner, league: "Other" } }],
    points: [
      { id: "p1", owner, at: 20, complete: true, scans: [scan("t1", 10, 2), scan("t2", 20, 3)], quote: oldQuote },
      { id: "p2", owner, at: 30, complete: false, scans: [], quote: oldQuote },
      { id: "p3", owner, at: 40, complete: false, scans: [scan("t1", 40, 6)], quote: oldQuote },
      { id: "p4", owner: { ...owner, league: "Other" }, at: 50, complete: true, scans: [scan("t4", 50, 9)], quote: null },
    ],
  };
  const raw = JSON.stringify(old);

  it("keeps every tab and reading of a league, whatever its profile, and the old entry as it was", () => {
    const s = storage({ [OLD_KEY]: raw });
    const a = loadArchive(s);
    expect(s.map.get(OLD_KEY)).toBe(raw);
    expect(JSON.parse(s.map.get(STORAGE_KEY)!)).toEqual(a);
    expect(tabsOf(a, "Standard").map((t) => t.name)).toEqual(["C", "C", "S (SSF)"]);
    // The unfinished survey counts too, with the latest reading of the tab it hadn't read.
    expect(series(a, "Standard").map((p) => [p.at, p.value])).toEqual([[20, 5], [40, 9]]);
    expect(totalOf(a.points[0]!)).toEqual({ divine: 5, unreadable: 2, unpriced: 0 });
    expect(Object.keys(a.points[0]!.readings.t1!.counts)).toEqual(["Divine Orb", "Chaos Orb"]);
    expect(pointsOf(a, "Other")).toHaveLength(1);
    expect(a.points.map((p) => p.tabId)).toEqual(["t2", "t1", "t4"]);
  });
  it("gives the same value as the old subtotal at the archived rate", () => {
    const a = loadArchive(storage({ [OLD_KEY]: raw }));
    expect(totalOf(a.points[0]!).divine).toBe((2 * 300 + 3 * 300) / (600 / 2));
  });
  it("runs once: later changes, a removed tab included, aren't undone", () => {
    const s = storage({ [OLD_KEY]: raw });
    saveArchive(s, removeTab(loadArchive(s), "t1"));
    expect(loadArchive(s).tabs.map((t) => t.id)).toEqual(["t2", "t3", "t4"]);
  });
  it("leaves a damaged old archive alone", () => {
    const s = storage({ [OLD_KEY]: '{"version":1,"tabs":[],"points":[{}]}' });
    expect(() => loadArchive(s)).toThrow(/damaged/);
    expect(s.map.has(STORAGE_KEY)).toBe(false);
  });
  it("deletes both only when everything is deleted", () => {
    const s = storage({ [OLD_KEY]: raw });
    loadArchive(s);
    expect(deleteAll(s)).toEqual(emptyArchive());
    expect(loadArchive(s)).toEqual(emptyArchive());
  });
});
