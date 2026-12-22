<script setup lang="ts">
import AppIcon from "./AppIcon.vue";
// Currency, essences, fragments, soul cores, runes…: items traded by name.
// Alt + V: poe.ninja's price (one, the stack), its last 7 days and its volume.
// Alt + F (sellers): also the trade site's exchange offers, cheapest first, as the price check.
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { ParsedItem } from "../item/parser";
import { exchangeOffers, exchangeQuery, exchangeUrl, sortOffers, type Offer } from "../item/market";
import ExchangeOffers from "./ExchangeOffers.vue";
import { errorText } from "../item/listing";
import { isOwnAccount } from "../item/trade-listing";
import { LEAGUE_UNKNOWN } from "../league";
import { ninjaUrl, priceLabel, prices, valueLabel } from "../prices";
import { modData } from "../mod-data";
import type { TradeOptions } from "../item/trade";
import { t } from "../i18n";

const props = defineProps<{
  item: ParsedItem;
  name: string;
  units?: string[];
  league: string;
  /** Show the exchange's sellers (Alt + F, or the magnifier). */
  sellers: boolean;
  options?: Partial<TradeOptions>;
}>();
const emit = defineEmits<{ layout: [];
  /** Advanced Trading, on its bulk exchange. */
  advanced: [] }>();
const layout = () => nextTick(() => emit("layout"));

/** This item's page on poe.ninja, in the prices' league. */
const ninjaPage = computed(() => ninjaUrl(props.name));
const units = computed(() => (props.units?.length ? props.units : ["exalted", "divine"]));
const one = computed(() => priceLabel(props.name, units.value));
const stack = computed(() => (props.item.stackSize && props.item.stackSize > 1 ? priceLabel(props.name, units.value, props.item.stackSize) : ""));
const exchange = computed(() => props.league && exchangeUrl(props.name, modData, props.league, props.options?.saleType));

