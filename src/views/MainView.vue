<script setup lang="ts">
import AppIcon from "../components/AppIcon.vue";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { applyLanguage, t } from "../i18n";
import { debugState, watchDebugState } from "../debug";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import OptionsPanel from "../components/OptionsPanel.vue";
import ItemView from "../components/ItemView.vue";
import { scoreSkipped } from "../item/item-rules";
import TitleBar from "../components/TitleBar.vue";
import DonateBar from "../components/DonateBar.vue";
import CrashDialog from "../components/CrashDialog.vue";
import WhatsNew from "../components/WhatsNew.vue";
import HelpGuide from "../components/HelpGuide.vue";
import HelpPage from "../components/HelpPage.vue";
import NotepadPanel from "../components/NotepadPanel.vue";
import { createPlayedReturn } from "../wealth/played-return";
import WealthPanel from "../components/WealthPanel.vue";
import SpanishNote from "../components/SpanishNote.vue";
import { invoke } from "@tauri-apps/api/core";
import { applyStrikeRemoved, applyTextColors, getSettings, saveSettings, type Settings } from "../settings";
import { prices, refreshPrices } from "../prices";
import { marketName } from "../item/market";
import MarketView from "../components/MarketView.vue";
import type { ParsedItem } from "../item/parser";
import type { ItemCopyEvent } from "../events";
import { modData, modDataVersion, readItem, refreshModData } from "../mod-data";
import { profileRules, saveProfileRules } from "../profiles";

const item = ref<ParsedItem | null>(null);
// Each item shown: prices refreshed if they're over an hour old (one request at most).
watch(item, () => {
  if (settings.value?.prices) refreshPrices(settings.value.prices);
});
/** Currency, runes, essences…: their price (as in the overlay), not the crafting view. */
const market = computed(() => (item.value ? marketName(item.value, modData, prices.snapshot?.values) : undefined));
const error = ref<string | null>(null);
const pasted = ref("");
const settings = ref<Settings | null>(null);
/** Options view (gear button in the title bar) instead of the item tester. */
const optionsOpen = ref(false);
/** Help view ("?" in the title bar): each feature and how to use it. */
const helpOpen = ref(false);
const wealthOpen = ref(false);
const playedPending = ref(false);
const playedReturn = createPlayedReturn(
  (pending) => { playedPending.value = pending; },
  () => invoke("send_played", { windowAction: "return" }),
);
watch([wealthOpen, optionsOpen, helpOpen], () => playedReturn.cancel(), { flush: "sync" });
const notepadOpen = ref(false);
/** The note to open for editing (double-click on a screen note); `seq` refocuses the same note again. */
const noteToEdit = ref<{ index: number; seq: number }>();
function openNotepad(event?: { payload?: unknown }) {
  const index = event?.payload;
  if (typeof index === "number" && Number.isInteger(index) && index >= 0) noteToEdit.value = { index, seq: (noteToEdit.value?.seq ?? 0) + 1 };
  openedFrom = null;
  optionsOpen.value = false;
  helpOpen.value = false;
  wealthOpen.value = false;
  notepadOpen.value = true;
}
watch([optionsOpen, helpOpen, wealthOpen], (views) => { if (views.some(Boolean)) notepadOpen.value = false; });
/** The title bar's pin. */
const pinned = ref(false);
watch([optionsOpen, helpOpen], ([options, help]) => { if (options || help) wealthOpen.value = false; });
watch(optionsOpen, (open) => open && (helpOpen.value = false));
watch(helpOpen, (open) => open && (optionsOpen.value = false));
watch(() => settings.value?.language, applyLanguage, { immediate: true });
watch(() => settings.value?.textColors, applyTextColors, { immediate: true, deep: true });
watch(() => settings.value?.overlay.strikeRemoved, applyStrikeRemoved, { immediate: true });
/** Donors don't see the donate bar. */
const supporter = ref(true);
/** "I have a code" in the donate bar: options open on the donor code form. */
const enterCode = ref(false);
const refreshSupporter = async () => (supporter.value = await invoke<boolean>("supporter_status"));
function openCodeForm() {
  enterCode.value = true;
  optionsOpen.value = true;
}

/** Options or help opened from the overlay's buttons: "Back" goes back to the overlay. */
interface OpenedFrom {
  fromOverlay: boolean;
  wasVisible: boolean;
}
let openedFrom: OpenedFrom | null = null;
watch([optionsOpen, helpOpen], ([options, help]) => {
  if (options || help || !openedFrom) return;
  const hideMain = !openedFrom.wasVisible;
  openedFrom = null;
  invoke("back_to_overlay", { hideMain }).catch(() => {});
});

