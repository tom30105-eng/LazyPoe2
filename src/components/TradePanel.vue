<script setup lang="ts">
import AppIcon from "./AppIcon.vue";
// Price check in the overlay: the item as rows to tick (defences or DPS, totals, implicits,
// prefixes, suffixes), each with its lowest value, pre-ticked by tier; then one click opens the
// search on the official trade site. LazyPoe2 sends no request to the trade site itself.
import { latestSearch } from "../item/latest-search";
import { instantBuyoutFromSearch } from "../item/listing-sale-type";
import { withPriceCurrency, filterListingCurrencies, SEARCH_PRICE_CURRENCIES, fetchBoundedBatches, hasListingPrice } from "../item/listing-currency-filter";
import { isOwnAccount, toListing, type Listing } from "../item/trade-listing";
import TradeListings from "./TradeListings.vue";
import { gradeColourOf, itemGrades, itemVerdict, type ItemRules } from "../item/item-rules";
import { tiersTooltip } from "../item/tiers-tooltip";
import { currentModTiers } from "../item/possible-mods";
import { computed, nextTick, onUnmounted, ref, watch } from "vue";
import { openUrl } from "@tauri-apps/plugin-opener";
import { invoke } from "@tauri-apps/api/core";
import { modData } from "../mod-data";
import { t } from "../i18n";
import { LEAGUE_UNKNOWN } from "../league";
import type { ParsedItem } from "../item/parser";
import {
  DEFAULT_TRADE_OPTIONS,
  presetPicks,
  SALE_TYPES,
  UNKNOWN_BASE,
  tradeQuery,
  tradeRows,
  tradeUrl,
  type Picks,
  type Preset,
  type RowGroup,
  type TradeOptions,
  type TradeRow,
  startRarity,
  type SearchRarity,
} from "../item/trade";
import { startFromPriceCheck, type ItemStart } from "../item/advanced-trade";
import { debugLog } from "../debug";
import { currencyName, errorText } from "../item/listing";

const props = defineProps<{
  item: ParsedItem;
  options?: Partial<TradeOptions>;
  league: string;
  /** Item check rules with points: each listing gets its gear score. */
  rules?: ItemRules;
  /** The item check's rules (its tier marks), for the title bar or border colour. */
  gradeRules?: ItemRules;
  /** The gear score verdicts, for this item's own score (undefined: the score is off). */
  ownLevels?: { min: number | null; max?: number | null; label: string; color?: string; listing?: string }[];
  /** Verdicts the listings are coloured by (undefined: not coloured). */
  scoreLevels?: { min: number | null; max?: number | null; label: string; color?: string; listing?: string }[];
}>();
const emit = defineEmits<{ back: [];
  /** Advanced Crafting, on the same item. */
  craft: [];
  /** Advanced Trading, from this search as it is ticked now. */
  advanced: [start: ItemStart]; layout: []; frame: [colours: { grade?: string; score?: string } | null] }>();

// This item's own gear score and verdict, and its colours for the title bar or border, as in the
// item view.
const ownScore = computed(() => (props.ownLevels && props.gradeRules ? itemVerdict(props.item, modData, props.gradeRules, props.ownLevels) : undefined));
const ownGrade = computed(() => (props.gradeRules ? gradeColourOf(itemGrades(props.item, modData, props.gradeRules)) : undefined));
watch(
  () => ({ grade: ownGrade.value, score: ownScore.value?.verdict?.color }),
  (colours) => emit("frame", colours),
  { immediate: true, deep: true },
);
onUnmounted(() => emit("frame", null));

const opts = computed<TradeOptions>(() => ({ ...DEFAULT_TRADE_OPTIONS, ...props.options }));
const found = computed(() => tradeRows(props.item, modData));
const sameBase = ref(opts.value.sameBase);
/** Only items needing at most this item's character level (levelling gear). */
const maxRequiredLevel = ref(false);
const useItemLevel = ref(false);
const itemLevelInput = ref(String(props.item.itemLevel ?? ""));
const minimumItemLevel = computed(() => {
  const n = Number(itemLevelInput.value);
  return useItemLevel.value && Number.isInteger(n) && n >= 1 && n <= 100 ? n : undefined;
});
/** The level searched: the item's at first, changed by the user. */
const levelLimit = ref(props.item.requiredLevel ?? 1);
function setLevelLimit(text: string) {
  const n = Math.round(Number(text));
  if (Number.isFinite(n) && n >= 1) levelLimit.value = Math.min(n, 100);
  maxRequiredLevel.value = true;
}
/** The rarity searched: as the options say at first ("any": every rarity but unique). */
const rarity = ref<SearchRarity>(startRarity(props.item, opts.value.rarityFilter));
const preset = ref<Preset>("similar");
const picks = ref<Picks>({});

