<script setup lang="ts">
// The listings of a trade site search: price, age, seller, the listed item on request, and
// a link to the trade site. The price check and Advanced Trading show the same.
import { computed, nextTick, ref } from "vue";
import { openUrl } from "@tauri-apps/plugin-opener";
import AppIcon from "./AppIcon.vue";
import { t } from "../i18n";
import { hasScores, listingLinePoints, listingScore, verdict, type ItemRules } from "../item/item-rules";
import { age, currencyIcon, currencyName } from "../item/listing";
import type { ListingItem } from "../item/listing-item";
import { sellerQuery, type Listing } from "../item/trade-listing";
import { tradeUrl } from "../item/trade";

const props = defineProps<{
  listings: Listing[];
  league: string;
  /** The search as it is now, to open one seller's listings on the trade site. */
  query: () => object;
  /** Item check rules with points: each listing gets its gear score. */
  rules?: ItemRules;
  itemClass?: string;
  /** Verdicts the listings are coloured by (undefined: not coloured). */
  scoreLevels?: { min: number | null; max?: number | null; label: string; color?: string; listing?: string }[];
}>();
const emit = defineEmits<{ layout: [] }>();

/** A listing's gear score (undefined: no points apply, or the score is off). */
const scoreOf = (l: { item?: ListingItem }) => (props.rules && l.item ? listingScore(l.item.sections, props.itemClass ?? "", props.rules) : undefined);
/** Each line's points of a listing (for the opened item). */
const linePoints = (l: { item?: ListingItem }) => (props.rules && l.item ? listingLinePoints(l.item.sections, props.itemClass ?? "", props.rules) : []);
const showScores = computed(() => !!props.rules && hasScores(props.rules));
/** A listing's verdict (its colour; the worst one dimmed, the best one highlighted). */
const verdictOf = (l: { item?: ListingItem }) => {
  const s = scoreOf(l);
  return s === undefined || !props.scoreLevels ? undefined : verdict(s, props.scoreLevels);
};
function scoreClass(l: { item?: ListingItem }) {
  const v = verdictOf(l);
  return v ? { high: v.listing === "highlight", dim: v.listing === "dim" } : {};
}
/** The verdict's colour on the score badge and the row. */
function scoreStyle(l: { item?: ListingItem }) {
  const v = verdictOf(l);
  return v ? { "--verdict": v.color } : {};
}

/** The listings whose item is shown under their row. */
const opened = ref<Record<string, boolean>>({});
function toggleItem(l: Listing) {
  opened.value[l.id] = !opened.value[l.id];
  nextTick(() => emit("layout"));
}

/**
 * One listing on the trade site: the trade site can't open a single listing, so the search is
 * opened limited to its seller (their item first).
 */
const openListing = (l: Listing) => openUrl(tradeUrl(sellerQuery(props.query(), l.account), props.league));
</script>

<template>
  <table class="listings">
    <template v-for="l in listings" :key="l.id">
    <tr :class="{ open: opened[l.id], ...scoreClass(l) }" :style="scoreStyle(l)">
      <td v-if="showScores" class="score" :title="verdictOf(l) ? `${t(verdictOf(l)!.label)} · ${t('Gear score of this listing, by your item check points')}` : t('Gear score of this listing, by your item check points')">{{ scoreOf(l) ?? "–" }}</td>
      <td class="amount">{{ l.amount ?? "–" }}</td>
      <td class="currency">
        <template v-if="l.amount === undefined">{{ t("No price") }}</template>
          <template v-else><img v-if="currencyIcon(l.currency)" :src="currencyIcon(l.currency)" alt="" />{{ currencyName(l.currency) }}</template>
      </td>
      <td class="age">{{ age(l.indexed) }}</td>
      <td class="seller" :title="l.seller">
        <span v-if="l.instant" class="instant" :title="t('Instant Buyout')">⚡</span>{{ l.seller }}
      </td>
      <td class="go">
        <button
          v-if="l.item"
          class="see"
          :class="{ on: opened[l.id] }"
          :title="t(opened[l.id] ? 'Hide the item' : 'Show the item')"
          @click="toggleItem(l)"
        >
          <AppIcon name="eye" style="width:13px;height:13px" />
        </button>
        <button
          :title="t('Open on the trade site, to see the item')"
          @click="openListing(l)"
        >
          <AppIcon name="external-link" />
        </button>
      </td>
    </tr>
    <tr v-if="opened[l.id] && l.item" class="item">
      <td :colspan="showScores ? 6 : 5">
        <div class="listed">
          <p class="title">
            <span v-if="l.item.name">{{ l.item.name }} · </span>{{ l.item.base }}
            <span v-if="l.item.ilvl" class="ilvl">{{ t("ilvl {n}", { n: l.item.ilvl }) }}</span>
          </p>
          <p v-if="l.note" class="prop">{{ t("Seller's note: {note}", { note: l.note }) }}</p>
          <p v-for="(p, i) in l.item.properties" :key="'p' + i" class="prop">{{ p }}</p>
          <p v-if="scoreOf(l) !== undefined" class="listed-score" :style="scoreStyle(l)">
            {{ t("Gear score") }} {{ scoreOf(l) }}<template v-if="verdictOf(l)"> · {{ t(verdictOf(l)!.label) }}</template>
          </p>
          <div v-for="(s, si) in l.item.sections" :key="s.kind" class="mods" :class="s.kind">
            <p v-for="(m, i) in s.lines" :key="i">
              <span v-if="m.tier" class="tier">{{ m.tier }}</span>{{ m.text }}
              <span v-if="linePoints(l)[si]?.[i] != null" class="pts">+{{ linePoints(l)[si][i] }}</span>
            </p>
          </div>
          <p v-if="l.item.corrupted" class="corrupted">{{ t("Corrupted") }}</p>
        </div>
      </td>
    </tr>
    </template>
  </table>