const itemText = ref("");
/** "This is my gear": the item saved in the settings, by hand only. */
async function saveGear(slot: string, text: string | null) {
  settings.value = await saveSettings({ myGear: { [slot]: text || null } });
}

/**
 * Shows an item. A copy in game (fromGame) keeps the options or help open: the overlay shows the
 * item, and the main window (often pinned on the options) stays where it was, the item ready behind.
 */
function showItem(text: string, fromGame = false) {
  if (!fromGame) {
    openedFrom = null;
    optionsOpen.value = false;
  }
  itemText.value = text;
  item.value = readItem(text);
  error.value = item.value ? null : t("This text is not a Path of Exile 2 item.");
}

let unlisten: UnlistenFn | undefined;
let unlistenSettings: UnlistenFn | undefined;
let unlistenOptions: UnlistenFn | undefined;
let unlistenHelp: UnlistenFn | undefined;
let unlistenNotepad: UnlistenFn | undefined;
let unlistenSearch: UnlistenFn | undefined;
/** A search for the options, from a line of the overlay (a new object each time, so it runs again). */
const optionsSearch = ref<{ text: string } | null>(null);
function dismissMainView() {
  playedReturn.cancel();
  notepadOpen.value = false;
  // Clear the return route first: closing must never reopen an overlay.
  openedFrom = null;
  optionsOpen.value = false;
  helpOpen.value = false;
  enterCode.value = false;
  optionsSearch.value = null;
}
onMounted(async () => {
  watchDebugState();
  try {
    settings.value = await getSettings();
    refreshPrices(settings.value.prices);
    refreshModData();
    refreshSupporter();
    unlistenSettings = await listen<Settings>("settings-changed", ({ payload }) => {
      settings.value = payload;
      refreshSupporter();
      refreshPrices(payload.prices);
    });
    unlistenHelp = await listen<OpenedFrom | null>("open-help", ({ payload }) => {
      helpOpen.value = true;
      openedFrom = payload?.fromOverlay ? payload : null;
    });
    unlistenOptions = await listen<OpenedFrom | null>("open-options", ({ payload }) => {
      openedFrom = payload?.fromOverlay ? payload : null;
      optionsOpen.value = true;
      enterCode.value = false;
    });
    unlistenNotepad = await listen("open-notepad", openNotepad);
    unlistenSearch = await listen<string>("options-search", ({ payload }) => (optionsSearch.value = { text: payload }));
    unlisten = await listen<ItemCopyEvent>("item-copy", ({ payload }) => {
      if (payload.status === "copied") showItem(payload.text, true);
      else error.value = payload.error;
    });
  } catch {
    // Running in a plain browser (frontend development): no Tauri events.
  }
});
onUnmounted(() => {
  playedReturn.cancel();
  unlisten?.();
  unlistenSettings?.();
  unlistenOptions?.();
  unlistenHelp?.();
  unlistenSearch?.();
  unlistenNotepad?.();
});
</script>

