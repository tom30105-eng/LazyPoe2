<script setup lang="ts">
// One side of the bulk exchange: what I want, or what I have, picked among the site's exchange items.
import { computed, nextTick, ref, watch } from "vue";
import { t } from "../i18n";
import { exchangeIcon, exchangeName, TRADE_DATA } from "../item/advanced-trade";

const props = defineProps<{ title: string; chosen: string[] }>();
const emit = defineEmits<{ change: [ids: string[]]; layout: [] }>();
const text = ref("");
const group = ref("");
/** What is typed among every item, or a whole category of the site. */
const found = computed(() => {
  const words = text.value.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length && !group.value) return [];
  return TRADE_DATA.exchange
    .filter((g) => !group.value || g.id === group.value)
    .flatMap((g) => g.entries)
    .filter(([, name]) => words.every((w) => name.toLowerCase().includes(w)));
});
const toggle = (id: string) => emit("change", props.chosen.includes(id) ? props.chosen.filter((x) => x !== id) : [...props.chosen, id]);
watch([() => found.value.length, () => props.chosen.length], () => nextTick(() => emit("layout")));
</script>

<template>
  <section class="side">
    <h3>{{ title }}</h3>
    <p v-if="!chosen.length" class="none">{{ t("Nothing chosen yet.") }}</p>
    <div v-else class="chosen">
      <button v-for="id in chosen" :key="id" type="button" class="chip" :title="t('Remove')" @click="toggle(id)">
        <img v-if="exchangeIcon(id)" :src="exchangeIcon(id)" alt="" />{{ exchangeName(id) }} <span aria-hidden="true">✕</span>
      </button>
    </div>
    <div class="line">
      <input type="search" :value="text" :placeholder="t('Find an item by name')" :aria-label="t('Find an item by name')" @input="text = ($event.target as HTMLInputElement).value" />
      <select :value="group" :aria-label="t('Category')" @change="group = ($event.target as HTMLSelectElement).value">
        <option value="">{{ t("Every category") }}</option>
        <option v-for="g in TRADE_DATA.exchange" :key="g.id" :value="g.id">{{ t(g.label) }}</option>
      </select>
    </div>
    <div v-if="found.length" class="found">
      <button v-for="[id, name] in found" :key="id" type="button" class="pick" :class="{ on: chosen.includes(id) }" :aria-pressed="chosen.includes(id)" @click="toggle(id)">
        <img v-if="exchangeIcon(id)" :src="exchangeIcon(id)" alt="" loading="lazy" /><span>{{ name }}</span>
      </button>
    </div>
    <p v-else-if="text.trim()" class="none">{{ t("No exchange item has these words.") }}</p>
  </section>
</template>

<style scoped>
h3 { margin: 0.5rem 0 0.2rem; font-size: 0.95em; color: #e8c477; }
.line { display: flex; gap: 0.3rem; margin-top: 0.25rem; }
.line input { flex: 1; min-width: 0; }
input, select, button { background: #17140f; color: #e8e2d0; border: 1px solid #3a342a; border-radius: 3px; padding: 0.15rem 0.35rem; font: inherit; font-size: 0.85em; }
select { max-width: 10em; }
button { cursor: pointer; }
.chosen { display: flex; flex-wrap: wrap; gap: 0.25rem; }
.chip { color: #2fd6a6; border-color: #2fd6a6; }
.found { display: grid; grid-template-columns: repeat(auto-fill, minmax(12em, 1fr)); gap: 0.15rem; margin-top: 0.25rem; max-height: 14em; overflow-y: auto; border: 1px solid #3a342a; border-radius: 3px; padding: 0.2rem; }
.pick { display: flex; align-items: center; gap: 0.3rem; text-align: left; border-color: transparent; }
.pick:hover, .pick:focus-visible, .chip:hover { border-color: #d8b36a; }
.pick.on { color: #2fd6a6; border-color: #2fd6a6; }
img { width: 1.4em; height: 1.4em; object-fit: contain; vertical-align: middle; flex: none; }
.none { margin: 0.2rem 0 0; color: #a59d8a; font-size: 0.8em; }
</style>
