// Advanced Crafting: one step after another on a copy of the item, kept in LazyPoe2 only. Nothing
// is sent to the game. The user says what each random result was: no result, value or chance is
// invented, and a method whose results aren't known stops the chain and says so.

import type { CraftContext, CraftMethod, MethodStatus, ModSide, SimulatedMod } from "./craft-catalogue";
import { anvilRecipes, craftContext, familiesClash, methodOmens, modFamilies } from "./craft-catalogue";
import { applyCurrency, filterByLevel, type CurrencyOutcome } from "./currency";
import { emotionMaterials, instilledLimit, instilledLine, instilledOn, type InstilPassive } from "./instilling";
import { isDesecrated, maxAffixes, type ParsedItem } from "./parser";
import { currentModTiers, type AffixKind, type ModFamily, type ModTier } from "./possible-mods";
import { maximumQuality, utilityData, type UtilityAssumptions } from "./utility-crafting";

/** Marks the texts shown through t(): i18n-sources.test.ts reads them. */
const say = (text: string) => text;

export interface CraftState {
  item: ParsedItem;
  /** Entered by the user, never read from the game. */
  assumptions: UtilityAssumptions;
  /** What the simulated item no longer says exactly. */
  notes: string[];
  /** Why no further step can be simulated. */
  stopped?: string;
}

/** One line of a step's result: a text for t(), and its values. */
export interface CraftLog {
  text: string;
  mod?: string;
  vars?: Record<string, string | number>;
  /** Side of a guaranteed modifier, shown before it is applied. */
  side?: ModSide;
}

export interface CraftStep {
  method: CraftMethod;
  omens: string[];
  materials: { name: string; count: number }[];
  log: CraftLog[];
  /** The item after it. */
  state: CraftState;
}

export interface CraftSession {
  start: CraftState;
  steps: CraftStep[];
}
/** The steps of each item, kept while the overlay shows it (to the price check and back). */
export const craftSessions = new WeakMap<ParsedItem, CraftSession>();
export const newSession = (item: ParsedItem): CraftSession => ({ start: { item, assumptions: {}, notes: [] }, steps: [] });
export const currentState = (session: CraftSession): CraftState => session.steps[session.steps.length - 1]?.state ?? session.start;

/** What the user has to say next about the step being simulated. */
export type CraftStage =
  /** Modifiers to mark on the item itself: every prefix and suffix, `blocked` saying why one can't be. */
  | { type: "mods"; title: string; mark: string; removes: boolean; random: boolean; options: { index: number; blocked?: string }[]; chance?: number; multiple?: boolean; removal?: { text: string; vars?: Record<string, number> }; next: (indexes: number[]) => CraftStage }
  | { type: "family"; title: string; vars?: Record<string, number>; prefixes: ModFamily[]; suffixes: ModFamily[]; weighted: boolean; next: (family: ModFamily, tier: ModTier) => CraftStage }
  | { type: "text"; title: string; options: { text: string; mod?: boolean; side?: ModSide }[]; next: (index: number) => CraftStage }
  /** A passive skill to instil, chosen by name or by its emotions. */
  | { type: "instil"; next: (passive: InstilPassive) => CraftStage }
  | { type: "number"; title: string; min: number; max: number; mayCorrupt?: boolean; next: (value: number, corrupted: boolean) => CraftStage }
  | { type: "confirm"; log?: CraftLog[]; next: () => CraftStage }
  | { type: "blocked"; reason: string }
  | { type: "done"; state: CraftState; log: CraftLog[]; materials: CraftStep["materials"] };