function apply(p: Preset) {
  preset.value = p;
  picks.value = presetPicks(found.value, p, { ...opts.value, sameBase: sameBase.value });
}
// A new item: back to the options' defaults.
watch(
  found,
  () => {
    sameBase.value = opts.value.sameBase;
    maxRequiredLevel.value = false;
    useItemLevel.value = false;
    itemLevelInput.value = String(props.item.itemLevel ?? "");
    rarity.value = startRarity(props.item, opts.value.rarityFilter);
    levelLimit.value = props.item.requiredLevel ?? 1;
    apply("similar");
  },
  { immediate: true },
);
// Height changes only when a row is ticked or unticked (its slider shows): not on each value typed or slid.
watch(
  () => Object.entries(picks.value).filter(([, p]) => p.checked).map(([k]) => k).join(),
  () => nextTick(() => emit("layout")),
);

const GROUPS: { id: RowGroup; title: string }[] = [
  { id: "weapon", title: "Weapon" },
  { id: "defence", title: "Defences" },
  { id: "total", title: "Totals" },
  { id: "implicit", title: "Implicit" },
  { id: "prefix", title: "Prefixes" },
  { id: "suffix", title: "Suffixes" },
  { id: "unique", title: "Modifiers" },
  { id: "skill", title: "Granted skills" },
  { id: "rune", title: "Runes" },
];
const groups = computed(() =>
  GROUPS.map((g) => ({ ...g, rows: found.value.rows.filter((r) => r.group === g.id) })).filter((g) => g.rows.length),
);

/** A modifier's tier; for a total, a defence or a DPS, the tiers of the modifiers in it (best first). */
function tiersOf(r: TradeRow): number[] {
  if (r.tier) return [r.tier];
  const tiers = (r.parts ?? []).map((k) => found.value.rows.find((x) => x.key === k)?.tier).filter((t): t is number => !!t);
  return [...new Set(tiers)].sort((a, b) => a - b);
}

const labelOf = (r: TradeRow) => found.value.rows.find((x) => x.key === r.key)?.label ?? r.key;
/** "counted in Evasion Rating", for a modifier searched through a total or a defence. */
const countedIn = (r: TradeRow) =>
  r.partOf?.length ? t("Counted in {totals}", { totals: r.partOf.map((k) => t(labelOf({ key: k } as TradeRow))).join(", ") }) : "";
/** Every tier of each of the item's modifiers (as in the item view), for the rows' hover text. */
const modTiers = computed(() => currentModTiers(props.item, modData));
/** A modifier row's hover text: what it's counted in, then every tier of its family. */
function rowTitle(r: TradeRow): string {
  const m = /^m(\d+)l/.exec(r.key);
  const index = m ? Number(m[1]) : -1;
  const tiers = index >= 0 ? tiersTooltip(props.item, modTiers.value[index], props.item.mods[index]?.tier) : "";
  return [countedIn(r), tiers].filter(Boolean).join("\n\n");
}

/** A total or a defence shows its value; a modifier line already has it. */
const isComputed = (r: TradeRow) => r.group === "weapon" || r.group === "defence" || r.group === "total";
const shownValue = (r: TradeRow) => (Number.isInteger(r.value) ? r.value : r.value.toFixed(1));

/** Slider bounds: the tier's roll range, or half the value up to the value. */
function bounds(r: TradeRow): [number, number] | null {
  // A negative roll with its range ("-13(-15--10)%"): a slider too; a "reduced" line: none.
  if (r.flag || (r.value <= 0 && !(r.negative && r.range))) return null;
  const min = picks.value[r.key]?.min ?? r.value;
  if (r.range) return [Math.min(r.range[0], r.value, min), Math.max(r.range[1], r.value)];
  return [Math.min(Math.floor(r.value / 2), min), Math.ceil(r.value)];
}
const step = (r: TradeRow) => (Math.abs(r.value) < 10 ? 0.1 : 1);

