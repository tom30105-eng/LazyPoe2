<script setup lang="ts">
// Advanced Crafting: every crafting method, by family, on a simulated copy of the item shown.
// It informs and simulates only: nothing here acts in the game.
import { computed, nextTick, ref, shallowRef, watch } from "vue";
import AppIcon from "./AppIcon.vue";
import InstilPicker from "./InstilPicker.vue";
import { modData } from "../mod-data";
import { gameName, itemModText, language, t } from "../i18n";
import { craftingText } from "../crafting-text";
import { priceLabel, prices, valueLabel } from "../prices";
import { affixSlots, type ParsedItem } from "../item/parser";
import { familyChances, familyKey, formatChance } from "../item/chances";
import { currencyById, iconByName } from "../item/currency";
import {
  anvilRecipes, CATALOGUE, CRAFT_FAMILIES, craftContext, craftMethods, freeSlots, INSTILLING, methodOmens, methodStatus, methodTargets, omenTargets, RUNEFORGING, searchMethods,
  type CraftFamilyId, type CraftMethod, type MethodStatus, type ModSide, type SimulatedMod,
} from "../item/craft-catalogue";
import { activeOmens, craftSessions, currentState, INSTIL_REPLACES, newSession, startCraft, stepsCost, type CraftLog, type CraftSession, type CraftStage } from "../item/craft-simulation";
import { INSTILLING_EMOTIONS, localInstilled, type InstilPassive } from "../item/instilling";
import type { ModFamily, ModTier } from "../item/possible-mods";
import type { UtilityAssumptions } from "../item/utility-crafting";
import type { CraftDraft } from "../item/saved-work";

const props = defineProps<{ item: ParsedItem; units?: string[]; showChances?: boolean; /** The item comes from a saved craft. */ saved?: boolean }>();
const emit = defineEmits<{ layout: []; back: [] }>();

const session = shallowRef<CraftSession>(craftSessions.get(props.item) ?? newSession(props.item));
const omens = ref<string[]>([]);
const query = ref("");
const onlyUsable = ref(false);
const opened = ref<CraftFamilyId[]>([]);
const chosen = ref<string | null>(null);
const showRecipes = ref(false);
watch(() => props.item, (item) => {
  session.value = craftSessions.get(item) ?? newSession(item);
  omens.value = [];
  chosen.value = null;
});
function setSession(next: CraftSession) {
  session.value = next;
  craftSessions.set(props.item, next);
}

const state = computed(() => currentState(session.value));
const item = computed(() => state.value.item);
const ctx = computed(() => craftContext(item.value, modData, omens.value, state.value.assumptions));
const methods = computed(() => craftMethods(modData));
const statuses = computed(() => new Map(methods.value.map((m) => [m.name, methodStatus(m, ctx.value)])));
const statusOf = (m: CraftMethod): MethodStatus => statuses.value.get(m.name)!;
const usable = (m: CraftMethod) => ["yes", "maybe"].includes(statusOf(m).state);
const MARKS = { yes: "✓", maybe: "?", no: "✗", info: "i" } as const;
/** A state in words: the mark alone isn't enough. */
const stateText = (state: MethodStatus["state"]) =>
  state === "yes" ? t("Works on this item") : state === "maybe" ? t("May work: depends on something the copy doesn't say") : state === "no" ? t("Doesn't work on this item") : t("Shown for information");
const ORDER = { yes: 0, maybe: 1, no: 2, info: 3 };

/** A method's name: the game's, or LazyPoe2's own. */
const methodName = (name: string) => (name === INSTILLING ? t(name) : gameName(name));
const found = computed(() => searchMethods(methods.value, query.value, methodName).filter((m) => !onlyUsable.value || usable(m)));
const families = computed(() =>
  CRAFT_FAMILIES.map((f) => {
    const list = found.value.filter((m) => m.family === f.id);
    return { ...f, usable: list.filter(usable).length, methods: [...list].sort((a, b) => ORDER[statusOf(a).state] - ORDER[statusOf(b).state]) };
  }).filter((f) => f.methods.length),
);
const isOpen = (id: CraftFamilyId) => !!query.value.trim() || opened.value.includes(id);
function toggleFamily(id: CraftFamilyId) {
  opened.value = opened.value.includes(id) ? opened.value.filter((x) => x !== id) : [...opened.value, id];
}

const method = computed(() => methods.value.find((m) => m.name === chosen.value));
const status = computed(() => (method.value ? statusOf(method.value) : undefined));
const main = ref<HTMLElement | null>(null);
const side = ref<HTMLElement | null>(null);
async function choose(name: string | null) {
  chosen.value = name;
  showRecipes.value = false;
  await nextTick();
  // A modifier to mark first: the item. Narrow, it is above the methods.
  (marking.value ? side : main).value?.scrollIntoView?.({ block: "nearest" });
}
/** From an omen: the method it changes, with the omen active. */
function useOmen(target: CraftMethod) {
  omens.value = [...new Set([...omens.value, method.value!.name])];
  choose(target.name);
}
const targetsOfOmen = computed(() => {
  if (method.value?.engine.by !== "omen") return [];
  const withOmen = craftContext(item.value, modData, [...new Set([...omens.value, method.value.name])], state.value.assumptions);
  return omenTargets(method.value, modData)
    .map((m) => ({ method: m, state: methodStatus(m, withOmen).state }))
    .sort((a, b) => ORDER[a.state] - ORDER[b.state]);
});
const availableOmens = computed(() => (method.value ? methodOmens(method.value, ctx.value.itemClass) : []));
const omenOn = (name: string) => omens.value.includes(name);
function toggleOmen(name: string) {
  omens.value = omenOn(name) ? omens.value.filter((o) => o !== name) : [...omens.value, name];
}

