// Crafts and trades saved by the user: what goes in the file, and how it is read back. The app keeps
// them in saved.json (src-tauri/src/saved.rs). Reading never trusts the file: it may be damaged, or
// from a version of LazyPoe2, the game or the trade site that had other methods and filters. What
// can still be used opens, and each thing left out or changed is said.

import { craftContext, craftMethods, type CraftMethod } from "./craft-catalogue";
import type { CraftLog, CraftSession, CraftState, CraftStep } from "./craft-simulation";
import type { ParsedItem, ParsedMod } from "./parser";
import type { ModData } from "./possible-mods";
import type { UtilityAssumptions } from "./utility-crafting";
import {
  emptyExchange, emptySearch, exchangeName, findNames, GROUP_TYPES, SECTIONS, sortChoices, STATUSES, statText, TRADE_DATA,
  type AdvancedSearch, type ExchangeSearch, type FilterValue, type StatGroup, type StatRow,
} from "./advanced-trade";

/** Marks a text the view translates with t(), for the translation tests. */
const say = (text: string) => text;

/** Format of an entry's `data`. */
export const SAVED_VERSION = 1;
export type SavedKind = "craft" | "trade";

/** What the list shows of an entry, without opening it. */
export interface SavedAbout {
  /** The item, or what is searched. */
  label: string;
  /** A craft: its steps, and all they use, priced again with the current prices. */
  steps?: number;
  materials?: { name: string; count: number }[];
}
export interface SavedEntry {
  id: string;
  kind: SavedKind;
  name: string;
  /** When it was saved, in ms. */
  saved: number;
  version: number;
  about: SavedAbout;
  data?: unknown;
}
/** Something said when an entry opens: a text for t(), and its values. */
export interface Problem {
  text: string;
  vars?: Record<string, string | number>;
}

/** The step being prepared when the craft was saved. */
export interface CraftDraft {
  method: string | null;
  omens: string[];
  /** Modifiers marked on the item, by place. */
  marks: number[];
}
export interface TradeForm {
  tab: "items" | "exchange";
  search: AdvancedSearch;
  exchange: ExchangeSearch;
  /** The league chosen in the form; "": the one of the options, whichever it is when loaded. */
  league: string;
}

// --- Reading what may be anything --------------------------------------------------------------
type Raw = Record<string, any>;
const isRaw = (x: unknown): x is Raw => typeof x === "object" && x !== null && !Array.isArray(x);
const raw = (x: unknown): Raw => (isRaw(x) ? x : {});
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const isText = (x: unknown): x is string => typeof x === "string";
const isNumber = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const texts = (x: unknown): string[] => list(x).filter(isText);
/** The fields of `x` that are what they should be; the others are left out. */
const only = (x: Raw, keys: string[], ok: (v: unknown) => boolean): Raw => Object.fromEntries(keys.filter((k) => ok(x[k])).map((k) => [k, x[k]]));
const isBoolean = (x: unknown) => typeof x === "boolean";

/** Said once, before anything else. */
const newer = (version: unknown): Problem[] =>
  isNumber(version) && version > SAVED_VERSION ? [{ text: say("Saved by a newer LazyPoe2: what this version doesn't know is left out.") }] : [];

/** The list's row of an entry: a damaged one keeps its name, so it can be told and deleted. */
export function readEntry(x: unknown): SavedEntry | undefined {
  const e = raw(x);
  if (!isText(e.id) || !isText(e.name) || (e.kind !== "craft" && e.kind !== "trade")) return undefined;
  const about = raw(e.about);
  return {
    id: e.id, kind: e.kind, name: e.name, saved: isNumber(e.saved) ? e.saved : 0, version: isNumber(e.version) ? e.version : SAVED_VERSION,
    about: { label: isText(about.label) ? about.label : "", ...(isNumber(about.steps) ? { steps: about.steps } : {}), ...(Array.isArray(about.materials) ? { materials: readMaterials(about.materials) } : {}) },
    ...("data" in e ? { data: e.data } : {}),
  };
}

// --- Crafts ------------------------------------------------------------------------------------

export const itemLabel = (item: ParsedItem) => [item.name, item.baseLabel ?? item.baseType].filter(Boolean).join(", ");