function toggle(r: TradeRow) {
  const p = picks.value[r.key];
  picks.value[r.key] = { ...p, checked: !p.checked };
}
/** The lowest or highest value searched (empty: no bound). Typing one ticks the row. */
function setBound(r: TradeRow, bound: "min" | "max", raw: string) {
  const n = raw.trim() === "" ? undefined : Number(raw.replace(",", "."));
  picks.value[r.key] = { ...picks.value[r.key], [bound]: Number.isFinite(n) ? n : undefined, checked: true };
}

/** How far the slider's handle is, for the coloured part of its bar ("40%"). */
function fill(r: TradeRow): string {
  const b = bounds(r);
  if (!b || b[1] === b[0]) return "100%";
  const v = picks.value[r.key]?.min ?? r.value;
  return `${Math.min(100, Math.max(0, ((v - b[0]) / (b[1] - b[0])) * 100))}%`;
}

/** Ticks or unticks every row at once, values kept. */
function tickAll(on: boolean) {
  const next: Picks = {};
  for (const r of found.value.rows) next[r.key] = { ...picks.value[r.key], checked: on };
  picks.value = next;
}

const checkedCount = computed(() => found.value.rows.filter((r) => picks.value[r.key]?.checked).length);
const saleLabel = computed(() => t(SALE_TYPES.find((s) => s.id === opts.value.saleType)?.label ?? ""));
const priceCurrency=ref("");
const excludedCurrencies=ref<string[]>([]);
/** The list of currencies to hide, unfolded. */
const excluding = ref(false);
function toggleExclusions() {
  excluding.value = !excluding.value;
  nextTick(() => emit("layout"));
}
const exclusionChoices=["chance","regal","alch","aug","transmute","vaal","chaos","exalted","divine"];

const currentQuery = () =>
  withPriceCurrency(tradeQuery(found.value, picks.value, { ...opts.value, sameBase: sameBase.value, rarity: rarity.value, minItemLevel: minimumItemLevel.value, maxRequiredLevel: maxRequiredLevel.value ? levelLimit.value : undefined }, props.item),priceCurrency.value);

defineExpose({ search });
/** An item whose base and kind are unknown, or no league yet: says so, and no search is sent. */
function refused(): boolean {
  if (found.value.searchable && props.league) return false;
  priceError.value = t(found.value.searchable ? LEAGUE_UNKNOWN : UNKNOWN_BASE);
  nextTick(() => emit("layout"));
  return true;
}
/** Opens the search on the trade site, in the browser. */
async function search() {
  if (refused()) return;
  const query = currentQuery();
  debugLog(`price check search in ${props.league}: ${JSON.stringify(query)}`);
  await openUrl(tradeUrl(query, props.league));
}

// Prices: the same search, sent from the app (the trade site's public API), cheapest first.
type SearchResults = { id: string; total: number; ids: string[]; fetched: number; listings: Listing[]; query: string; currency: string; exclusions:string[]; currencyHidden:number; unpriced:number };
const results = ref<SearchResults | null>(null);
const loading = ref(false);
const priceError = ref("");
/** The ticks changed since the prices were searched. */
const stale = computed(() => !!results.value && (results.value.query !== JSON.stringify(currentQuery()) || JSON.stringify(results.value.exclusions)!==JSON.stringify(excludedCurrencies.value)));

/** The currency choices changed since then: the line under them says what to press. */
const currencyStale = computed(() => !!results.value && (results.value.currency !== priceCurrency.value || results.value.exclusions.join() !== excludedCurrencies.value.join()));

async function fetchMore() {
  const r = results.value;
  if (!r) return;
  const next = r.ids.slice(r.fetched, r.fetched + 10);
  if (!next.length) return;
  loading.value = true;
  try {
    const raw = await invoke<any[]>("trade_fetch", { searchId: r.id, ids: next });
    // Another item's search started meanwhile: this reply is no longer wanted.
    if (results.value !== r) return;
    r.fetched += next.length;
    const candidates=raw.filter(x=>x && !isOwnAccount(x.listing?.account?.name??"", opts.value.account));
    r.unpriced+=candidates.filter(x=>!hasListingPrice(x)).length;
    const filtered=filterListingCurrencies(candidates.filter(hasListingPrice),r.exclusions,x=>x.listing.price.currency);
    r.currencyHidden+=filtered.hidden;
    r.listings.push(
      // The immutable context of this result set, not message presence or live settings.
      ...filtered.kept.map((x) => toListing(x, instantBuyoutFromSearch(r.query))),
    );
  } catch (e) {
    if (results.value === r) priceError.value = errorText(e);
  } finally {
    if (results.value === r) loading.value = false;
    nextTick(() => emit("layout"));
  }
}