// --- The step being simulated -------------------------------------------------------------------
const stage = shallowRef<CraftStage | null>(null);
/** The user answered at least once: "Start this step again" is offered. */
const begun = ref(false);
/** The modifiers to mark on the item, kept while their result is chosen; and the marks (indexes in item.mods). */
const marking = shallowRef<Extract<CraftStage, { type: "mods" }> | null>(null);
const marks = ref<number[]>([]);
const amount = ref<number | "">("");
const nowCorrupted = ref(false);
function show(next: CraftStage | null) {
  if (next?.type === "mods") marking.value = next;
  nowCorrupted.value = false;
  amount.value = next?.type === "number" ? next.min : "";
  stage.value = next;
}
function restart() {
  begun.value = false;
  marking.value = null;
  marks.value = [];
  const m = method.value;
  const s = status.value;
  show(m && s && usable(m) && m.engine.by !== "omen" ? startCraft(m, s, ctx.value, state.value) : null);
}
watch([method, ctx], restart, { immediate: true });
function answer(next: CraftStage) {
  if (next.type !== "done") {
    begun.value = true;
    return show(next);
  }
  const m = method.value!;
  const spent = activeOmens(m, ctx.value);
  setSession({ ...session.value, steps: [...session.value.steps, { method: m, omens: spent, materials: next.materials, log: next.log, state: next.state }] });
  // An omen changes one use only.
  omens.value = omens.value.filter((o) => !spent.includes(o));
}
const markOptions = computed(() => new Map(marking.value?.options.map((o) => [o.index, o])));
const markable = (index: number) => !!markOptions.value.get(index) && !markOptions.value.get(index)!.blocked;
const result = ref<HTMLElement | null>(null);
/** Marks a modifier of the item, or unmarks it: the results follow the marks, from the first one. */
async function toggleMark(index: number) {
  const step = marking.value;
  if (!step || !markable(index)) return;
  const on = marks.value.includes(index);
  marks.value = on ? marks.value.filter((i) => i !== index) : step.multiple ? [...marks.value, index].sort((a, b) => a - b) : [index];
  if (!marks.value.length) return show(step);
  const next = step.next(marks.value);
  // Nothing else to choose: the step still waits for its button.
  show(next.type === "done" ? { type: "confirm", log: next.log, next: () => next } : next);
  await nextTick();
  // Narrow, the results are under the item: brought up when out of sight.
  if (result.value?.getBoundingClientRect && result.value.getBoundingClientRect().top > window.innerHeight - 120) result.value.scrollIntoView({ block: "nearest" });
}
const amountValid = computed(() => {
  const s = stage.value;
  return s?.type === "number" && typeof amount.value === "number" && Number.isInteger(amount.value) && amount.value >= s.min && amount.value <= s.max;
});
const undo = () => setSession({ ...session.value, steps: session.value.steps.slice(0, -1) });
const reset = () => setSession(newSession(props.item));

// --- Saving and opening: the step being prepared goes with the session --------------------------
const draft = (): CraftDraft => ({ method: chosen.value, omens: [...omens.value], marks: [...marks.value] });
/** The step being prepared when the craft was saved: its method, its omens and its marks. */
async function prepare(saved: CraftDraft) {
  omens.value = [...saved.omens];
  await choose(saved.method);
  restart();
  for (const index of saved.marks) if (!marks.value.includes(index)) await toggleMark(index);
}
defineExpose({ session, draft, prepare });

const familyLists = computed(() => {
  const s = stage.value;
  if (s?.type !== "family") return [];
  const chances = props.showChances && s.weighted ? familyChances([...s.prefixes, ...s.suffixes]) : null;
  const chance = (f: ModFamily) => {
    const c = chances?.families.get(familyKey(f));
    return !chances ? "" : c?.chance === undefined ? "?" : `${c.partial ? "≥ " : ""}${formatChance(c.chance)}`;
  };
  return [
    { title: "Prefixes", rows: s.prefixes },
    { title: "Suffixes", rows: s.suffixes },
  ]
    .filter((g) => g.rows.length)
    .map((g) => ({ ...g, rows: g.rows.map((family) => ({ family, chance: chance(family) })) }));
});
const pickPassive = (passive: InstilPassive) => {
  if (stage.value?.type === "instil") answer(stage.value.next(passive));
};
/** An emotion, on an item three of them can instil. */
const instils = computed(() => !!method.value && INSTILLING_EMOTIONS.includes(method.value.name) && usable(methods.value.find((m) => m.name === INSTILLING)!));
function pickTier(family: ModFamily, tier: ModTier) {
  if (stage.value?.type === "family") answer(stage.value.next(family, tier));
}