/** A craft as saved: the item, every step with the item after it, and the step being prepared. */
export function packCraft(session: CraftSession, draft: CraftDraft): unknown {
  return JSON.parse(JSON.stringify({
    start: session.start,
    // The method by its name: what it does is read again from LazyPoe2's own data.
    steps: session.steps.map((s) => ({ ...s, method: s.method.name })),
    draft,
  }));
}
export const aboutCraft = (session: CraftSession): SavedAbout => ({
  label: itemLabel(session.start.item), steps: session.steps.length, materials: totalMaterials(session.steps),
});
function totalMaterials(steps: CraftStep[]) {
  const counts = new Map<string, number>();
  for (const m of steps.flatMap((s) => s.materials)) counts.set(m.name, (counts.get(m.name) ?? 0) + m.count);
  return [...counts].map(([name, count]) => ({ name, count }));
}
/** The method used the most, the first of them when several are; none yet: "". */
export function mainMethod(session: CraftSession): string {
  const uses = (name: string) => session.steps.filter((s) => s.method.name === name).length;
  return session.steps.map((s) => s.method.name).reduce((best, name) => (uses(name) > uses(best) ? name : best), session.steps[0]?.method.name ?? "");
}

const readMaterials = (x: unknown) => list(x).map(raw).filter((m) => isText(m.name) && isNumber(m.count)).map((m) => ({ name: m.name as string, count: m.count as number }));

const MOD_KINDS = ["prefix", "suffix", "implicit", "unique", "other"];
function readMod(x: unknown): ParsedMod | undefined {
  const m = raw(x);
  const lines = texts(m.lines);
  if (!MOD_KINDS.includes(m.kind) || !lines.length) return undefined;
  return { ...only(m, ["qualifier", "name", "family", "change", "canonicalId", "nameLabel"], isText), ...only(m, ["tier"], isNumber), kind: m.kind, tags: texts(m.tags), lines };
}
/** The item, when what makes it one is there; `lost`: modifiers that can't be read. */
function readItem(x: unknown): { item: ParsedItem; lost: number } | undefined {
  const i = raw(x);
  if (!isText(i.itemClass) || !isText(i.rarity) || !isText(i.baseType)) return undefined;
  const mods = list(i.mods).map(readMod);
  const gem = raw(i.gem);
  const skillLevels = list(i.grantedSkillLevels).map(raw).filter((s) => isText(s.name) && isNumber(s.level));
  const item = {
    ...only(i, ["language"], (v) => v === "en" || v === "fr" || v === "es" || v === "zh-TW"),
    // zh-TW: how the item was identified. Read again from data, never trusted: the modifiers are re-verified.
    ...only(i, ["zhTwSource"], (v) => v === "poe2db" || v === "ee2"),
    ...only(i, ["itemClassLabel", "baseLabel", "name", "qualityType"], isText),
    ...only(i, ["itemLevel", "requiredLevel", "quality", "augmentSockets", "unidentifiedTier", "stackSize"], isNumber),
    ...only(i, ["sanctified", "mirrored"], isBoolean),
    ...only(i, ["grantedSkills", "allocations", "properties", "footer"], (v) => Array.isArray(v) && v.every(isText)),
    ...(gem.kind === "skill" || gem.kind === "support" ? { gem } : {}),
    ...(skillLevels.length ? { grantedSkillLevels: skillLevels } : {}),
    ...only(i, ["weapon", "defences"], isRaw),
    itemClass: i.itemClass, rarity: i.rarity, baseType: i.baseType,
    corrupted: i.corrupted === true, unidentified: i.unidentified === true, isAdvancedCopy: i.isAdvancedCopy === true,
    runes: texts(i.runes), enchants: texts(i.enchants), mods: mods.filter((m): m is ParsedMod => !!m),
  } as ParsedItem;
  return { item, lost: mods.filter((m) => !m).length };
}

