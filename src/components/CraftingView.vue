<script lang="ts">
import type { ParsedItem as Item } from "../item/parser";
/** The saved craft shown, and the copied item it was opened over: found again after the price check. */
const shown: { over: Item | null; item: Item | null } = { over: null, item: null };
</script>

<script setup lang="ts">
// Advanced Crafting with its saved crafts: the item copied, or a saved craft in its place, or only
// the list when there is neither.
import { computed, nextTick, ref, shallowRef, watch } from "vue";
import AppIcon from "./AppIcon.vue";
import AdvancedCrafting from "./AdvancedCrafting.vue";
import SavedList from "./SavedList.vue";
import { modData } from "../mod-data";
import { gameName, language, t } from "../i18n";
import { prices, valueLabel } from "../prices";
import type { ParsedItem } from "../item/parser";
import { craftSessions, currentState, stepsCost } from "../item/craft-simulation";
import { INSTILLING } from "../item/craft-catalogue";
import { aboutCraft, itemLabel, mainMethod, openCraft, packCraft, type SavedEntry } from "../item/saved-work";

const props = defineProps<{ item: ParsedItem | null; units?: string[]; showChances?: boolean }>();
const emit = defineEmits<{ layout: []; back: [] }>();

const loaded = shallowRef<ParsedItem | null>(shown.over === props.item ? shown.item : null);
function show(item: ParsedItem | null) {
  loaded.value = item;
  Object.assign(shown, { over: props.item, item });
}
watch(() => props.item, () => show(null));
/** Currency-specific simulations aren't verified for Taiwanese copies yet (docs/zh-tw-spec.md): not simulated. */
const unsupported = computed(() => props.item?.language === "zh-TW");
const current = computed(() => loaded.value ?? (unsupported.value ? null : props.item));
const craft = ref<InstanceType<typeof AdvancedCrafting> | null>(null);

const session = computed(() => craft.value?.session);
/** The item as the steps leave it. */
const simulated = computed(() => (session.value ? currentState(session.value).item : current.value));
const about = computed(() => (session.value ? aboutCraft(session.value) : null));
const suggested = computed(() => {
  if (!session.value) return "";
  const method = mainMethod(session.value);
  return itemLabel(session.value.start.item) + (method ? `: ${method === INSTILLING ? t(method) : gameName(method)}` : "");
});
const pack = () => packCraft(craft.value!.session, craft.value!.draft());
/** The steps, or the marks of the one being prepared: the item alone can be copied again. */
function work(): string {
  if (!craft.value) return "";
  const { marks } = craft.value.draft();
  const { start, steps } = craft.value.session;
  return steps.length || marks.length ? JSON.stringify([start, steps, marks]) : "";
}
async function open(entry: SavedEntry) {
  const read = openCraft(entry.data, entry.version, modData);
  if (!read) return null;
  // Kept by its own item: the copied item's steps stay where they are.
  const { item } = read.session.start;
  craftSessions.set(item, read.session);
  show(item);
  await nextTick();
  await craft.value?.prepare(read.draft);
  return read.problems;
}
function cost(materials: { name: string; count: number }[]): string {
  if (!props.units?.length) return "";
  const { total, missing } = stepsCost([{ materials }], prices.snapshot?.values);
  if (!total) return t("price unknown");
  const price = valueLabel(total, props.units);
  return missing.length ? t("{price}, some prices missing", { price }) : price;
}
</script>

<template>
  <section class="crafting">
    <header class="item-head">
      <h2>{{ t("Advanced Crafting") }}</h2>
      <p v-if="simulated" class="meta">
        <template v-if="simulated.name">{{ simulated.name }} · </template>{{ simulated.baseLabel ?? gameName(simulated.baseType) }} · {{ t(simulated.rarity) }}<template v-if="simulated.itemLevel"> · ilvl {{ simulated.itemLevel }}</template>
      </p>
    </header>
    <SavedList kind="craft" :suggested="suggested" :about="about" :pack="pack" :work="work" :open="open" :cost="cost" :unfolded="!current" :leave="loaded && item ? t('Back to the copied item') : undefined" @leave="show(null)" @layout="emit('layout')" />
    <AdvancedCrafting v-if="current" ref="craft" :item="current" :units="units" :show-chances="showChances" :saved="!!loaded" @back="emit('back')" @layout="emit('layout')" />
    <template v-else>
      <p v-if="unsupported" class="unsupported">{{ language === "zh-TW" ? "進階工藝模擬尚未支援繁中客戶端複製的物品。" : "Advanced Crafting doesn't support items copied from the Taiwanese client yet." }}</p>
      <p v-else>{{ t("No item copied: open a saved craft above, or put the cursor over an item in the game and press the shortcut again.") }}</p>
      <p><button type="button" class="back" @click="emit('back')"><AppIcon name="chevron-left" /> {{ t("Close Advanced Crafting") }}</button></p>
    </template>
  </section>
</template>

<style scoped>
.crafting { color: #c9c2ad; }
h2 { margin: 0; font-size: 1.15em; color: #e8c477; }
p { margin: 0.4rem 0; font-size: 0.85em; line-height: 1.35; }
.meta { margin: 0.2rem 0; color: #a59d8a; font-size: 0.8em; }
.back { background: #1e1a15; color: #c9c2ad; border: 1px solid #3a342a; border-radius: 4px; padding: 0.2rem 0.6rem; font: inherit; cursor: pointer; }
.back:hover { border-color: #d8b36a; }
.back:focus-visible { outline: 2px solid #d8b36a; outline-offset: 1px; }
</style>