// --- Assumptions: what the copy doesn't say ------------------------------------------------------
type Assumption = keyof UtilityAssumptions;
const assumed = computed((): Assumption[] => {
  const m = method.value;
  if (!m || !usable(m)) return [];
  if (m.name === "Artificer's Orb") return ["socketLimit", "emptySockets"];
  if (m.engine.by === "runeforging") return ["benchUnlocked"];
  if (m.engine.by === "utility" && ["runes", "soulcores", "idols", "augments"].includes(m.family)) return ["emptySockets", "augmentRestrictionsChecked"];
  return [];
});
function assume(changes: UtilityAssumptions) {
  const next = { ...state.value, assumptions: { ...state.value.assumptions, ...changes } };
  const { steps } = session.value;
  setSession(steps.length ? { ...session.value, steps: [...steps.slice(0, -1), { ...steps[steps.length - 1], state: next }] } : { ...session.value, start: next });
}
const numberOf = (event: Event) => {
  const { value } = event.target as HTMLInputElement;
  return value === "" ? undefined : Number(value);
};
const checkedOf = (event: Event) => (event.target as HTMLInputElement).checked;

// --- Texts and prices ----------------------------------------------------------------------------
const priced = computed(() => !!props.units?.length);
const priceOf = (name: string) => (props.units?.length ? priceLabel(name, props.units) : "");
const icon = (m: CraftMethod) =>
  modData.icons[m.name] ? iconByName(m.name) : m.engine.by === "currency" && !["desecrate", "reforge"].includes(m.engine.currency) ? currencyById(m.engine.currency).icon : undefined;
/** A cost in the chosen unit, and the names it leaves out. */
function costOf(steps: Parameters<typeof stepsCost>[0]) {
  const { total, missing } = stepsCost(steps, prices.snapshot?.values);
  return { total: total > 0 ? valueLabel(total, props.units ?? []) : "", missing };
}
const stepCost = (step: { materials: { name: string; count: number }[] }) => {
  const cost = costOf([step]);
  return cost.missing.length ? t("price unknown") : cost.total;
};
/** Materials used together: "" when one has no price. */
const costTogether = (materials: { name: string; count: number }[]) => {
  const cost = costOf([{ materials }]);
  return cost.missing.length ? "" : cost.total;
};
const total = computed(() => costOf(session.value.steps));
/** One use of several materials, omens included. */
const useCost = computed(() => {
  const m = method.value;
  if (!m || !usable(m) || m.engine.by === "omen" || m.engine.by === "instilling") return undefined;
  const own = status.value?.preview?.materials ?? (m.name === RUNEFORGING ? [] : [{ name: m.name, count: 1 }]);
  const materials = [...own, ...activeOmens(m, ctx.value).map((name) => ({ name, count: 1 }))];
  return materials.length > 1 || own.some((x) => x.count > 1) ? costOf([{ materials }]) : undefined;
});
const itemLanguage = computed(() => (item.value.language && item.value.language !== "en" ? item.value.language : language.value));
/** Lines of a simulated modifier are English: shown in the item's language, like the possible ones. */
const lineOf = (mod: SimulatedMod, line: string) => ("family" in mod || mod.change === "Upgraded" ? itemModText(line, item.value.language) : line);
const modLine = (english: string) => localInstilled(english, itemLanguage.value) ?? english.split(" / ").map((part) => itemModText(part, item.value.language)).join(" / ");
/** Names of the game among a log's values: a text's own values are left as they are. */
const logVars = (l: CraftLog) => Object.fromEntries(Object.entries(l.vars ?? {}).map(([k, v]) => [k, typeof v === "string" ? gameName(v) : v]));
const logText = (l: CraftLog) => t(l.text, { ...logVars(l), ...(l.mod ? { mod: modLine(l.mod) } : {}) });
/** Enchantments, granted skills and socketed effects, with what the steps did to them: a line the
 *  copied item doesn't have was added, at the end or in the place of an instilled passive. */
const extras = computed(() => {
  const { item: copied } = session.value.start;
  const list = (now: string[], before: string[]) => {
    const left = [...before];
    return now.map((line) => {
      const at = left.indexOf(line);
      if (at >= 0) left.splice(at, 1);
      return { line, change: at >= 0 ? "" : "Added" };
    });
  };
  const skills = item.value.grantedSkills ?? [];
  return [
    ...list(item.value.enchants, copied.enchants),
    ...skills.map((line) => ({ line, change: (copied.grantedSkills ?? []).includes(line) ? "" : "Upgraded" })),
    ...list(item.value.runes, copied.runes),
  ];
});
/** "Suffix", and its free slots when the modifier is for this item, as it is at this step. */
function sideText(side: ModSide, mine: boolean): string {
  if (side === "unknown") return t("Prefix or suffix: not known");
  const free = mine && !state.value.stopped ? freeSlots(ctx.value, side) : undefined;
  if (free === undefined) return t(side === "prefix" ? "Prefix" : "Suffix");
  // Two lists of whole texts, not pieces put together: they are translated.
  if (!free) return t(side === "prefix" ? "Prefix, full" : "Suffix, full");
  if (item.value.rarity === "Magic") return t(side === "prefix" ? "Prefix, {n} free once Rare" : "Suffix, {n} free once Rare", { n: free });
  return t(side === "prefix" ? "Prefix, {n} free" : "Suffix, {n} free", { n: free });
}
/** What the method removes; when only some modifiers leave a valid result, the engine's count doesn't hold. */
const removalText = computed(() => {
  const outcome = status.value?.outcome;
  if (!outcome?.removal || (stage.value?.type === "blocked" && outcome.removeChance !== undefined)) return "";
  return marking.value?.removal ? t(marking.value.removal.text, marking.value.removal.vars) : t(outcome.removal);
});
const slots = computed(() => affixSlots(item.value));
const modGroups = computed(() => {
  const mods = item.value.mods.map((mod: SimulatedMod, index) => ({ mod, index }));
  return [
    { title: "", slot: undefined, mods: mods.filter(({ mod }) => mod.kind !== "prefix" && mod.kind !== "suffix") },
    { title: "Prefixes", slot: slots.value.prefixes, mods: mods.filter(({ mod }) => mod.kind === "prefix") },
    { title: "Suffixes", slot: slots.value.suffixes, mods: mods.filter(({ mod }) => mod.kind === "suffix") },
  ].filter((g) => g.mods.length || g.slot?.max);
});
const targets = computed(() => {
  if (!method.value) return [];
  const { itemClass, baseName } = ctx.value;
  return methodTargets(method.value)
    .map((x) => ({
      lines: (x.classes.length ? itemModText(x.text, item.value.language) : craftingText(x.text)).split("\n"),
      mine: !!itemClass && x.classes.includes(itemClass) && (!x.bases || x.bases.includes(baseName ?? "")),
      side: x.side,
      where: x.bases?.map(gameName).join(", ") ?? x.classes.join(", "),
    }))
    .sort((a, b) => Number(b.mine) - Number(a.mine));
});
const recipes = computed(() => (method.value?.engine.by === "runeforging" ? anvilRecipes(method.value.engine.material) : []));

