<script setup lang="ts">
// Finds a modifier among every stat of the trade site, and adds it to a group of the search.
import { computed, nextTick, ref, watch } from "vue";
import { t } from "../i18n";
import { findStats, TRADE_DATA } from "../item/advanced-trade";

const PAGE = 20;
const emit = defineEmits<{ add: [id: string]; layout: [] }>();
const text = ref("");
const group = ref("");
const limit = ref(PAGE);
const results = computed(() => findStats(text.value, group.value, limit.value));
watch([text, group], () => (limit.value = PAGE));
watch(() => results.value.found.length, () => nextTick(() => emit("layout")));
function add(id: string) {
  emit("add", id);
  text.value = "";
}
</script>

<template>
  <div class="picker">
    <div class="line">
      <input
        type="search" :value="text" :placeholder="t('Add a modifier: fire resistance, empty prefix…')" :aria-label="t('Add a modifier')"
        @input="text = ($event.target as HTMLInputElement).value"
      />
      <select :value="group" :aria-label="t('Kind of modifier')" @change="group = ($event.target as HTMLSelectElement).value">
        <option value="">{{ t("Every kind") }}</option>
        <option v-for="g in TRADE_DATA.statGroups" :key="g.id" :value="g.label">{{ t(g.label) }}</option>
      </select>
    </div>
    <ul v-if="results.total" class="found">
      <li v-for="s in results.found" :key="s.id + s.text">
        <button type="button" class="stat" @click="add(s.id)"><span class="kind">{{ t(s.group) }}</span><span class="stat-text">{{ s.text }}</span></button>
      </li>
      <li v-if="results.total > results.found.length">
        <button type="button" class="more" @click="limit += PAGE * 3">{{ t("Show more ({shown} of {total})", { shown: results.found.length, total: results.total }) }}</button>
      </li>
    </ul>
    <p v-else-if="text.trim()" class="none">{{ t("No modifier of the trade site has these words.") }}</p>
  </div>
</template>

<style scoped>
.line { display: flex; gap: 0.3rem; }
.line input { flex: 1; min-width: 0; }
input, select, button { background: #17140f; color: #e8e2d0; border: 1px solid #3a342a; border-radius: 3px; padding: 0.15rem 0.35rem; font: inherit; font-size: 0.85em; }
select { max-width: 8.5em; }
.found { list-style: none; margin: 0.2rem 0 0; padding: 0; max-height: 15em; overflow-y: auto; border: 1px solid #3a342a; border-radius: 3px; }
.stat { display: flex; align-items: baseline; gap: 0.4rem; width: 100%; text-align: left; border-color: transparent; background: transparent; cursor: pointer; }
.stat:hover, .stat:focus-visible { border-color: #d8b36a; background: #2a251c; }
.stat-text { white-space: pre-line; overflow-wrap: anywhere; min-width: 0; }
.kind { flex: none; width: 5.6em; color: #d8b36a; font-size: 0.85em; }
.more { width: 100%; cursor: pointer; color: #c9c2ad; }
.none { margin: 0.2rem 0 0; color: #a59d8a; font-size: 0.8em; }
</style>