const isAffix = (m: SimulatedMod): m is SimulatedMod & { kind: AffixKind } => m.kind === "prefix" || m.kind === "suffix";
const textOf = (mod: SimulatedMod) => mod.lines.join(" / ");
const without = (item: ParsedItem, indexes: number[]): ParsedItem => ({ ...item, mods: item.mods.filter((_, i) => !indexes.includes(i)) });
const ADDED_MOD = say("Added");
/** A modifier a step changes: one the simulation added stays "Added". */
const changed = (mod: SimulatedMod, change: string, more: Partial<SimulatedMod>): SimulatedMod => ({ ...mod, ...more, change: mod.change === ADDED_MOD ? ADDED_MOD : change });
function withFamily(item: ParsedItem, family: ModFamily, tier: ModTier, qualifier?: string): ParsedItem {
  const mod: SimulatedMod = { kind: family.kind as AffixKind, name: tier.name || undefined, tier: tier.tier, qualifier, tags: [], lines: tier.text.split("\n"), family: family.type, change: ADDED_MOD };
  return { ...item, mods: [...item.mods, mod] };
}
/** Free slots of a Rare or Magic item, per side. */
const room = (item: ParsedItem, kind: AffixKind) => maxAffixes(item) - item.mods.filter((m) => m.kind === kind).length;

/** "+36(33-41) to maximum Life" → "+(33-41) to maximum Life": the value is rolled again. */
export const unrolled = (line: string) => line.replace(/-?\d+(?:\.\d+)?\((-?\d+(?:\.\d+)?--?\d+(?:\.\d+)?)\)/g, "($1)");

const TO_REMOVE = say("To be removed");
/** Said before and after: a deduction, not a rule read somewhere. */
export const INSTIL_REPLACES = say("Deduced, not confirmed: an item has one instilled passive skill unless it says it can have more, so the new one takes the place of the old one here. LazyPoe2 found no official text stating it.");
const UNKNOWN_RESULT = say("LazyPoe2 doesn't know every possible result of this method, so the simulated item can't continue from it.");
const ASSUMPTIONS = say("This depends on something the copied item doesn't say. Fill in the assumptions under the method to simulate it.");

/** The materials of one use, with the omens it consumes. */
function used(method: CraftMethod, status: MethodStatus, ctx: CraftContext, count = 1): CraftStep["materials"] {
  const base = status.preview?.materials ?? (count > 0 ? [{ name: method.name, count }] : []);
  return [...base, ...activeOmens(method, ctx).map((name) => ({ name, count: 1 }))];
}
/** The active omens that change this method. */
export function activeOmens(method: CraftMethod, ctx: CraftContext): string[] {
  return methodOmens(method, ctx.itemClass).map((o) => o.name).filter((name) => ctx.currency.omens?.includes(name));
}