// --- Last 7 days (poe.ninja) -------------------------------------------------------------------
const trend = computed(() => prices.snapshot?.trends?.[props.name]);
/** The line: one point a day, from the first day with data. */
const sparkline = computed(() => {
  const days = trend.value?.days ?? [];
  const points = days.map((v, i) => ({ i, v })).filter((p): p is { i: number; v: number } => p.v !== null);
  if (points.length < 2) return "";
  const lo = Math.min(...points.map((p) => p.v));
  const hi = Math.max(...points.map((p) => p.v));
  const span = hi - lo || 1;
  const x = (i: number) => (i / Math.max(days.length - 1, 1)) * 60;
  const y = (v: number) => 18 - ((v - lo) / span) * 16;
  return points.map((p, k) => `${k ? "L" : "M"}${x(p.i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(" ");
});
const change = computed(() => {
  const c = trend.value?.change;
  return c === undefined ? "" : `${c > 0 ? "+" : ""}${Math.round(c)}%`;
});
const volume = computed(() => (trend.value?.volume ? valueLabel(trend.value.volume, units.value) : ""));

// --- Sellers (the trade site's exchange) -------------------------------------------------------
const offers = ref<Offer[] | null>(null);
const total = ref(0);
const loading = ref(false);
const error = ref("");
let sellerGeneration = 0;
onUnmounted(() => { sellerGeneration++; });
async function loadSellers() {
  const mine = ++sellerGeneration;
  const id = modData.exchange?.[props.name];
  if (!id) return;
  // Searched once the league is known (watched below).
  if (!props.league) {
    error.value = t(LEAGUE_UNKNOWN);
    return layout();
  }
  loading.value = true;
  error.value = "";
  try {
    const answer = await invoke<{ total?: number; result?: Record<string, unknown> }>("trade_exchange", {
      league: props.league,
      query: exchangeQuery(id, props.options?.saleType),
    });
    if (mine !== sellerGeneration) return;
    total.value = answer.total ?? 0;
    const wanted = props.options?.listings === 20 ? 20 : 10;
    offers.value = sortOffers(exchangeOffers(answer).filter((o) => !isOwnAccount(o.account, props.options?.account)), prices.snapshot?.league === props.league ? prices.snapshot.units : {}).slice(0, wanted);
  } catch (e) {
    if (mine !== sellerGeneration) return;
    error.value = errorText(e);
  } finally {
    if (mine !== sellerGeneration) return;
    loading.value = false;
    layout();
  }
}

// Sellers asked for: searched once per item (one request).
watch(
  () => [props.sellers, props.name, props.league, props.item, props.options?.saleType] as const,
  ([sellers]) => {
    sellerGeneration++;
    loading.value = false;
    offers.value = null;
    total.value = 0;
    error.value = "";
    if (sellers) loadSellers();
    layout();
  },
  { immediate: true },
);
onMounted(layout);
watch([one, stack, sparkline], layout);
</script>

<template>
  <section class="market">
    <h2>{{ item.name ?? item.baseType }}</h2>
    <p class="meta">
      {{ item.itemClassLabel ?? item.itemClass }}<span v-if="item.stackSize"> · {{ t("Stack of {n}", { n: item.stackSize }) }}</span>
    </p>

    <template v-if="one">
      <p class="price">
        <span class="label">{{ t("Price") }}</span> <b>{{ one }}</b>
      </p>
      <p v-if="stack" class="price">
        <span class="label">{{ t("The stack ({n})", { n: item.stackSize ?? 0 }) }}</span> <b>{{ stack }}</b>
      </p>
      <p v-if="trend" class="price trend">
        <span class="label">{{ t("Last 7 days") }}</span>
        <svg v-if="sparkline" viewBox="0 0 60 20" width="60" height="20" aria-hidden="true">
          <path :d="sparkline" fill="none" :stroke="trend.change < 0 ? '#e05a4f' : '#2fd6a6'" stroke-width="1.6" stroke-linejoin="round" />
        </svg>
        <b :class="{ down: trend.change < 0 }">{{ change }}</b>
      </p>
      <p v-if="volume" class="price">
        <span class="label">{{ t("Volume an hour") }}</span> <span class="volume">{{ volume }}</span>
      </p>
      <p class="source">
        <a v-if="ninjaPage" :href="ninjaPage" :title="t('Open this item on poe.ninja')" @click.prevent="openUrl(ninjaPage)"
          >{{ t("Price on poe.ninja ({league})", { league: prices.snapshot?.league ?? league }) }} <AppIcon name="external-link" /></a
        >
        <template v-else>{{ t("Price on poe.ninja ({league})", { league: prices.snapshot?.league ?? league }) }}</template>
      </p>
    </template>
    <p v-else class="source">{{ prices.error ? prices.error : t("No poe.ninja price for this item yet.") }}</p>

    <section v-if="sellers" class="prices">
      <p v-if="error" class="error">{{ error }}</p>
      <p v-if="loading" class="total">{{ t("Searching…") }}</p>
      <template v-else-if="offers">
        <p class="total">{{ t("{n} sellers on the exchange", { n: total.toLocaleString() }) }}</p>
        <ExchangeOffers v-if="offers.length" :offers="offers" />
      </template>
    </section>

    <div class="actions">
      <button v-if="sellers && offers && !loading" @click="loadSellers">{{ t("Search again") }}</button>
      <button :title="t('Every option of the bulk exchange')" @click="emit('advanced')">{{ t("Advanced Trading") }}</button>
      <button v-if="exchange" @click="openUrl(exchange)">{{ t("Exchange on the trade site") }} <AppIcon name="external-link" /></button>
    </div>
  </section>
</template>

<style scoped>
.market { padding: 0.2rem 0 0.4rem; }
h2 { margin: 0; color: #e8e2d0; font-size: 1.1em; }
.meta { margin: 0.15rem 0 0.5rem; color: #a59d8a; }
.price { margin: 0.2rem 0; display: flex; align-items: center; gap: 0.4rem; }
.price .label { color: #a59d8a; min-width: 7.5rem; }
.price b { color: #2fd6a6; font-size: 1.1em; }
.price b.down { color: #e05a4f; }
.price .volume { color: #e8e2d0; }
.source { margin: 0.4rem 0; color: #7d7564; font-size: 0.85em; }
.source a { color: inherit; text-decoration: underline dotted; cursor: pointer; }
.source a:hover { color: #d8b36a; }
.actions { margin-top: 0.5rem; display: flex; gap: 0.4rem; }
.actions button {
  background: #1e1a15; color: #e8e2d0; border: 1px solid #3a342a; border-radius: 4px;
  padding: 0.3rem 0.7rem; font: inherit; cursor: pointer;
}
.actions button:hover { border-color: #2fd6a6; }
.prices { margin-top: 0.4rem; border-top: 1px solid #3a342a; padding-top: 0.3rem; }
.prices .total { margin: 0 0 0.2rem; color: #c9c2ad; font-size: 0.85em; }
.prices .error { margin: 0; color: #ff8a7a; font-size: 0.85em; }
</style>
