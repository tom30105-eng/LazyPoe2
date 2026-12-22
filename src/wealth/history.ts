// Wealth history, kept on this PC only. One point per Refresh: the tab just read, the latest
// reading of every other tab of the league, and the prices of that moment (never recomputed).
import type { Count } from "./count";
import type { ReadSlot } from "./reader";
import type { PlayedMark } from "./played";
import { migrateV1 } from "./migrate";

export interface Tab { id: string; name: string; league: string }
export interface Quote { league: string; fetchedAt: number; values: Record<string, number>; units: Partial<Record<"exalted" | "divine" | "chaos", number>> }
/** Counters by currency name. */
export interface Reading { at: number; counts: Record<string, Count> }
export interface Point {
  id: string;
  league: string;
  at: number;
  /** The tab read by this Refresh (null once that tab was removed). */
  tabId: string | null;
  readings: Record<string, Reading>;
  /** Prices in the league's primary currency, as they were; null: none were available. */
  quote: Omit<Quote, "league"> | null;
  played: PlayedMark | null;
}
export interface Archive { version: 2; tabs: Tab[]; points: Point[] }
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const STORAGE_KEY = "lazypoe2-wealth-v2";
/** The first format: left untouched after the migration, as the copy of the old data. */
export const OLD_KEY = "lazypoe2-wealth-v1";
/** Points kept in each league: the oldest ones of that league go first. */
export const RETENTION = 200;

export const latest = <T>(list: T[]): T | undefined => list[list.length - 1];
export const emptyArchive = (): Archive => ({ version: 2, tabs: [], points: [] });
export const sameLeague = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const tabsOf = (archive: Archive, league: string) => archive.tabs.filter((t) => sameLeague(t.league, league));
export const pointsOf = (archive: Archive, league: string) => archive.points.filter((p) => sameLeague(p.league, league));

/** The quantity counted: an abbreviated counter ("21.6K") counts for its lower bound; null: unknown. */
export const quantity = (count: Count | undefined): number | null =>
  count?.kind === "exact" ? count.value : count?.kind === "approximate" ? count.lower : null;

const positive = (n: number | undefined): n is number => n !== undefined && Number.isFinite(n) && n > 0;

/** The price of one, in a unit, at the point's own rates; null: no price. */
export function unitPrice(point: Point, name: string, unit: "exalted" | "divine"): number | null {
  const price = point.quote?.values[name], rate = point.quote?.units[unit];
  return positive(price) && positive(rate) ? price / rate : null;
}

/** What a counter is worth in divines at the point's rates; null: unreadable, or no price. */
export function slotValue(point: Point, tabId: string, name: string): number | null {
  const n = quantity(point.readings[tabId]?.counts[name]);
  if (n === null) return null;
  if (n === 0) return 0;
  const each = unitPrice(point, name, "divine");
  return each === null ? null : n * each;
}

export interface Total { divine: number | null; unreadable: number; unpriced: number }
/** One tab of the point, or all of them. `divine` is null when the point has no divine rate. */
export function totalOf(point: Point, tabId?: string): Total {
  const total: Total = { divine: positive(point.quote?.units.divine) ? 0 : null, unreadable: 0, unpriced: 0 };
  for (const id of tabId ? [tabId] : Object.keys(point.readings)) {
    for (const [name, count] of Object.entries(point.readings[id]?.counts ?? {})) {
      const value = slotValue(point, id, name);
      if (count.kind === "unknown") total.unreadable++;
      else if (value === null) total.unpriced++;
      else if (total.divine !== null) total.divine += value;
    }
  }
  return total;
}

/** The league's curve, in divines at each point's archived rates (points without a rate are left out). */
export const series = (archive: Archive, league: string) =>
  pointsOf(archive, league).flatMap((p) => {
    const { divine } = totalOf(p);
    return divine === null ? [] : [{ id: p.id, at: p.at, value: divine }];
  });

export function addTab(archive: Archive, name: string, league: string): { archive: Archive; id: string } {
  const clean = name.trim();
  if (!clean) throw new Error("Give the tab a name.");
  if (tabsOf(archive, league).some((t) => sameLeague(t.name, clean))) throw new Error("A tab already has this name.");
  const id = crypto.randomUUID();
  return { id, archive: { ...archive, tabs: [...archive.tabs, { id, name: clean, league }] } };
}