// The overlay's height follows what is shown.
watch([session, query, onlyUsable, opened, chosen, stage, omens, showRecipes], () => emit("layout"), { flush: "post" });
</script>

<template>
  <section class="craft">
    <p class="hint">{{ t("A simulation on a copy of the item: nothing is done in the game. You choose the result of each step.") }}</p>
    <p v-if="ctx.blocked" class="warn">{{ t(ctx.blocked) }} {{ t("You can still browse every method below.") }}</p>
    <p v-else-if="ctx.unsure" class="warn">{{ t(ctx.unsure) }}</p>

    <div class="columns">
      <!-- The simulated item, its steps and their cost. -->
      <div ref="side" class="side">
        <h3>{{ t(session.steps.length ? "Simulated item" : saved ? "Item saved" : "Item copied") }}</h3>
        <p class="props">
          <span v-if="item.quality">{{ t("Quality: {n}%", { n: item.quality }) }}</span>
          <span v-if="item.augmentSockets !== undefined">{{ t("Augment Sockets: {n}", { n: item.augmentSockets }) }}</span>
          <span v-if="item.gem?.level">{{ t("Gem level: {n}", { n: item.gem.level }) }}</span>
          <span v-if="item.gem?.supportSockets">{{ t("Support Gem Sockets: {n}", { n: item.gem.supportSockets }) }}</span>
          <span v-if="item.corrupted" class="bad">{{ t("Corrupted") }}</span>
          <span v-if="item.sanctified" class="bad">{{ t("Sanctified") }}</span>
          <span v-if="item.mirrored" class="bad">{{ t("Mirrored") }}</span>
        </p>
        <ul v-if="extras.length" class="mods">
          <li v-for="(x, i) in extras" :key="i" class="extra" :class="{ changed: x.change }">
            <span class="lines"><span v-for="(line, j) in x.line.split('\n')" :key="j" class="line">{{ modLine(line) }}</span><span v-if="x.change" class="change">{{ t(x.change) }}</span></span>
          </li>
        </ul>
        <div v-if="marking" class="ask" role="status">
          <p><strong>{{ t(marking.title) }}</strong> <span v-if="marking.chance !== undefined && marking.random" class="hint">{{ t("{chance} each", { chance: formatChance(marking.chance) }) }}</span></p>
          <p class="hint">{{ t("The outlined modifiers can be marked. Click again to unmark.") }}</p>
          <p v-if="marking.random" class="hint">{{ t("The game picks it at random: you choose which outcome to simulate, not what the game will do.") }}</p>
        </div>
        <div v-for="g in modGroups" :key="g.title">
          <h4 v-if="g.title">{{ t(g.title) }} <template v-if="g.slot">{{ g.mods.length }}/{{ g.slot.max }}</template></h4>
          <ul class="mods">
            <li v-for="{ mod: m, index } in g.mods" :key="index">
              <component
                :is="markable(index) ? 'button' : 'div'"
                class="mod"
                :class="{ changed: m.change, 'mod-pick': markable(index), marked: marks.includes(index), locked: markOptions.get(index)?.blocked }"
                :type="markable(index) ? 'button' : undefined"
                :aria-pressed="markable(index) ? marks.includes(index) : undefined"
                @click="toggleMark(index)"
              >
                <span v-if="markable(index)" class="box" aria-hidden="true">{{ marks.includes(index) ? "✕" : "" }}</span>
                <span v-if="m.tier" class="tier">T{{ m.tier }}</span>
                <span class="lines">
                  <span v-for="(line, j) in m.lines" :key="j" class="line">{{ lineOf(m, line) }}</span>
                  <span v-if="m.change" class="change">{{ t(m.change) }}</span>
                  <span v-if="m.qualifier" class="qualifier">{{ t(m.qualifier) }}</span>
                  <span v-if="marking && marks.includes(index)" class="to-go">{{ t(marking.mark) }}<template v-if="marking.multiple"> ({{ marks.indexOf(index) + 1 }})</template></span>
                  <span v-else-if="markOptions.get(index)?.blocked" class="hint">{{ t(markOptions.get(index)!.blocked!) }}</span>
                </span>
              </component>
            </li>
          </ul>
        </div>
        <p v-for="note in state.notes" :key="note" class="hint">{{ t(note) }}</p>
        <p v-if="state.stopped" class="warn">{{ t(state.stopped) }}</p>

        <h3>{{ t("Steps") }}</h3>
        <p v-if="!session.steps.length" class="hint">{{ t("None yet: pick a method, then the result you got or want.") }}</p>
        <ol v-else class="steps">
          <li v-for="(s, i) in session.steps" :key="i">
            <strong>{{ [s.method.name, ...s.omens].map(methodName).join(" + ") }}</strong>
            <span v-if="priced && s.materials.length" class="price"> {{ stepCost(s) }}</span>
            <span v-for="(l, j) in s.log" :key="j" class="log">{{ logText(l) }}</span>
          </li>
        </ol>
        <template v-if="session.steps.length">
          <p v-if="priced" class="total">
            {{ total.total ? t("Total: {price}", { price: total.total }) : t("Total unavailable: one or more prices are missing.") }}
            <span v-if="total.total && total.missing.length" class="bad">{{ t("without {names}: no price known", { names: total.missing.map(gameName).join(", ") }) }}</span>
          </p>
          <p class="buttons">
            <button type="button" class="undo" @click="undo">{{ t("Undo last step") }}</button>
            <button type="button" class="reset" @click="reset">{{ t(saved ? "Reset to the saved item" : "Reset to the copied item") }}</button>
          </p>
        </template>
      </div>

      <div ref="main" class="main">
        <!-- One method: what it does, then its result. -->
        <div v-if="method && status" class="detail">
          <button type="button" class="all" @click="choose(null)"><AppIcon name="chevron-left" /> {{ t("All methods") }}</button>
          <h3 class="name">
            <img v-if="icon(method)" :src="icon(method)" alt="" />{{ methodName(method.name) }}
            <span v-if="priced && ![RUNEFORGING, INSTILLING].includes(method.name)" class="price">{{ priceOf(method.name) || t("no price") }}</span>
          </h3>
          <p v-if="method.effect">{{ t(method.effect) }}</p>
          <p v-if="method.directions" class="hint">{{ t(method.directions) }}</p>
          <p class="state" :class="status.state">{{ MARKS[status.state] }} {{ method.name === INSTILLING && status.state === "maybe" ? t("Not established for this item") : stateText(status.state) }}</p>
          <p v-if="status.reason">{{ t(status.reason) }}</p>
          <button v-if="instils" type="button" class="choice" @click="choose(INSTILLING)">{{ t("Instilling") }}</button>

          <template v-if="usable(method)">
            <p v-if="removalText" class="bad">{{ removalText }}</p>
            <p v-if="status.outcome?.info">{{ t(status.outcome.info) }}</p>
            <p v-if="status.outcome?.note">{{ t(status.outcome.note) }}</p>
            <p v-if="status.preview?.effect" class="pre">{{ craftingText(status.preview.effect) }}</p>
            <p v-if="status.preview?.limit" class="hint">{{ t(status.preview.limit) }}</p>
            <p v-if="status.preview?.materials">{{ t("Recipe: {list}", { list: status.preview.materials.map((m) => `${m.count} ${gameName(m.name)}`).join(" + ") }) }}</p>
          </template>

          <div v-if="assumed.length" class="assumptions">
            <h4>{{ t("Your assumptions: the copied item doesn't say this") }}</h4>
            <label v-if="assumed.includes('socketLimit')">{{ t("Most sockets this item can have") }} <input type="number" min="0" step="1" :value="state.assumptions.socketLimit ?? ''" @change="assume({ socketLimit: numberOf($event) })" /></label>
            <label v-if="assumed.includes('emptySockets')">{{ t("Empty sockets now") }} <input type="number" min="0" step="1" :value="state.assumptions.emptySockets ?? ''" @change="assume({ emptySockets: numberOf($event) })" /></label>
            <label v-if="assumed.includes('augmentRestrictionsChecked')"><input type="checkbox" :checked="state.assumptions.augmentRestrictionsChecked" @change="assume({ augmentRestrictionsChecked: checkedOf($event) })" /> {{ t("The item and my character can still use this augment") }}</label>
            <label v-if="assumed.includes('benchUnlocked')"><input type="checkbox" :checked="state.assumptions.benchUnlocked" @change="assume({ benchUnlocked: checkedOf($event) })" /> {{ t("I have unlocked this recipe at the Anvil") }}</label>
          </div>

          <div v-if="availableOmens.length">
            <h4>{{ t("Omens that change it") }}</h4>
            <button v-for="o in availableOmens" :key="o.name" type="button" class="omen" :class="{ active: omenOn(o.name) }" :aria-pressed="omenOn(o.name)" @click="toggleOmen(o.name)">
              <img :src="o.icon" alt="" />
              <span><strong>{{ gameName(o.name) }}</strong> <span v-if="priced" class="price">{{ priceOf(o.name) || t("no price") }}</span><br />{{ o.effect }}</span>
            </button>
          </div>
          <p v-if="priced && useCost" class="total">
            {{ useCost.missing.length ? t("Cost of one use: unknown, no price for {names}", { names: useCost.missing.map(gameName).join(", ") }) : t("Cost of one use: {price}", { price: useCost.total }) }}
          </p>

          <!-- An omen: the methods it changes. -->
          <div v-if="targetsOfOmen.length">
            <h4>{{ t("Use it with") }}</h4>
            <button v-for="x in targetsOfOmen" :key="x.method.name" type="button" class="choice" @click="useOmen(x.method)">
              <span class="mark" :class="x.state" :title="stateText(x.state)">{{ MARKS[x.state] }}</span> {{ gameName(x.method.name) }}
            </button>
          </div>

          <!-- The result, as the user says it. -->
          <div v-if="stage && stage.type !== 'done'" ref="result" class="stage">
            <p v-if="stage.type === 'blocked'" class="warn">{{ t(stage.reason) }}</p>
            <template v-else-if="stage.type === 'confirm'">
              <p v-for="(l, i) in stage.log" :key="i">{{ logText(l) }} <span v-if="l.side" class="kind">{{ sideText(l.side, false) }}</span></p>
              <button type="button" class="apply" @click="answer(stage.next())">{{ t("Add this step") }}</button>
            </template>
            <template v-else-if="stage.type === 'number'">
              <h4>{{ t(stage.title) }}</h4>
              <p class="buttons">
                <input v-model.number="amount" type="number" :min="stage.min" :max="stage.max" step="1" :aria-label="t(stage.title)" />
                <span class="hint">{{ t("from {min} to {max}", { min: stage.min, max: stage.max }) }}</span>
                <label v-if="stage.mayCorrupt"><input v-model="nowCorrupted" type="checkbox" /> {{ t("The item became Corrupted") }}</label>
                <button type="button" class="apply" :disabled="!amountValid" @click="answer(stage.next(Number(amount), nowCorrupted))">{{ t("Add this step") }}</button>
              </p>
            </template>
            <template v-else-if="stage.type === 'text'">
              <h4>{{ t(stage.title) }}</h4>
              <button v-for="(o, i) in stage.options" :key="i" type="button" class="choice" @click="answer(stage.next(i))">{{ o.mod ? localInstilled(o.text, itemLanguage) ?? itemModText(o.text, item.language) : t(o.text) }} <span v-if="o.side" class="kind">{{ sideText(o.side, true) }}</span></button>
            </template>
            <InstilPicker v-else-if="stage.type === 'instil'" :item="item" :told="state.notes.includes(INSTIL_REPLACES)" :priced="priced" :price-of="priceOf" :cost-of="costTogether" @pick="pickPassive" @layout="emit('layout')" />
            <template v-else-if="stage.type === 'mods'">
              <h4>{{ t(stage.title) }}</h4>
              <p class="warn">{{ t("Mark it on the item itself: the result comes next.") }}</p>
            </template>
            <template v-else>
              <h4>{{ t(stage.title, stage.vars) }}</h4>
              <p class="hint">{{ t("Click the tier obtained. T1 is the best.") }}</p>
              <div v-for="g in familyLists" :key="g.title">
                <h5>{{ t(g.title) }} ({{ g.rows.length }})</h5>
                <ul class="families">
                  <li v-for="r in g.rows" :key="r.family.type">
                    <span class="lines">
                      <span v-for="(line, i) in itemModText(r.family.tiers[0].text, item.language).split('\n')" :key="i"><template v-if="r.family.abyssal && !i">◆ </template>{{ line }}</span>
                      <span v-if="r.chance" class="hint" :title="t('Chance when one modifier is added (experimental, from poe2db\'s weights).')">{{ r.chance }}</span>
                    </span>
                    <span class="tiers">
                      <button v-for="tier in r.family.tiers" :key="tier.tier" type="button" class="tier" :title="`${itemModText(tier.text, item.language)}\n${t('Modifier level {level}', { level: tier.level })}`" @click="pickTier(r.family, tier)">T{{ tier.tier }}</button>
                    </span>
                  </li>
                </ul>
              </div>
            </template>
            <button v-if="begun || marks.length" type="button" class="again" @click="restart">{{ t("Start this step again") }}</button>
          </div>

          <div v-if="targets.length" class="targets">
            <h4>{{ t("What it gives, by item type") }}</h4>
            <ul class="mods">
              <li v-for="(x, i) in targets" :key="i" :class="{ mine: x.mine }">
                <span class="lines"><span v-for="(line, j) in x.lines" :key="j">{{ line }}</span><span v-if="x.side" class="kind">{{ sideText(x.side, x.mine) }}</span><span v-if="x.where" class="hint">{{ x.where }}</span></span>
              </li>
            </ul>
          </div>
          <template v-if="recipes.length">
            <button type="button" class="family" :aria-expanded="showRecipes" @click="showRecipes = !showRecipes"><AppIcon :name="showRecipes ? 'chevron-down' : 'chevron-right'" /> {{ t("Verified recipes") }} ({{ recipes.length }})</button>
            <ul v-if="showRecipes" class="mods">
              <li v-for="(r, i) in recipes" :key="i">
                <span class="lines">
                  <span>{{ [r.inputUnique, gameName(r.input)].filter(Boolean).join(" ") }} → {{ r.outputUnique || gameName(r.output) }}</span>
                  <span class="hint">{{ r.materials.map((m) => `${m.count} ${gameName(m.name)}`).join(" + ") }}</span>
                </span>
              </li>
            </ul>
          </template>
        </div>

        <!-- Every method, by family. -->
        <template v-else>
          <div class="search">
            <input v-model="query" type="search" :placeholder="t('Search a method, an effect or a modifier…')" :aria-label="t('Search a method, an effect or a modifier…')" />
            <label><input v-model="onlyUsable" type="checkbox" /> {{ t("Only what works on this item") }}</label>
          </div>
          <p class="hint">{{ t("{n} methods and materials. ✓ works on the item as it is now, ? depends on something the copy doesn't say, ✗ doesn't work, i for information.", { n: found.length }) }}</p>
          <p v-if="!found.length" class="warn">{{ t("Nothing matches this search.") }}</p>
          <div v-for="f in families" :key="f.id">
            <button type="button" class="family" :aria-expanded="isOpen(f.id)" :disabled="!!query.trim()" @click="toggleFamily(f.id)">
              <AppIcon :name="isOpen(f.id) ? 'chevron-down' : 'chevron-right'" /> {{ t(f.name) }}
              <span class="count"><span v-if="f.usable" class="yes">{{ t("{n} usable", { n: f.usable }) }}</span>{{ f.methods.length }}</span>
            </button>
            <ul v-if="isOpen(f.id)">
              <li v-for="m in f.methods" :key="m.name">
                <button type="button" class="method" :class="{ off: !usable(m) }" @click="choose(m.name)">
                  <span class="mark" :class="statusOf(m).state" :title="stateText(statusOf(m).state)">{{ MARKS[statusOf(m).state] }}</span>
                  <img v-if="icon(m)" :src="icon(m)" alt="" loading="lazy" />
                  <span class="text">{{ methodName(m.name) }}<span v-if="statusOf(m).state === 'no'" class="hint">{{ t(statusOf(m).reason ?? "") }}</span></span>
                  <span v-if="priced" class="price">{{ priceOf(m.name) }}</span>
                </button>
              </li>
            </ul>
          </div>
          <p class="hint">{{ t("Names from the public economy lists of {date} and the game data {version}. A missing price doesn't mean a method was removed.", { date: CATALOGUE.snapshot, version: CATALOGUE.version }) }}</p>
        </template>
      </div>
    </div>
    <p class="buttons"><button type="button" @click="emit('back')"><AppIcon name="chevron-left" /> {{ t("Close Advanced Crafting") }}</button></p>
  </section>