/** Opens a saved craft; undefined when no item can be read from it. */
export function openCraft(data: unknown, version: unknown, modData: ModData): { session: CraftSession; draft: CraftDraft; problems: Problem[] } | undefined {
  const source = raw(data);
  const problems = newer(version);
  let lost = 0;
  function readState(x: unknown): CraftState | undefined {
    const s = raw(x);
    const read = readItem(s.item);
    if (!read) return undefined;
    try {
      // The view works out every method from the item: one it can't work with isn't opened.
      craftContext(read.item, modData, []);
    } catch {
      return undefined;
    }
    lost += read.lost;
    const given = raw(s.assumptions);
    return {
      item: read.item,
      assumptions: { ...only(given, ["socketLimit", "emptySockets"], isNumber), ...only(given, ["augmentRestrictionsChecked", "benchUnlocked"], isBoolean) } as UtilityAssumptions,
      notes: texts(s.notes),
      ...(isText(s.stopped) ? { stopped: s.stopped } : {}),
    };
  }

  const known = new Map(craftMethods(modData).map((m) => [m.name, m]));
  const unknown = new Set<string>();
  const saved = list(source.steps).map(raw);
  let start = readState(source.start);
  let from = 0;
  if (!start) {
    // The item of the first step that can be read takes the place of the copied one.
    for (; from < saved.length && !start; from++) start = readState(saved[from]!.state);
    if (!start) return undefined;
    problems.push({ text: say("The starting item can't be read: this craft opens on the item after step {n}.") , vars: { n: from } });
  }
  const steps: CraftStep[] = [];
  for (let i = from; i < saved.length; i++) {
    const s = saved[i]!;
    const state = readState(s.state);
    if (!state || !isText(s.method)) {
      problems.push({ text: say("Step {n} can't be read: this craft stops before it."), vars: { n: i + 1 } });
      break;
    }
    const omens = texts(s.omens);
    for (const name of [s.method, ...omens]) if (!known.has(name)) unknown.add(name);
    const gone: CraftMethod = { name: s.method, family: "removed", engine: { by: "none", why: "" }, effect: "" };
    const log = list(s.log).map(raw).filter((l) => isText(l.text)).map((l) => ({ ...only(l, ["mod", "side"], isText), ...(isRaw(l.vars) ? { vars: l.vars } : {}), text: l.text }) as CraftLog);
    steps.push({ method: known.get(s.method) ?? gone, omens, materials: readMaterials(s.materials), log, state });
  }
  if (lost) problems.push({ text: say("{n} modifiers of the item can't be read: they are left out."), vars: { n: lost } });
  if (unknown.size) problems.push({ text: say("No longer among LazyPoe2's methods: {names}. The steps already done with them are kept as saved."), vars: { names: [...unknown].join(", ") } });

  const draft = raw(source.draft);
  const now = steps[steps.length - 1]?.state ?? start;
  // What was prepared belongs to the last step saved.
  const whole = from + steps.length === saved.length;
  const method = whole && isText(draft.method) && known.has(draft.method) ? draft.method : null;
  if (whole && isText(draft.method) && !method) problems.push({ text: say("The method being prepared, {name}, is no longer in LazyPoe2."), vars: { name: draft.method } });
  return {
    session: { start, steps },
    draft: {
      method,
      omens: whole ? texts(draft.omens).filter((o) => known.has(o)) : [],
      marks: method ? list(draft.marks).filter((m): m is number => Number.isInteger(m) && !!now.item.mods[m as number]) : [],
    },
    problems,
  };
}

// --- Trades ------------------------------------------------------------------------------------

const optionText = (section: string, id: string, option: string) =>
  SECTIONS.find((s) => s.id === section)?.filters.find((f) => f.id === id)?.option?.options.find((o) => o.id === option)?.text ?? option;

/** What a search looks for, in a few words of the trade site; "" when it asks for nothing. */
export function tradeLabel(form: TradeForm): string {
  if (form.tab === "exchange") {
    const some = (ids: string[]) => ids.slice(0, 2).map(exchangeName).join(", ") + (ids.length > 2 ? "…" : "");
    return form.exchange.want.length ? [some(form.exchange.have), some(form.exchange.want)].filter(Boolean).join(" → ") : "";
  }
  const { search } = form;
  const category = search.filters.type_filters?.category?.option;
  const rows = search.stats.filter((g) => !g.disabled).flatMap((g) => g.rows.filter((r) => !r.disabled));
  return [
    [search.name, search.type].filter(Boolean).join(", ") || search.term.trim() || (category ? optionText("type_filters", "category", category) : ""),
    rows[0] ? statText(rows[0].id).split("\n")[0]! + (rows.length > 1 ? ", …" : "") : "",
  ].filter(Boolean).join(": ");
}
export const aboutTrade = (form: TradeForm): SavedAbout => ({ label: tradeLabel(form) });

/** A trade as saved; the names of its modifiers and items too, to name them if the site drops them. */
export function packTrade(form: TradeForm): unknown {
  const { tab, search, exchange, league } = form;
  const names = Object.fromEntries([
    ...search.stats.flatMap((g) => g.rows.map((r) => [r.id, statText(r.id)])),
    ...[...exchange.have, ...exchange.want].map((id) => [`exchange.${id}`, exchangeName(id)]),
  ]);
  return JSON.parse(JSON.stringify({ tab, search, exchange, league, names }));
}

const readRange = (x: Raw) => only(x, ["min", "max"], isNumber) as { min?: number; max?: number };
const STAT_GROUPS = new Set(TRADE_DATA.statGroups.map((g) => g.id));
const knownStat = (id: string) => STAT_GROUPS.has(id.slice(0, id.indexOf("."))) && statText(id) !== id;
const knownExchange = (id: string) => TRADE_DATA.exchange.some((g) => g.entries.some((e) => e[0] === id));