<template>
  <div class="window">
  <TitleBar
    :played-pending="playedPending"
    @closing="dismissMainView"
    @abandon-played="playedReturn.cancel()"
    @pinned="(on) => (pinned = on)"
    :options-open="optionsOpen"
    :help-open="helpOpen"
    :back-open="wealthOpen || notepadOpen"
    @toggle-options="optionsOpen = !optionsOpen; enterCode = false"
    @toggle-help="helpOpen = !helpOpen"
    @back="wealthOpen = false; notepadOpen = false"
  />
  <main class="container">
    <!-- Wealth and Notepad are left through the title bar's back arrow, so their buttons only show elsewhere. -->
    <template v-if="!wealthOpen && !notepadOpen">
    <button class="wealth-access" @click="wealthOpen = true; optionsOpen = false; helpOpen = false"><AppIcon name="vault" /> {{ t("Wealth") }}</button>
    <button class="wealth-access" @click="openNotepad()"><AppIcon name="notebook-pen" /> {{ t("Notepad") }}</button>
    </template>
    <NotepadPanel v-if="notepadOpen && settings" :settings="settings" :focus-note="noteToEdit" @saved="settings = $event" />
    <WealthPanel v-else-if="wealthOpen" :settings="settings" :pinned="pinned" @played-sending="playedReturn.begin()" @played-finished="playedReturn.finish()" @chat-options="optionsSearch = { text: t('Send /played') }; optionsOpen = true" />
    <template v-else>
    <div v-if="debugState.recording" class="recording-banner">
      <span class="dot"></span> {{ t("Recording a problem") }}
      <button @click="optionsOpen = true">{{ t("Options") }}</button>
    </div>
    <template v-if="optionsOpen">
      <h1 class="options-title">{{ t("Options") }}</h1>
      <OptionsPanel :start-unlock="enterCode" :start-search="optionsSearch" />
    </template>
    <HelpPage v-else-if="helpOpen" :settings="settings" @open-options="optionsOpen = true" />
    <template v-else>
    <HelpGuide v-if="!item" :settings="settings" @open-options="optionsOpen = true" @open-help="helpOpen = true" />
    <details v-else class="guide-folded">
      <summary>{{ t("What LazyPoe2 does") }}</summary>
      <HelpGuide :settings="settings" @open-options="optionsOpen = true" @open-help="helpOpen = true" />
    </details>

    <p v-if="error" class="error">{{ error }}</p>
    <MarketView
      v-if="item && market"
      :item="item"
      :name="market"
      :units="settings?.prices?.units"
      :league="prices.snapshot?.league ?? 'Standard'"
      :sellers="false"
      :options="settings?.trade"
    />
    <ItemView v-else-if="item" :item="item" currency-bar :default-currencies="settings?.defaultCurrencies" :multi-currency="settings?.currencyMulti" :show-chances="settings?.showChances"
      :price-units="settings?.prices?.enabled ? settings.prices.units : []"
      :rules="profileRules(settings)"
      :score-levels="settings?.itemCheck?.showScore && !scoreSkipped(item, settings.itemCheck.scoreSkip) ? settings?.itemCheck?.levels : undefined"
      :my-gear="settings?.myGear"
      :item-text="itemText"
      :compare="settings?.itemCheck?.compare !== false"
      @rules="async (r) => (settings = await saveProfileRules(r))"
      @save-gear="saveGear"
      :weapon-sets="settings?.itemCheck?.weaponSets"
      :active-set="settings?.itemCheck?.activeSet" />

    <details class="debug">
      <summary>{{ t("Test without the game: paste item text") }}</summary>
      <textarea v-model="pasted" rows="10" :placeholder="t('Paste the text copied with Ctrl+C')"></textarea>
      <button @click="showItem(pasted)">{{ t("Parse") }}</button>
    </details>
    <p class="hint data">{{ t("Mod data: RePoE PoE2 {version} ({date})", { version: modDataVersion.version, date: modDataVersion.date }) }}</p>
    </template>
    </template>
  </main>
  <DonateBar v-if="!supporter" @enter-code="openCodeForm" />
  <WhatsNew />
  <SpanishNote />
  <CrashDialog />
  </div>
</template>

<style scoped>
.wealth-access { background:#3a342a; color:#e8e2d0; border:1px solid #6b604c; border-radius:3px; padding:.35rem .85rem; margin-bottom:.75rem; font:inherit; cursor:pointer; }
.wealth-access:hover { border-color:#8a7c60; }
.wealth-access:focus-visible { outline:2px solid #d8b36a; outline-offset:3px; }
/* The title bar stays put; only the content scrolls. */
.window { display: flex; flex-direction: column; height: 100vh; border: 1px solid #2a251e; box-sizing: border-box; }
.container { flex: 1; overflow-y: auto; padding: 1rem 1.5rem; }
.hint { color: #a59d8a; margin: 0 0 0.4rem; }
.recording-banner {
  display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.6rem; padding: 0.35rem 0.7rem;
  border: 1px solid #e0574a; background: #2a1210; color: #ff8a7e; border-radius: 4px;
}
.recording-banner button { margin-left: auto; background: #3a1512; color: #ff8a7e; border: 1px solid #e0574a; padding: 0.1rem 0.6rem; cursor: pointer; }
.recording-banner .dot { width: 0.6em; height: 0.6em; border-radius: 50%; background: #ff4b3e; animation: blink 1.2s infinite; }
@keyframes blink { 50% { opacity: 0.25; } }
.update-banner {
  display: flex; align-items: center; gap: 0.6rem; margin-bottom: 0.6rem; padding: 0.4rem 0.7rem;
  border: 1px solid #2fd6a6; border-radius: 4px; background: #10302a; color: #e8e2d0;
}
.update-banner button { background: #2fd6a6; color: #0f0d0a; border: none; padding: 0.2rem 0.7rem; cursor: pointer; }
.error { color: #e07a5f; }
.guide-folded { color: #a59d8a; margin-bottom: 0.6rem; }
.guide-folded summary { cursor: pointer; margin-bottom: 0.4rem; }
.data { margin-top: 1rem; font-size: 0.85em; opacity: 0.8; }
.options-title { font-size: 1.25rem; color: #d8b36a; margin: 0 0 0.4rem; }
.debug { margin-top: 1.5rem; color: #a59d8a; }
.debug textarea { width: 100%; margin: 0.5rem 0; background: #1e1a15; color: #e8e2d0; border: 1px solid #3a342a; }
.debug button { background: #3a342a; color: #e8e2d0; border: 1px solid #6b604c; padding: 0.3rem 0.8rem; cursor: pointer; }
</style>