/** Removes the tab and all it read. Points that held nothing else go with it. */
export function removeTab(archive: Archive, tabId: string): Archive {
  return {
    ...archive,
    tabs: archive.tabs.filter((t) => t.id !== tabId),
    points: archive.points.flatMap((p) => {
      if (!(tabId in p.readings)) return [p];
      const { [tabId]: _removed, ...readings } = p.readings;
      return Object.keys(readings).length ? [{ ...p, readings, tabId: p.tabId === tabId ? null : p.tabId }] : [];
    }),
  };
}

/** Adds the reading of one tab; the league's other tabs keep their latest one. */
export function addReading(archive: Archive, tabId: string, rows: ReadSlot[], quote: Quote, at: number, played: PlayedMark | null): Archive {
  const tab = archive.tabs.find((t) => t.id === tabId);
  if (!tab) throw new Error("Choose the tab open in the game.");
  if (!sameLeague(tab.league, quote.league)) throw new Error("These prices are for another league.");
  const known = new Set(tabsOf(archive, tab.league).map((t) => t.id));
  const before: Record<string, Reading> = latest(pointsOf(archive, tab.league))?.readings ?? {};
  const counts = Object.fromEntries(rows.flatMap((r) => (r.name ? [[r.name, r.count] as const] : [])));
  const readings = { ...Object.fromEntries(Object.entries(before).filter(([id]) => known.has(id))), [tabId]: { at, counts } };
  const names = new Set(Object.values(readings).flatMap((r) => Object.keys(r.counts)));
  const point: Point = {
    id: crypto.randomUUID(), league: tab.league, at, tabId, readings, played,
    quote: { fetchedAt: quote.fetchedAt, units: quote.units, values: Object.fromEntries(Object.entries(quote.values).filter(([n]) => names.has(n))) },
  };
  // A deep copy: later price refreshes never change a saved point.
  const next = { ...archive, points: [...archive.points, JSON.parse(JSON.stringify(point)) as Point] };
  const dropped = new Set(pointsOf(next, tab.league).slice(0, -RETENTION));
  return { ...next, points: next.points.filter((p) => !dropped.has(p)) };
}

const isCount = (c: Count | null) => !!c && (c.kind === "unknown" || (c.kind === "exact" && Number.isFinite(c.value)) ||
  (c.kind === "approximate" && Number.isFinite(c.lower) && Number.isFinite(c.upperExclusive)));
const isArchive = (a: Archive | null): a is Archive =>
  a?.version === 2 && Array.isArray(a.tabs) && Array.isArray(a.points) &&
  a.tabs.every((t) => t && [t.id, t.name, t.league].every((v) => typeof v === "string")) &&
  a.points.every((p) => p && typeof p.id === "string" && typeof p.league === "string" && Number.isFinite(p.at) && !!p.readings &&
    (p.quote === null || (!!p.quote?.values && !!p.quote.units)) &&
    Object.values(p.readings).every((r) => r && Number.isFinite(r.at) && !!r.counts && Object.values(r.counts).every(isCount)));

/** Reads the archive. The first time, the old format is converted; its own entry is never written to. */
export function loadArchive(storage: Pick<Store, "getItem" | "setItem">): Archive {
  const raw = storage.getItem(STORAGE_KEY);
  const old = raw === null ? storage.getItem(OLD_KEY) : null;
  if (raw === null && old === null) return emptyArchive();
  let archive: Archive | null = null;
  try {
    archive = raw !== null ? (JSON.parse(raw) as Archive) : migrateV1(JSON.parse(old!));
  } catch {
    // Reported below.
  }
  if (!isArchive(archive)) throw new Error("The saved Wealth data is damaged. Export it, then delete it to start again.");
  if (raw === null) saveArchive(storage, archive);
  return archive;
}

export function saveArchive(storage: Pick<Store, "setItem">, archive: Archive) {
  storage.setItem(STORAGE_KEY, JSON.stringify(archive));
}

/** Everything, the old format's copy included (otherwise it would come back at the next start). */
export function deleteAll(storage: Store): Archive {
  storage.removeItem(STORAGE_KEY);
  storage.removeItem(OLD_KEY);
  return emptyArchive();
}