/** Opens a saved trade; undefined when it holds no search at all. `status`: the listing type of the options. */
export function openTrade(data: unknown, version: unknown, status: string): { form: TradeForm; problems: Problem[] } | undefined {
  const source = raw(data);
  if (!isRaw(source.search) && !isRaw(source.exchange)) return undefined;
  const problems = newer(version);
  const names = raw(source.names);
  const nameOf = (id: string, key = id) => (isText(names[key]) ? (names[key] as string).split("\n")[0]! : id);
  const readStatus = (x: unknown) => {
    if (STATUSES.some((s) => s.id === x)) return x as string;
    if (x !== undefined) problems.push({ text: say("Its listing type is no longer on the trade site: the one of your options is used.") });
    return status;
  };

  const search = emptySearch(status);
  if (isRaw(source.search)) {
    const s = source.search;
    Object.assign(search, only(s, ["term", "name", "type", "disc"], isText));
    search.status = readStatus(s.status);
    if ((search.name || search.type) && !findNames(`${search.name} ${search.type}`, Infinity).found.some((n) => (!search.name || n.name === search.name) && (!search.type || n.type === search.type)))
      problems.push({ text: say("{name} is no longer in the trade site's item names: the search may be refused or find nothing."), vars: { name: [search.name, search.type].filter(Boolean).join(" ") } });
    const gone: string[] = [];
    for (const [sectionId, values] of Object.entries(raw(s.filters))) {
      const section = SECTIONS.find((g) => g.id === sectionId);
      for (const [id, x] of Object.entries(raw(values))) {
        const def = section?.filters.find((f) => f.id === id);
        const v = raw(x);
        const value: FilterValue = {
          ...(def?.minMax ? readRange(v) : {}),
          ...(def?.option?.options.some((o) => o.id !== null && o.id === v.option) ? { option: v.option } : {}),
          ...(def?.input && isText(v.input) && v.input ? { input: v.input } : {}),
        };
        if (Object.keys(v).some((k) => !(k in value) && v[k] !== "")) gone.push([def?.text ?? id, isText(v.option) && v.option !== value.option ? v.option : ""].filter(Boolean).join(" "));
        if (Object.keys(value).length) (search.filters[sectionId] ??= {})[id] = value;
      }
    }
    if (gone.length) problems.push({ text: say("Filters no longer on the trade site, or that can't be read, are left out: {names}."), vars: { names: gone.join(", ") } });
    search.off = texts(s.off).filter((id) => SECTIONS.some((g) => g.id === id));

    const goneStats: string[] = [];
    let lost = 0;
    if (Array.isArray(s.stats)) {
      search.stats = s.stats.flatMap((x: unknown): StatGroup[] => {
        const g = raw(x);
        if (!GROUP_TYPES.some((k) => k.id === g.type)) { lost++; return []; }
        const rows = list(g.rows).flatMap((y): StatRow[] => {
          const r = raw(y);
          if (!isText(r.id) || !r.id) { lost++; return []; }
          const known = knownStat(r.id);
          if (!known) goneStats.push(nameOf(r.id));
          // Kept, switched off: the site refuses a whole search for one modifier it doesn't know.
          return [{ id: r.id, ...readRange(r), ...(isNumber(r.weight) ? { weight: r.weight } : {}), ...(r.disabled === true || !known ? { disabled: true } : {}) }];
        });
        return [{ type: g.type, ...readRange(g), ...(g.disabled === true ? { disabled: true } : {}), rows }];
      });
    }
    if (goneStats.length) problems.push({ text: say("No longer among the trade site's modifiers, so switched off: {names}."), vars: { names: goneStats.join(", ") } });
    if (lost) problems.push({ text: say("{n} modifiers or groups can't be read: they are left out."), vars: { n: lost } });

    const sort = raw(s.sort);
    if (isText(sort.key) && sortChoices(search).some((c) => c.key === sort.key)) search.sort = { key: sort.key, dir: sort.dir === "desc" ? "desc" : "asc" };
    else if (sort.key !== undefined) problems.push({ text: say("Its sort order can no longer be used: sorted by price.") });
  }

  const exchange = emptyExchange(status);
  if (isRaw(source.exchange)) {
    const x = source.exchange;
    const goneItems = new Set<string>();
    const ids = (from: unknown) => texts(from).filter((id) => knownExchange(id) || !goneItems.add(nameOf(id, `exchange.${id}`)));
    Object.assign(exchange, { status: readStatus(x.status), have: ids(x.have), want: ids(x.want) }, only(x, ["minimum"], isNumber), only(x, ["fulfillable", "collapse"], isBoolean), only(x, ["account"], isText));
    if (goneItems.size) problems.push({ text: say("No longer on the bulk exchange, left out: {names}."), vars: { names: [...goneItems].join(", ") } });
  }
  // The same thing said for both tabs is said once.
  const once = problems.filter((p, i) => problems.findIndex((q) => JSON.stringify(q) === JSON.stringify(p)) === i);
  return { form: { tab: source.tab === "exchange" ? "exchange" : "items", search, exchange, league: isText(source.league) ? source.league : "" }, problems: once };
}