</template>

<style scoped>
.craft { container-type: inline-size; color: #c9c2ad; }
h3 { margin: 0.5rem 0 0.2rem; font-size: 0.95em; color: #e8c477; }
h4, h5 { margin: 0.45rem 0 0.15rem; font-size: 0.8em; text-transform: uppercase; letter-spacing: 0.05em; color: #a59d8a; }
p { margin: 0.2rem 0; font-size: 0.85em; line-height: 1.35; }
ul, ol { list-style: none; margin: 0; padding: 0; }
.hint { color: #a59d8a; font-size: 0.8em; font-weight: 400; text-transform: none; letter-spacing: 0; }
.warn { color: #d8b36a; }
.bad { color: #ff8a7a; }
.pre { white-space: pre-line; }
.price { color: #d8b36a; font-size: 0.9em; font-weight: 400; white-space: nowrap; }
.main { border-top: 1px solid #3a342a; margin-top: 0.5rem; padding-top: 0.3rem; min-width: 0; scroll-margin-top: 4em; }
/* Wide enough: the item stays beside the methods. */
@container (min-width: 46em) {
  .columns { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); gap: 0 1em; }
  .side { border-right: 1px solid #3a342a; padding-right: 1em; }
  .main { border-top: none; margin-top: 0; }
}
.props { display: flex; flex-wrap: wrap; gap: 0 0.8em; }
.mods li, .families li { display: flex; align-items: baseline; gap: 0.4em; padding: 0.1rem 0; font-size: 0.88em; line-height: 1.3; }
.side .mods { color: var(--current-mods, #8888ff); }
.side .mods .extra { color: #b9b4ff; }
/* A modifier to mark: a box and an outline, then a cross, a struck text and a label. */
.ask { border-left: 3px solid #d8b36a; padding-left: 0.5rem; margin: 0.4rem 0; }
.ask strong { color: #e8c477; }
.mod { display: flex; align-items: baseline; gap: 0.4em; width: 100%; box-sizing: border-box; }
.mod-pick { background: transparent; color: inherit; border: 1px dashed #d8b36a; padding: 0.15rem 0.4rem; text-align: left; }
.mod-pick:hover { background: #2a251c; }
.mod-pick.marked { background: #3a1a18; border: 1px solid #ff8a7a; }
.mod-pick.marked .line { text-decoration: line-through; opacity: 0.75; }
.mod.locked .line { opacity: 0.6; }
/* What the steps added or changed: a brighter blue, a bar and a tag, whatever the marks do to the line. */
.changed { box-shadow: inset 3px 0 #2fc4ff; padding-left: 0.5rem; }
.side .extra.changed { padding-left: 0.5rem; }
.changed .line { color: #2fc4ff; font-weight: 600; }
.mod.locked.changed .line { opacity: 0.75; }
.lines > .change { display: inline-block; margin-right: 0.4em; padding: 0 0.35em; border: 1px solid #2fc4ff; border-radius: 3px; color: #8fe0ff; font-size: 0.75em; font-weight: 700; }
.box { flex: none; align-self: center; width: 1em; height: 1em; line-height: 1em; font-size: 0.85em; text-align: center; border: 1px solid #d8b36a; border-radius: 2px; color: #ff8a7a; font-weight: 700; }
.lines > .to-go { font-weight: 700; font-size: 0.85em; color: #ff8a7a; }
.lines { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.lines > span { display: block; }
.lines > .qualifier { display: inline-block; font-size: 0.8em; color: #c8a36a; border: 1px solid #5a4a2a; border-radius: 3px; padding: 0 0.3em; }
.tier { flex: none; font-size: 0.8em; color: #d8b36a; border: 1px solid #5a4a2a; border-radius: 3px; padding: 0 0.25em; }
.steps { counter-reset: step; }
.steps li { counter-increment: step; padding: 0.2rem 0; border-bottom: 1px solid #2a251e; font-size: 0.85em; }
.steps li::before { content: counter(step) ". "; color: #a59d8a; }
.steps .price { margin-left: 0.4em; }
.steps .log { display: block; color: #a59d8a; padding-left: 1.2em; overflow-wrap: anywhere; }
.total { color: #e8e2d0; }
.buttons { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; margin: 0.4rem 0; }
button, input[type="number"], input[type="search"] {
  background: #1e1a15; color: #c9c2ad; border: 1px solid #3a342a; border-radius: 4px; padding: 0.2rem 0.6rem; font: inherit;
}
button { cursor: pointer; }
.all, .again, .apply { font-size: 0.85em; }
button:hover:not(:disabled) { border-color: #d8b36a; }
button:focus-visible, input:focus-visible { outline: 2px solid #d8b36a; outline-offset: 1px; }
button:disabled { cursor: default; }
.apply { background: #1f3a2f; color: #2fd6a6; border-color: #2fd6a6; font-weight: 600; margin-top: 0.3rem; }
.buttons .apply { font-size: 1em; margin-top: 0; }
.apply:disabled { opacity: 0.5; }
.again { margin-top: 0.4rem; }
.apply + .again { margin-left: 0.4rem; }
.search { display: flex; flex-wrap: wrap; align-items: center; gap: 0.3rem 0.8rem; }
.search input[type="search"] { flex: 1 1 14em; min-width: 0; color: #e8e2d0; font-size: 0.9em; }
label { display: flex; align-items: center; gap: 0.4rem; font-size: 0.85em; cursor: pointer; }
.buttons label { font-size: 1em; }
input[type="number"] { width: 4.5em; box-sizing: border-box; color: #e8e2d0; }
.assumptions { border: 1px solid #3a342a; border-radius: 4px; padding: 0 0.5rem 0.4rem; margin: 0.4rem 0; }
.assumptions label { margin-top: 0.25rem; }
.family { display: flex; align-items: center; gap: 0.4em; width: 100%; margin-top: 0.25rem; text-align: left; color: #e8e2d0; font-size: 0.9em; }
.family .count { margin-left: auto; color: #a59d8a; font-size: 0.85em; white-space: nowrap; }
.family .yes { color: #2fd6a6; margin-right: 0.8em; }
.method, .choice { display: flex; align-items: center; gap: 0.45em; width: 100%; box-sizing: border-box; text-align: left; font-size: 0.88em; padding: 0.15rem 0.4rem; margin-top: 0.15rem; }
.method img, .name img, .omen img { width: 1.6em; height: 1.6em; object-fit: contain; flex: none; }
.method .text { flex: 1; min-width: 0; color: #e8e2d0; }
.method .text .hint { display: block; }
.method.off .text { color: #a59d8a; }
.choice { color: var(--can-roll, #c9c2ad); flex-wrap: wrap; }
.choice:disabled { opacity: 0.6; }
.mark { flex: none; width: 1em; text-align: center; font-weight: 700; color: #a59d8a; }
.mark.yes, .state.yes { color: #2fd6a6; }
.mark.maybe, .state.maybe { color: #d8b36a; }
.mark.no, .state.no { color: #ff8a7a; }
.name { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4em; font-size: 1.05em; }
.omen { display: flex; align-items: center; gap: 0.5em; width: 100%; text-align: left; font-size: 0.8em; padding: 0.2rem 0.4rem; margin-top: 0.2rem; }
.omen.active { border-color: #2fd6a6; background: #10302a; }
.omen strong { color: #e8e2d0; }
.stage { border-top: 1px solid #3a342a; margin-top: 0.5rem; }
.families li { border-bottom: 1px solid #241f18; }
.tiers { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 0.2em; flex: 0 1 auto; max-width: 45%; }
.tiers .tier { padding: 0.05em 0.35em; font-size: 0.85em; }
/* Side of a guaranteed modifier. */
.kind, .lines > .kind { display: inline-block; padding: 0 0.35em; border: 1px solid #887448; border-radius: 3px; color: #e8c477; font-size: 0.8em; white-space: nowrap; }
.lines > .kind { justify-self: start; margin-right: 0.4em; }
.targets .mine { color: #2fd6a6; }
</style>