/** Starts simulating a method on the item: the first thing the user has to choose. */
export function startCraft(method: CraftMethod, status: MethodStatus, ctx: CraftContext, state: CraftState): CraftStage {
  const blocked = (reason: string): CraftStage => ({ type: "blocked", reason });
  if (state.stopped) return blocked(state.stopped);
  if (status.state === "no" || status.state === "info") return blocked(status.reason ?? UNKNOWN_RESULT);
  const { data } = ctx;
  const start = ctx.item;
  const done = (item: ParsedItem, log: CraftLog[], more: Partial<CraftState> & { count?: number } = {}): CraftStage => {
    const { count, ...changes } = more;
    return { type: "done", state: { ...state, ...changes, item }, log, materials: used(method, status, ctx, count) };
  };
  const again = (item: ParsedItem) => craftContext(item, data, ctx.currency.omens, state.assumptions);
  const removed = (item: ParsedItem, index: number): CraftLog => ({ text: say("Removed: {mod}"), mod: textOf(item.mods[index]) });
  const added = (tier: ModTier): CraftLog => ({ text: say("Added: {mod}"), mod: tier.text.split("\n").join(" / ") });

  if (method.engine.by === "instilling") return startInstilling();
  if (method.engine.by === "utility" || method.engine.by === "runeforging") return startUtility();
  if (ctx.unsure) return blocked(ctx.unsure);
  const outcome = status.outcome;
  if (!outcome) return blocked(UNKNOWN_RESULT);
  if (method.engine.by === "guaranteed") return startGuaranteed(method.engine.essence);
  if (method.engine.by !== "currency") return blocked(UNKNOWN_RESULT);
  const { currency, grade } = method.engine;

  /** One random modifier on a side with room, of the level the currency needs. */
  function addRandom(item: ParsedItem, minLevel: number, title: string, next: (item: ParsedItem, tier: ModTier) => CraftStage, more: { vars?: Record<string, number>; only?: AffixKind; qualifier?: string; weighted?: boolean } = {}): CraftStage {
    const possible = again(item).possible;
    const side = (kind: AffixKind, families: ModFamily[] | undefined) => (more.only && more.only !== kind) || room(item, kind) <= 0 ? [] : filterByLevel(families ?? [], minLevel);
    return familyStage(title, side("prefix", possible?.prefixes), side("suffix", possible?.suffixes), (family, tier) => next(withFamily(item, family, tier, more.qualifier), tier), more);
  }
  function familyStage(title: string, prefixes: ModFamily[] | null, suffixes: ModFamily[] | null, next: (family: ModFamily, tier: ModTier) => CraftStage, more: { vars?: Record<string, number>; weighted?: boolean } = {}): CraftStage {
    if (!prefixes?.length && !suffixes?.length) return blocked(say("No modifier in LazyPoe2's data can be added here."));
    return { type: "family", title, vars: more.vars, prefixes: prefixes ?? [], suffixes: suffixes ?? [], weighted: more.weighted ?? true, next };
  }
  /** Why a prefix or suffix the engine leaves out can't be marked. */
  function refusal(index: number): string {
    const mod = start.mods[index];
    const omens = activeOmens(method, ctx);
    if (mod.qualifier?.includes("Fractured")) return say("Fractured: it can't be changed.");
    if (method.engine.by === "currency" && method.engine.currency === "fracture") return say("A Desecrated modifier can't be fractured.");
    if (method.engine.by === "currency" && method.engine.grade === "bloodmark") return say("Only a suffix can take a Bloodmark.");
    if (omens.includes("Omen of Light") && !isDesecrated(mod)) return say("The active omen only removes a Desecrated modifier.");
    if (mod.kind !== "prefix" && omens.some((o) => o.includes("Sinistral"))) return say("The active omen only removes a prefix.");
    if (mod.kind !== "suffix" && omens.some((o) => o.includes("Dextral"))) return say("The active omen only removes a suffix.");
    if (omens.includes("Omen of Whittling")) return say("The active omen removes the lowest level modifier.");
    return say("This method can't change this modifier.");
  }
  /** Nothing goes on without its marks: only the modifiers `open` gives, one of them unless `multiple`. */
  function markStage(open: { index: number; blocked?: string }[], o: { title: string; mark: string; removes: boolean; random?: boolean; chance?: number; multiple?: boolean }, next: (indexes: number[]) => CraftStage): CraftStage {
    const free = open.filter((x) => !x.blocked).map((x) => x.index);
    if (!free.length) return blocked(open[0]?.blocked ?? UNKNOWN_RESULT);
    const options = start.mods.flatMap((m, index) => (isAffix(m) ? [open.find((x) => x.index === index) ?? { index, blocked: refusal(index) }] : []));
    return {
      type: "mods", title: o.title, mark: o.mark, removes: o.removes, multiple: o.multiple, options,
      random: !!o.random && free.length > 1,
      chance: free.length === open.length ? o.chance : undefined,
      // The engine counts every modifier it can remove: not true once some leave no valid result.
      removal: !o.removes || free.length === open.length ? undefined
        : free.length === 1 ? { text: say("Removes the modifier outlined on the item: removing another one leaves no valid result.") }
        : { text: say("Removes one of the {n} modifiers outlined on the item: removing another one leaves no valid result. The chances in this case aren't established, so none is shown."), vars: { n: free.length } },
      next: (indexes) => {
        const marks = [...new Set(indexes)].sort((a, b) => a - b);
        if (!marks.length || (!o.multiple && marks.length > 1) || marks.some((i) => !free.includes(i))) return blocked(say("Mark the modifier on the item first."));
        return o.removes ? inPlace(next(marks), marks) : next(marks);
      },
    };
  }
  /** The new modifiers, added last, take the place of the marked ones. */
  function inPlace(stage: CraftStage, marks: number[]): CraftStage {
    if (stage.type === "family") return { ...stage, next: (family: ModFamily, tier: ModTier) => inPlace(stage.next(family, tier), marks) };
    if (stage.type !== "done") return stage;
    const { item } = stage.state;
    const fresh = item.mods.slice(start.mods.length - marks.length);
    const mods = start.mods.flatMap((m, i) => (marks.includes(i) ? fresh.splice(0, 1) : [m]));
    return { ...stage, state: { ...stage.state, item: { ...item, mods: [...mods, ...fresh] } } };
  }
  /** One modifier removed, among the ones the engine gives; the ones that leave no valid result can't be marked. */
  function removeOne(o: CurrencyOutcome, next: (item: ParsedItem, index: number) => CraftStage, more: { title?: string; random?: boolean } = {}): CraftStage {
    const open = (o.removable ?? []).map((index) => {
      const after = next(without(start, [index]), index);
      return { index, blocked: after.type === "blocked" ? after.reason : undefined };
    });
    return markStage(open, { title: more.title ?? say("Click the modifier to remove"), mark: TO_REMOVE, removes: true, random: more.random ?? true, chance: o.removeChance }, ([index]) => next(without(start, [index]), index));
  }
  const ADDED = say("Which modifier was added?");
  /** A Magic item's name holds its base's: a Rare one keeps the base alone. */
  function upgraded(rarity: string): ParsedItem {
    // A Normal item's copy has no modifier: the simulated ones all have a known side.
    return { ...start, rarity, ...(start.rarity === "Normal" ? { isAdvancedCopy: true } : {}), ...(start.rarity === "Magic" ? { baseType: ctx.baseName ?? start.baseType, baseLabel: undefined } : {}) };
  }

  switch (currency) {
    case "transmute":
    case "aug":
    case "regal": {
      const item = currency === "transmute" ? upgraded("Magic") : currency === "regal" ? upgraded("Rare") : start;
      return familyStage(ADDED, outcome.prefixes, outcome.suffixes, (family, tier) => done(withFamily(item, family, tier), [added(tier)]));
    }
    case "exalted": {
      const omens = ctx.currency.omens ?? [];
      const quality = omens.includes("Omen of Catalysing Exaltation");
      const base = quality ? { ...start, quality: undefined, qualityType: undefined } : start;
      const log: CraftLog[] = quality && start.quality ? [{ text: say("The catalyst quality is consumed.") }] : [];
      const two = omens.includes("Omen of Greater Exaltation");
      return familyStage(ADDED, outcome.prefixes, outcome.suffixes, (family, tier) => {
        const item = withFamily(base, family, tier);
        const first = [...log, added(tier)];
        if (!two) return done(item, first);
        const next = again(item);
        const second = next.possible && applyCurrency(item, next.possible, "exalted", grade, next.currency);
        if (!second || second.error) return done(item, first);
        return familyStage(say("Which modifier did the omen add as well?"), second.prefixes, second.suffixes, (f, t) => done(withFamily(item, f, t), [...first, added(t)]), { weighted: !quality });
      }, { weighted: !quality });
    }
    case "alch": {
      if (start.mods.some((m) => m.qualifier?.includes("Fractured"))) return blocked(UNKNOWN_RESULT);
      const empty = { ...upgraded("Rare"), mods: start.mods.filter((m) => !isAffix(m)) };
      const add = (item: ParsedItem, n: number, log: CraftLog[]): CraftStage =>
        n > 4 ? done(item, log) : addRandom(item, 0, say("Modifier {n} of 4: which one was added?"), (after, tier) => add(after, n + 1, [...log, added(tier)]), { vars: { n } });
      return add(empty, 1, start.mods.flatMap((m, i) => (isAffix(m) ? [removed(start, i)] : [])));
    }
    case "chaos":
      return removeOne(outcome, (item, index) => addRandom(item, outcome.minLevel, ADDED, (after, tier) => done(after, [removed(start, index), added(tier)])));
    case "annul":
      return removeOne(outcome, (item, index) => done(item, [removed(start, index)]));
    case "fracture":
      return markStage(
        (outcome.fracturable ?? []).map((index) => ({ index })),
        { title: say("Click the modifier that gets fractured"), mark: say("To be fractured"), removes: false, random: true, chance: outcome.fractureChance },
        ([index]) => {
          const mods = start.mods.map((m, i) => (i === index ? changed(m, say("Fractured in a step"), { qualifier: [m.qualifier, "Fractured"].filter(Boolean).join(" ") }) : m));
          return done({ ...start, mods }, [{ text: say("Fractured: {mod}"), mod: textOf(start.mods[index]) }]);
        },
      );
    case "divine": {
      const omens = ctx.currency.omens ?? [];
      const blessed = omens.includes("Omen of the Blessed");
      const sanctified = !blessed && omens.includes("Omen of Sanctification") && start.rarity === "Rare";
      const mods = start.mods.map((m) => {
        const lines = m.lines.map(unrolled);
        // A modifier without a range keeps its value: nothing changed.
        return (blessed && m.kind !== "implicit") || lines.every((line, i) => line === m.lines[i]) ? m : changed(m, say("Rerolled"), { lines });
      });
      const note = say("Rerolled values are shown as their range: the new values can't be known.");
      const more = sanctified ? say("Values after Sanctification aren't modelled: they may not follow the ranges shown.") : undefined;
      return {
        type: "confirm",
        next: () => done({ ...start, mods, sanctified: sanctified || start.sanctified }, [{ text: sanctified ? say("Values rerolled, item Sanctified.") : blessed ? say("Implicit values rerolled.") : say("Values rerolled.") }], {
          notes: [...new Set([...state.notes, note, ...(more ? [more] : [])])],
        }),
      };
    }
    case "vaal": {
      const enchants = (outcome.enchants ?? []).flatMap((f) => f.tiers.map((t) => t.text));
      return {
        type: "text",
        title: say("What did the Vaal Orb do? Its other results aren't in LazyPoe2's data."),
        options: [{ text: say("Corrupted, with no other change") }, ...enchants.map((text) => ({ text, mod: true }))],
        next: (i) =>
          i === 0
            ? done({ ...start, corrupted: true }, [{ text: say("Corrupted, with no other change") }])
            : done({ ...start, corrupted: true, enchants: [...start.enchants, enchants[i - 1]] }, [{ text: say("Corrupted, enchantment added: {mod}"), mod: enchants[i - 1].split("\n").join(" / ") }]),
      };
    }
    case "whetstone":
    case "scrap":
    case "etcher":
    case "bauble":
      return qualityStage((start.quality ?? 0) + 1, 20);
    case "desecrate": {
      if (ctx.currency.omens?.includes("Omen of Putrefaction")) return blocked(say("Omen of Putrefaction: how many Unrevealed modifiers it leaves isn't known, so the simulated item can't continue from it."));
      const REVEALED = say("Which modifier did you pick at the Well of Souls?");
      const hidden = start.mods.findIndex(isDesecrated);
      if (hidden >= 0) {
        const item = without(start, [hidden]);
        // Revealing uses no bone.
        return familyStage(REVEALED, outcome.prefixes, outcome.suffixes, (family, tier) => done(withFamily(item, family, tier, "Desecrated"), [{ text: say("Revealed: {mod}"), mod: added(tier).mod }], { count: 0 }), { weighted: false });
      }
      const reveal = (item: ParsedItem, o: CurrencyOutcome, log: CraftLog[]) =>
        familyStage(REVEALED, o.prefixes, o.suffixes, (family, tier) => done(withFamily(item, family, tier, "Desecrated"), [...log, { text: say("Desecrated: {mod}"), mod: added(tier).mod }]), { weighted: false });
      if (!outcome.removable) return reveal(start, outcome, []);
      return removeOne(outcome, (item, index) => {
        const next = again(item);
        const after = next.possible && applyCurrency(item, next.possible, "desecrate", grade, next.currency);
        return !after || after.error ? blocked(after?.error ?? UNKNOWN_RESULT) : reveal(item, after, [removed(start, index)]);
      });
    }
    case "reforge": {
      if (grade === "upgrading") return startUpgrading();
      const marked = (indexes: number[]) => indexes.map((i) => ({ text: say("Marked: {mod}"), mod: textOf(start.mods[i]) }));
      if (grade === "bloodmark")
        return removeOne(outcome, (item, index) => {
          const pool = again(item).currency.bloodforged;
          return familyStage(say("Which Bloodforged modifier did the Reforging Bench give?"), null, pool?.suffixes ?? [], (family, tier) => done(withFamily(item, family, tier, "Fractured"), [...marked([index]), added(tier)]), { weighted: false });
        }, { title: say("Click the suffix to remove: the Bloodmark takes its place"), random: false });
      return markStage(
        (outcome.removable ?? []).map((index) => ({ index })),
        { title: say("Click each modifier to remove: one material for each"), mark: TO_REMOVE, removes: true, multiple: true },
        (indexes) => {
          const kinds = indexes.map((i) => start.mods[i].kind as AffixKind);
          const reveal = (item: ParsedItem, n: number, log: CraftLog[]): CraftStage =>
            n >= kinds.length
              ? done(item, log, { count: indexes.length })
              : addRandom(item, outcome.minLevel, say("Mark {n}: which modifier did the Reforging Bench give?"), (after, tier) => reveal(after, n + 1, [...log, added(tier)]), { vars: { n: n + 1 }, only: kinds[n], qualifier: "Fractured" });
          return reveal(without(start, indexes), 0, marked(indexes));
        },
      );
    }
    default:
      return blocked(UNKNOWN_RESULT);
  }

  function qualityStage(min: number, max: number, type?: string, mayCorrupt?: boolean): CraftStage {
    return {
      type: "number",
      title: say("Quality after this use, in %"),
      min, max, mayCorrupt,
      next: (value, corrupted) => {
        const quality = Math.min(max, Math.max(min, Math.round(value)));
        const log: CraftLog[] = [{ text: say("Quality: {from}% → {to}%"), vars: { from: start.quality ?? 0, to: quality } }];
        if (corrupted && mayCorrupt) log.push({ text: say("The item became Corrupted.") });
        return done({ ...start, quality, qualityType: type ?? start.qualityType, corrupted: start.corrupted || (!!mayCorrupt && corrupted) }, log, {
          notes: [...new Set([...state.notes, say("Modifier values aren't recalculated for the new quality.")])],
        });
      },
    };
  }

  function startUpgrading(): CraftStage {
    const tiers = currentModTiers(start, data);
    const better = (index: number) => {
      const mod = start.mods[index];
      const at = tiers[index]?.findIndex((x) => x.name === mod.name) ?? -1;
      return at > 0 ? tiers[index]![at - 1] : undefined;
    };
    const options = start.mods.flatMap((m, index) => {
      if (!isAffix(m) || m.qualifier?.includes("Fractured")) return [];
      const tier = better(index);
      const known = tiers[index]?.some((x) => x.name === m.name);
      return [{ index, blocked: tier ? undefined : known ? say("Already at its best tier.") : say("Its tiers aren't in LazyPoe2's data.") }];
    });
    return markStage(options, { title: say("Click the modifier to upgrade by one tier"), mark: say("To be upgraded"), removes: false }, ([index]) => {
      const tier = better(index)!;
      const mods = start.mods.map((m, i) => (i === index ? changed(m, say("Upgraded"), { name: tier.name, tier: tier.tier, lines: tier.text.split("\n") }) : m));
      return done({ ...start, mods }, [removedAs(index, tier)], {
        notes: [...new Set([...state.notes, say("Whether an upgraded modifier also becomes Fractured isn't established: the next steps assume it doesn't.")])],
      });
    });
  }
  function removedAs(index: number, tier: ModTier): CraftLog {
    return { text: say("Upgraded by one tier: {mod}"), mod: `${textOf(start.mods[index])} → ${tier.text.split("\n").join(" / ")}` };
  }

  function startGuaranteed(essence: Extract<CraftMethod["engine"], { by: "guaranteed" }>["essence"]): CraftStage {
    if (!outcome!.essences) return blocked(outcome!.info ?? UNKNOWN_RESULT);
    const targets = essence.targets.filter((x) => x.classes.includes(ctx.itemClass ?? "") && (!x.bases || x.bases.includes(ctx.possible?.baseName ?? "")));
    const qualifier = ["Fractured", "Crafted"].filter((word) => new RegExp(`guaranteed.*\\b${word}\\b`, "s").test(essence.effect)).join(" ") || undefined;
    const magic = start.rarity === "Magic";
    /** The item with the guaranteed modifier, or why it doesn't fit. */
    const give = (item: ParsedItem, target: (typeof targets)[number], log: CraftLog[], gone?: AffixKind): CraftStage => {
      const families = modFamilies(item, data);
      if (target.kind && room(item, target.kind) <= 0) return blocked(
        gone === "prefix" && target.kind === "suffix" ? say("The result is a suffix and the suffixes are full: removing a prefix makes no room for it.")
        : gone === "suffix" && target.kind === "prefix" ? say("The result is a prefix and the prefixes are full: removing a suffix makes no room for it.")
        : say("The guaranteed modifier would have no free slot."));
      if (target.type && families.some((type) => type && familiesClash(type, target.type!, data)))
        return blocked(gone ? say("Another modifier of the same family as the result would stay on the item.") : say("The item already has a modifier of the guaranteed one's family."));
      const mod: SimulatedMod = { kind: target.kind ?? "other", qualifier, tags: [], lines: target.text.split("\n"), family: target.type ?? undefined, change: ADDED_MOD };
      const stopped = !target.kind
        ? say("Whether this modifier is a prefix or a suffix isn't in LazyPoe2's data, so the next steps can't be simulated.")
        : /Modifiers? allowed/.test(target.text)
          ? say("This modifier changes how many modifiers the item can have, which isn't simulated: the chain stops here.")
          : undefined;
      const notes = target.type ? state.notes : [...new Set([...state.notes, say("The family of a guaranteed modifier isn't known: the next lists may still offer a similar one.")])];
      return done({ ...item, mods: [...item.mods, mod] }, [...log, { text: say("Added: {mod}"), mod: textOf(mod), side: target.kind ?? "unknown" }], { stopped, notes });
    };
    const use = (target: (typeof targets)[number]): CraftStage =>
      magic
        ? (() => {
            const after = give(upgraded("Rare"), target, []);
            return after.type !== "done" ? after : { type: "confirm", log: after.log, next: () => after };
          })()
        : removeOne(outcome!, (item, index) => give(item, target, [removed(start, index)], start.mods[index].kind as AffixKind));
    if (targets.length === 1) return use(targets[0]);
    return { type: "text", title: say("Which guaranteed modifier was added?"), options: targets.map((x) => ({ text: x.text, mod: true, side: x.kind ?? "unknown" })), next: (i) => use(targets[i]) };
  }

  /** One passive an item, unless it says otherwise: a full item loses one, which no source states outright. */
  function startInstilling(): CraftStage {
    const on = instilledOn(start);
    const instil = (passive: InstilPassive, replaced?: (typeof on)[number]): CraftStage => {
      const line = instilledLine(passive);
      const enchants = replaced ? start.enchants.map((x, i) => (i === replaced.index ? line : x)) : [...start.enchants, line];
      const [first, second, third] = passive.emotions as [string, string, string];
      return {
        type: "done",
        state: { ...state, item: { ...start, enchants }, notes: replaced ? [...new Set([...state.notes, INSTIL_REPLACES])] : state.notes },
        log: [
          ...(replaced ? [{ text: say("Removed: {mod}"), mod: start.enchants[replaced.index]! }] : []),
          { text: say("Added: {mod}"), mod: line },
          { text: say("Emotions, in order: {first}, {second}, {third}"), vars: { first, second, third } },
        ],
        materials: emotionMaterials(passive),
      };
    };
    return {
      type: "instil",
      next: (passive) => {
        // Two passives of the same name can't be told apart on the item: not refused.
        if (on.some((x) => x.passives.length === 1 && x.passives[0]!.skill === passive.skill)) return blocked(say("This passive skill is already instilled on the item."));
        if (on.length < instilledLimit(start)) return instil(passive);
        if (on.length === 1) return instil(passive, on[0]);
        return { type: "text", title: say("Which instilled passive skill does it replace?"), options: on.map((x) => ({ text: start.enchants[x.index]!, mod: true })), next: (i) => instil(passive, on[i]) };
      },
    };
  }

  function startUtility(): CraftStage {
    const p = status.preview;
    if (!p) return blocked(UNKNOWN_RESULT);
    const { assumptions } = state;
    const isAugment = utilityData.augments.some((a) => a.name === method.name);
    if (p.eligible !== true) return blocked(isAugment || method.name === "Artificer's Orb" || (method.engine.by === "runeforging" && p.outputBase) ? ASSUMPTIONS : UNKNOWN_RESULT);
    const confirm = (next: () => CraftStage): CraftStage => ({ type: "confirm", next });
    if (p.nextQuality !== undefined)
      return confirm(() => done({ ...start, quality: p.nextQuality }, [{ text: say("Quality: {from}% → {to}%"), vars: { from: start.quality ?? 0, to: p.nextQuality! } }]));
    if (p.qualityRange) return qualityStage(p.qualityRange[0], p.qualityRange[1], undefined, p.mayCorrupt);
    if (p.qualityType) {
      const cap = maximumQuality(start);
      if (cap === undefined) return blocked(say("The maximum quality isn't known for this copy."));
      return qualityStage(p.replacesQuality ? 1 : Math.min(cap, (start.quality ?? 0) + 1), cap, p.qualityType);
    }
    if (p.nextSockets !== undefined)
      return confirm(() =>
        start.gem
          ? done({ ...start, gem: { ...start.gem, supportSockets: p.nextSockets } }, [{ text: say("Support Gem Sockets: {n}"), vars: { n: p.nextSockets! } }])
          : done({ ...start, augmentSockets: p.nextSockets }, [{ text: say("Augment Sockets: {n}"), vars: { n: p.nextSockets! } }], {
              assumptions: { ...assumptions, ...(assumptions.emptySockets !== undefined ? { emptySockets: assumptions.emptySockets + 1 } : {}) },
            }),
      );
    if (p.nextGrantedSkills) {
      const skills = p.nextGrantedSkills;
      const log = skills.map((s): CraftLog => ({ text: say("{skill}: Level {level}"), vars: { skill: s.name, level: s.level } }));
      return confirm(() =>
        start.gem
          ? done({ ...start, gem: { ...start.gem, level: skills[0].level } }, log)
          : done({ ...start, grantedSkillLevels: skills, grantedSkills: skills.map((s) => `Grants Skill: Level ${s.level} ${s.name}`) }, log),
      );
    }
    if (p.consumedEmptySocket)
      return confirm(() =>
        done({ ...start, runes: [...start.runes, ...p.effect.split("\n")] }, [{ text: say("Socketed: {mod}"), mod: p.effect.split("\n").join(" / ") }], {
          assumptions: { ...assumptions, emptySockets: assumptions.emptySockets! - 1 },
        }),
      );
    if (p.outputBase) {
      const recipe = anvilRecipes().find((r) => r.output === p.outputBase && r.input === (ctx.baseName ?? start.baseType) && (r.oreInput || start.rarity !== "Unique" || r.inputUnique === start.name));
      const baseType = start.rarity === "Magic" && ctx.baseName ? start.baseType.replace(ctx.baseName, p.outputBase) : p.outputBase;
      const stopped = recipe?.oreInput || recipe?.outputUnique || start.rarity === "Unique"
        ? say("The final modifiers of this Unique aren't in LazyPoe2's data: the chain stops here.")
        : data.bases[p.outputBase] ? undefined : say("The new base isn't in LazyPoe2's data: the chain stops here.");
      return confirm(() =>
        done({ ...start, baseType, baseLabel: undefined, name: recipe?.outputUnique || start.name, ...(recipe?.oreInput ? { rarity: "Unique" } : {}) }, [{ text: say("New base: {base}"), vars: { base: p.outputBase! } }], { stopped }),
      );
    }
    const special = p as typeof p & { nextMirrored?: boolean };
    if (special.nextMirrored) return confirm(() => done({ ...start, mirrored: true }, [{ text: say("Mirrored copy created: the steps continue on the copy, the original item is unchanged.") }]));
    return blocked(UNKNOWN_RESULT);
  }
}

/** Running total, in the prices' own unit: what is known, and the names without a price. */
export function stepsCost(steps: Pick<CraftStep, "materials">[], values: Record<string, number> | undefined): { total: number; missing: string[] } {
  let total = 0;
  const missing = new Set<string>();
  for (const { name, count } of steps.flatMap((s) => s.materials)) {
    const value = values?.[name];
    if (value === undefined || !Number.isFinite(value) || value <= 0) missing.add(name);
    else total += value * count;
  }
  return { total, missing: [...missing] };
}