/** Counts the searches: a newer one (another item) makes the replies of older ones obsolete. */
const runSearch = latestSearch();
async function searchPrices() {
  if (refused()) return;
  const query = currentQuery();
  const currency = priceCurrency.value;
  const exclusions=[...excludedCurrencies.value];
  await runSearch(
    () => invoke<{ id: string; total: number; result: string[] }>("trade_search", { league: props.league, query }),
    async (r) => {
    results.value = { id: r.id, total: r.total, ids: r.result ?? [], fetched: 0, listings: [], query: JSON.stringify(query),currency,exclusions,currencyHidden:0,unpriced:0 };
    // The reactive copy, the one results.value gives back: compared below.
    const res = results.value;
    // The listings chosen in the options: 10 a request.
    const wanted = opts.value.listings === 20 ? 20 : 10;
    // Own/excluded listings may take room; reuse the existing three-batch ceiling.
    await fetchBoundedBatches(()=>results.value===res && res.listings.length<wanted && res.fetched<res.ids.length && !priceError.value,fetchMore);
    if (results.value === res) res.listings.splice(wanted);
    },
    { loading: (value) => { loading.value = value; }, error: (error) => { priceError.value = error ? errorText(error) : ""; } },
  );
  nextTick(() => emit("layout"));
}
// Each new item: its prices searched once, right away (two requests).
onUnmounted(() => { runSearch.invalidate(); results.value = null; });
watch([found, () => props.league], () => {
  runSearch.invalidate();
  loading.value = false;
  results.value = null;
  searchPrices();
}, { immediate: true });

</script>