</template>

<style scoped>
.listings { width: 100%; border-collapse: collapse; font-size: 0.85em; }
td { padding: 0.12rem 0.25rem; border-bottom: 1px solid #241f18; color: #c9c2ad; }
.amount { text-align: right; color: #e8e2d0; font-weight: 600; width: 3.5rem; }
.currency { white-space: nowrap; }
.currency img { width: 1.4em; height: 1.4em; vertical-align: middle; margin-right: 0.25rem; }
.age { color: #8a8170; white-space: nowrap; }
.seller { max-width: 9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #a59e8a; }
.instant { margin-right: 0.2rem; }
.go { width: 5rem; text-align: right; white-space: nowrap; }
.go button { vertical-align: middle; line-height: 1; }
.go .see { color: #a59e8a; padding: 0.1rem 0.3rem; }
.go .see.on { color: #e8c477; border-color: #6b5a2e; }
tr.open td { border-bottom-color: transparent; }
tr.item td { padding: 0 0.25rem 0.35rem; }
.listed { background: #15120e; border: 1px solid #3a342a; border-radius: 3px; padding: 0.3rem 0.45rem; }
.listed p { margin: 0; line-height: 1.35; }
.listed .title { color: #e8c477; font-weight: 600; }
.listed .ilvl { margin-left: 0.4rem; color: #8a8170; font-weight: 400; font-size: 0.9em; }
.listed .prop { color: #a59e8a; font-size: 0.95em; }
.listed .mods { margin-top: 0.2rem; padding-top: 0.2rem; border-top: 1px solid #2a251e; color: var(--current-mods, #8888ff); }
.listed .mods.implicit, .listed .mods.enchant, .listed .mods.rune { color: #b9b4ff; }
.listed .mods.fractured { color: #c8a36a; }
.listed .mods.desecrated { color: #c58ad8; }
.listed .tier { margin-right: 0.35rem; font-size: 0.8em; color: #8a8170; border: 1px solid #3a342a; border-radius: 3px; padding: 0 0.2rem; }
.listed .corrupted { margin-top: 0.2rem; color: #e05a4f; }
.go button + button { margin-left: 0.2rem; }
.go button { background: #1e1a15; color: #2fd6a6; border: 1px solid #3a342a; border-radius: 3px; cursor: pointer; font: inherit; padding: 0 0.35rem; }
td.score {
  --c: var(--verdict, #8fc8e8);
  color: var(--c); font-size: 0.85em; font-weight: 700; text-align: center; padding: 0 0.3em;
  border: 1px solid var(--c); border-radius: 3px; background: color-mix(in srgb, var(--c) 15%, transparent);
}
tr.high { background: color-mix(in srgb, var(--verdict) 10%, transparent); }
tr.dim { opacity: 0.45; }
.listed-score { margin: 0.1rem 0 0.2rem; color: var(--verdict, #8fc8e8); font-weight: 600; }
.listed .pts { color: #8fc8e8; font-size: 0.85em; margin-left: 0.4em; }
</style>