<template>
  <section class="trade">
    <header class="head item-head">
      <h2>{{ item.name ?? item.baseLabel ?? item.baseType }}</h2>
      <p class="meta">{{ t("Price check") }} · <template v-if="league">{{ league }} · </template>{{ saleLabel }}</p>
    </header>
    <p v-if="ownScore" class="own-score" :style="{ color: ownScore.verdict?.color ?? '#a59d8a' }">
      <b>{{ t("Gear score") }} {{ ownScore.total }}</b><template v-if="ownScore.verdict"> · {{ t(ownScore.verdict.label) }}</template>
    </p>

    <p class="craft-row">
      <button type="button" class="craft-open" @click="emit('craft')"><AppIcon name="hammer" /> {{ t("Advanced Crafting") }}</button>
      <span>{{ t("Every crafting method, simulated on this item.") }}</span>
    </p>
    <p class="craft-row">
      <button type="button" class="craft-open trading-open" @click="emit('advanced', startFromPriceCheck(item, found, picks, currentQuery()))"><AppIcon name="search" /> {{ t("Advanced Trading") }}</button>
      <span>{{ t("Every filter of the trade site, from this search.") }}</span>
    </p>
    <div class="presets">
      <button :class="{ active: preset === 'similar' }" :title="t('The good tiers, values a bit lowered (Options → Price check)')" @click="apply('similar')">
        {{ t("Similar") }}
      </button>
      <button :class="{ active: preset === 'exact' }" :title="t('Every modifier, at its exact value')" @click="apply('exact')">{{ t("Exact") }}</button>
      <button :class="{ active: preset === 'base' }" :title="t('Nothing ticked: the base alone')" @click="apply('base')">{{ t("Base only") }}</button>
      <button class="all" @click="tickAll(true)">{{ t("Tick all") }}</button>
      <button @click="tickAll(false)">{{ t("Untick all") }}</button>
    </div>
    <label v-if="!found.unique && found.category && found.resolved" class="check base">
      <input v-model="sameBase" type="checkbox" />
      {{ t("Only {base}", { base: found.base }) }}
    </label>
    <label v-if="!found.unique" class="check base" :title="t('Only items of this rarity, as on the trade site')">
      {{ t("Rarity") }}
      <select v-model="rarity" class="rarity">
        <option value="any">{{ t("Any rarity (no filter)") }}</option>
        <option value="normal">{{ t("Normal") }}</option>
        <option value="magic">{{ t("Magic") }}</option>
        <option value="rare">{{ t("Rare") }}</option>
      </select>
    </label>
    <label v-if="!item.gem" class="check base">
      <input v-model="useItemLevel" type="checkbox" />
      {{ t("Item level minimum") }}
      <input v-model="itemLevelInput" class="level" type="number" min="1" max="100" step="1" :aria-label="t('Item level minimum')" @click.stop />
    </label>
    <p v-if="!item.gem && preset === 'base'" class="base">{{ t("For crafting bases, enable Item level minimum to exclude lower-level items.") }}</p>
    <p v-if="useItemLevel && minimumItemLevel === undefined" class="base">{{ t("Enter a whole item level from 1 to 100; no item level filter is applied.") }}</p>
    <label v-if="item.requiredLevel" class="check base" :title="t('Only items your character can use at the same level: for levelling gear.')">
      <input v-model="maxRequiredLevel" type="checkbox" />
      {{ t("Requires level") }}
      <input
        class="level"
        type="number"
        min="1"
        max="100"
        :value="levelLimit"
        @change="setLevelLimit(($event.target as HTMLInputElement).value)"
        @click.stop
      />
      {{ t("or less") }}
    </label>

    <div v-for="g in groups" :key="g.id" class="group">
      <h3>{{ t(g.title) }}</h3>
      <div
        v-for="r in g.rows"
        :key="r.key"
        class="row"
        :class="{ on: picks[r.key]?.checked, covered: r.partOf?.length && !picks[r.key]?.checked }"
        :title="rowTitle(r)"
      >
        <label class="line">
          <input type="checkbox" :checked="picks[r.key]?.checked" @change="toggle(r)" />
          <span class="text">
            <template v-if="isComputed(r)">{{ t(r.label) }}: <strong>{{ shownValue(r) }}</strong></template>
            <template v-else>{{ r.label }}</template>
            <span
              v-if="r.note === 'Q20'"
              class="note q20"
              :title="t('Searched at 20% quality, as the trade site counts it. The item has less quality: {now} now.', { now: Math.round((r.now ?? 0) * 10) / 10 })"
            >{{ t("at 20% quality") }}</span>
            <span v-if="r.note === 'Q20' && r.now !== undefined" class="now">{{ t("now {value}", { value: Math.round(r.now * 10) / 10 }) }}</span>
          </span>
          <span v-for="tier in tiersOf(r)" :key="tier" class="tier">T{{ tier }}</span>
          <template v-if="!r.flag">
            <input
              class="min"
              type="number"
              :step="step(r)"
              :value="picks[r.key]?.min"
              :title="t('Lowest value searched')"
              @change="setBound(r, 'min', ($event.target as HTMLInputElement).value)"
              @click.stop
            />
            <input
              class="min"
              type="number"
              :step="step(r)"
              :value="picks[r.key]?.max"
              :placeholder="t('max')"
              :title="t('Highest value searched')"
              @change="setBound(r, 'max', ($event.target as HTMLInputElement).value)"
              @click.stop
            />
          </template>
        </label>
        <input
          v-if="picks[r.key]?.checked && bounds(r)"
          class="slider"
          type="range"
          :min="bounds(r)![0]"
          :max="bounds(r)![1]"
          :step="step(r)"
          :value="picks[r.key]?.min"
          :style="{ '--fill': fill(r) }"
          @input="setBound(r, 'min', ($event.target as HTMLInputElement).value)"
        />
        <p v-if="r.partOf?.length && !picks[r.key]?.checked" class="counted">{{ countedIn(r) }}</p>
      </div>
    </div>

    <p v-if="found.unknown.length" class="unknown">{{ t("Not on the trade site:") }} {{ found.unknown.join(" · ") }}</p>

    <!-- Always in sight: the currency asked for; the less used exclusions behind their button. -->
    <section class="payment">
      <div class="payment-row">
      <label class="check">
        {{ t("Payment currency") }}
        <select v-model="priceCurrency" class="rarity">
          <option value="">{{ t("Any currency") }}</option>
          <option v-for="id in SEARCH_PRICE_CURRENCIES" :key="id" :value="id">{{ id === "exalted_divine" ? t("Exalted or Divine") : currencyName(id) }}</option>
        </select>
      </label>
      <button type="button" :class="{ active: excludedCurrencies.length }" :aria-expanded="excluding" aria-controls="payment-exclusions" @click="toggleExclusions">
        <AppIcon :name="excluding ? 'chevron-down' : 'chevron-right'" /> {{ t("Hide currencies") }}<template v-if="excludedCurrencies.length"> ({{ excludedCurrencies.length }})</template>
      </button>
      </div>
      <p class="payment-help" :class="{ pending: currencyStale }">{{ t("Show only listings sold for the currency you choose. Press Search prices to apply a change.") }}</p>
      <div v-if="excluding" id="payment-exclusions" class="exclusions">
        <p class="payment-help">{{ t("Tick the currencies to hide from the prices shown here:") }}</p>
        <div class="choices">
          <label v-for="id in exclusionChoices" :key="id" class="check"><input v-model="excludedCurrencies" type="checkbox" :value="id" />{{ currencyName(id) }}</label>
        </div>
        <p class="payment-help">{{ t("Hidden currencies are left out of the first 30 listings at most, so fewer prices may show. The Trade site button only applies the payment currency.") }}</p>
      </div>
    </section>
    <footer class="actions">
      <button class="primary" :disabled="loading" @click="searchPrices">
        {{ loading ? t("Searching…") : t("Search prices") }} ({{ checkedCount }})
      </button>
      <button :title="t('Search on the trade site (opens your browser)')" @click="search">{{ t("Trade site") }} <AppIcon name="external-link" /></button>
      <button @click="emit('back')">{{ t("Back to the mods") }}</button>
    </footer>

    <section v-if="results || priceError" class="prices">
      <p v-if="priceError" class="error">{{ priceError }}</p>
      <template v-if="results">
        <p class="total">
          {{ t("{n} results", { n: results.total.toLocaleString() }) }}
          <span v-if="results.unpriced"> · {{ t("{n} fetched listings had no usable price and were omitted.", { n: results.unpriced }) }}</span>
          <span v-if="results.exclusions.length"> · {{ t("{shown} shown · {hidden} currency-excluded · {fetched} IDs fetched. Filtered market total unavailable; bounded results may be partial.", { shown: results.listings.length, hidden: results.currencyHidden, fetched: results.fetched }) }}</span>
          <span v-if="stale" class="stale">· {{ t("ticks changed: search again") }}</span>
        </p>
        <TradeListings
          v-if="results.listings.length"
          :listings="results.listings"
          :league="league"
          :query="currentQuery"
          :rules="rules"
          :item-class="item.itemClass"
          :score-levels="scoreLevels"
          @layout="emit('layout')"
        />
      </template>
    </section>
  </section>
</template>

<style scoped>
.rarity { margin-left: 0.4em; background: #1e1a15; color: #e8e2d0; border: 1px solid #3a342a; border-radius: 4px; padding: 0.1rem 0.3rem; font: inherit; }
.trade { display: flex; flex-direction: column; gap: 0.3rem; }
.head h2 { margin: 0; font-size: 1.15em; color: #e8c477; }
.meta { margin: 0.1rem 0 0.2rem; color: #8a8170; font-size: 0.8em; }
.presets { display: flex; gap: 0.3rem; }
.presets button, .actions button, .craft-open {
  background: #1e1a15; color: #c9c2ad; border: 1px solid #3a342a; border-radius: 4px; padding: 0.2rem 0.6rem; cursor: pointer; font: inherit; font-size: 0.85em;
}
.craft-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.2rem 0.6rem; margin: 0.1rem 0 0.2rem; color: #a59d8a; font-size: 0.8em; }
.craft-row .craft-open { font-size: 1.05em; color: #e8c477; }
.craft-open:hover, .craft-open:focus-visible { border-color: #d8b36a; }
.presets button.active { border-color: #2fd6a6; color: #2fd6a6; }
.presets button.all { margin-left: auto; }
.check .level { width: 3.4em; padding: 0.05rem 0.2rem; background: #1d1913; color: #e8e2d0; border: 1px solid #3a342a; border-radius: 3px; font: inherit; }
.check { display: flex; align-items: center; gap: 0.4rem; color: #c9c2ad; font-size: 0.85em; cursor: pointer; }
.group h3 { margin: 0.5rem 0 0.15rem; font-size: 0.8em; text-transform: uppercase; letter-spacing: 0.05em; color: #8a7c60; }
.row { padding: 0.15rem 0.3rem; border-radius: 3px; }
.row.on { background: #1f2a24; }
.row.covered { opacity: 0.55; }
.line { display: flex; align-items: center; gap: 0.4rem; cursor: pointer; }
.text { flex: 1; color: var(--current-mods, #8888ff); font-size: 0.9em; line-height: 1.25; }
.row .text strong { color: #e8e2d0; }
.group:has(h3) .row:not(.on) .text { color: #a59e8a; }
.note { margin-left: 0.3rem; font-size: 0.75em; color: #8a8170; border: 1px solid #3a342a; border-radius: 3px; padding: 0 0.2rem; }
.note.q20 { color: #d9b45a; border-color: #6b5a2e; cursor: help; white-space: nowrap; }
.now { margin-left: 0.3rem; font-size: 0.75em; color: #8a8170; white-space: nowrap; }
.tier + .tier { margin-left: -0.25rem; }
.tier { font-size: 0.75em; color: #d8b36a; border: 1px solid #5a4a2a; border-radius: 3px; padding: 0 0.25rem; }
.min {
  width: 3.9rem; background: #17140f; color: #e8e2d0; border: 1px solid #3a342a; border-radius: 3px; padding: 0.1rem 0.25rem; font: inherit; font-size: 0.85em; text-align: right;
}
/* A thin bar in the user's colour (Options → Overlay), filled up to the handle. */
.slider {
  --bar: var(--price-bars, #4f8f7b);
  -webkit-appearance: none;
  appearance: none;
  display: block;
  width: calc(100% - 1.6rem);
  height: 0.7rem;
  margin: 0 0 0.05rem 1.4rem;
  background: transparent;
  cursor: pointer;
}
.slider::-webkit-slider-runnable-track {
  height: 3px;
  border-radius: 2px;
  background: linear-gradient(to right, var(--bar) var(--fill, 0%), #3a342a var(--fill, 0%));
}
.slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 9px;
  height: 9px;
  margin-top: -3px;
  border-radius: 50%;
  background: var(--bar);
  border: 1px solid #1b1713;
}
.slider:hover::-webkit-slider-thumb { filter: brightness(1.25); }
.counted { margin: 0 0 0 1.6rem; font-size: 0.72em; color: #8a8170; }
.payment { margin-top: 0.5rem; padding-top: 0.4rem; border-top: 1px solid #3a342a; }
.payment-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35rem 0.6rem; }
.payment-row .check { color: #e8e2d0; }
.payment button {
  background: #1e1a15; color: #c9c2ad; border: 1px solid #3a342a; border-radius: 4px; padding: 0.1rem 0.5rem; cursor: pointer; font: inherit; font-size: 0.85em;
}
.payment button:hover, .payment button:focus-visible { border-color: #d8b36a; }
.payment button.active { border-color: #2fd6a6; color: #2fd6a6; }
.payment-help { margin: 0.25rem 0 0; color: #a59d8a; font-size: 0.8em; line-height: 1.35; }
.payment-help.pending { color: #d8b36a; }
.choices { display: grid; grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr)); gap: 0.2rem 0.6rem; margin: 0.3rem 0; }
.unknown { color: #8a8170; font-size: 0.75em; margin: 0.3rem 0 0; }
.actions { display: flex; gap: 0.4rem; margin-top: 0.5rem; }
.actions .primary { flex: 1; background: #1f3a2f; color: #2fd6a6; border-color: #2fd6a6; font-weight: 600; }
.min::placeholder { color: #5a5446; }
.prices { margin-top: 0.4rem; border-top: 1px solid #3a342a; padding-top: 0.3rem; }
.prices .total { margin: 0 0 0.2rem; color: #c9c2ad; font-size: 0.85em; }
.prices .stale { color: #d8b36a; }
.prices .error { margin: 0; color: #ff8a7a; font-size: 0.85em; }
.prices .more { margin-top: 0.3rem; color: #c9c2ad; padding: 0.1rem 0.6rem; }
.own-score { margin: 0.2rem 0 0.3rem; font-size: 0.95em; }
</style>
