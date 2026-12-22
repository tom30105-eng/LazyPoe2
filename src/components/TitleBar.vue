<!-- Lucide icons: ISC / Feather MIT; see public/lucide-LICENSE.txt. -->
<script setup lang="ts">
import AppIcon from "./AppIcon.vue";
// Title bar of the main window, which has no system frame (decorations: false).
// Dragging the bar moves the window; double-clicking it maximises.
import { closeOptionsWindow, onOutsideFocus } from "../options-window";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getVersion } from "@tauri-apps/api/app";
import { getCurrentWindow } from "@tauri-apps/api/window";
import LanguagePicker from "./LanguagePicker.vue";
import icon from "../assets/app-icon.png";
import { t } from "../i18n";
import { invoke } from "@tauri-apps/api/core";

// backOpen: a view without its own title bar button (Wealth, Notepad) is open; the back arrow closes it.
const props = defineProps<{ optionsOpen?: boolean; helpOpen?: boolean; backOpen?: boolean; playedPending?: boolean }>();
const emit = defineEmits<{ toggleOptions: []; toggleHelp: []; back: []; closing: []; abandonPlayed: []; pinned: [on: boolean] }>();

const edition = __EDITION__;
const version = ref("");
/** "Beta 1.2.3" on the beta branch, "1.2.3" on main; whichever part is missing is left out. */
const release = computed(() => [edition, version.value].filter(Boolean).join(" "));
onMounted(async () => {
  try {
    version.value = await getVersion();
  } catch {
    // The browser demo has no application version.
  }
});
const showWhatsNew = () => window.dispatchEvent(new Event("show-whats-new"));
const win = () => getCurrentWindow();
/** Pinned: the window stays above the game (and every other window) until unpinned. */
const pinned = ref(false);
watch(pinned, (on) => emit("pinned", on));
async function togglePin() {
  pinned.value = !pinned.value;
  await win().setAlwaysOnTop(pinned.value);
}
const minimize = () => { emit("abandonPlayed"); return win().minimize(); };
const toggleMaximize = () => win().toggleMaximize();
// Closing hides the window to the tray (handled in tray.rs): it comes back unpinned.
async function unpin() {
  if (!pinned.value) return;
  pinned.value = false;
  await win().setAlwaysOnTop(false);
}
async function close() {
  await closeOptionsWindow(() => emit("closing"), unpin, () => win().close());
}
let unlistenGame: UnlistenFn | undefined;
onMounted(async () => {
  unlistenGame = await listen("outside-focused", () => {
    // Ignore a queued notification once this webview has already regained focus.
    if (document.hasFocus()) return;
    // /played temporarily gives the game focus; preserve Wealth and its result.
    if (props.playedPending) {
      invoke("send_played", { windowAction: "hide" }).catch(() => {});
      return;
    }
    onOutsideFocus(pinned.value, close);
  });
});
onUnmounted(() => unlistenGame?.());
</script>

<template>
  <header class="titlebar" data-tauri-drag-region>
    <img :src="icon" alt="" class="icon" data-tauri-drag-region />
    <div class="title" data-tauri-drag-region>LazyPoe2 TW Dev<template v-if="release"> - <button
      type="button"
      class="release"
      :class="{ edition }"
      :title="t('What\'s new')"
      :aria-label="t('What\'s new')"
      @click="showWhatsNew"
    >{{ release }}</button></template><LanguagePicker compact /></div>
    <div class="buttons">
      <button
        v-if="backOpen"
        class="back on"
        :title="t('Back')"
        :aria-label="t('Back')"
        @click="$emit('back')"
      >
        <AppIcon name="chevron-left"/>
      </button>
      <button
        class="help"
        :class="{ on: helpOpen }"
        :title="t(helpOpen ? 'Back' : 'Help')"
        :aria-label="t(helpOpen ? 'Back' : 'Help')"
        @click="$emit('toggleHelp')"
      >
        <AppIcon v-if="!helpOpen" name="circle-question-mark" class="big"/>
        <AppIcon v-else name="chevron-left"/>
      </button>
      <button
        class="gear"
        :class="{ on: optionsOpen }"
        :title="t(optionsOpen ? 'Back' : 'Options')"
        :aria-label="t(optionsOpen ? 'Back' : 'Options')"
        @click="$emit('toggleOptions')"
      >
        <AppIcon v-if="!optionsOpen" name="settings" class="big"/>
        <AppIcon v-else name="chevron-left"/>
      </button>
      <button
        class="pin"
        :class="{ on: pinned }"
        :title="t(pinned ? 'Unpin (other windows can cover it again)' : 'Pin: keep this window above the game')"
        :aria-label="t('Pin')"
        @click="togglePin"
      >
        <AppIcon :name="pinned ? 'pin-off' : 'pin'" class="big"/>
      </button>
      <button :title="t('Minimize')" :aria-label="t('Minimize')" @click="minimize">
        <AppIcon name="minus"/>
      </button>
      <button :title="t('Maximize')" :aria-label="t('Maximize')" @click="toggleMaximize">
        <AppIcon name="maximize"/>
      </button>
      <button class="close" :title="t('Close to the tray')" :aria-label="t('Close')" @click="close">
        <AppIcon name="x"/>
      </button>
    </div>
  </header>
</template>

<style scoped>
button.release {
  display: inline; width: auto; height: auto; padding: 0 0.15em; margin: 0 -0.15em;
  font: inherit; letter-spacing: inherit; color: inherit; border-radius: 3px;
  white-space: nowrap;
}
button.release.edition { color: #2fd6a6; }
button.release:hover { background: #2a251e; }
button.release:focus-visible { outline: 1px solid currentColor; outline-offset: 2px; }
.titlebar {
  display: flex; align-items: center; gap: 0.5rem; height: 2.4rem; flex: none;
  padding-left: 0.7rem; background: #0f0d0a; border-bottom: 1px solid #2a251e; user-select: none;
}
.icon { width: 1.3rem; height: 1.3rem; }
.title { display: flex; align-items: center; gap: .35rem; flex: 1; color: #d8b36a; font-weight: 600; letter-spacing: 0.02em; }
.buttons { display: flex; height: 100%; }
button {
  width: 2.9rem; height: 100%; display: flex; align-items: center; justify-content: center;
  background: none; border: none; color: #a59d8a; cursor: pointer;
}
button:hover { background: #2a251e; color: #e8e2d0; }
button.close:hover { background: #b3302a; color: #fff; }
button.gear.on, .help.on, .back.on { color: #d8b36a; }
button.pin.on { color: #2fd6a6; }
button.pin.on svg { fill: none; }
svg.lucide-icon { width: 0.75rem; height: 0.75rem; fill: none; stroke: currentColor; stroke-width: 2; }
svg.big { width: 1.05rem; height: 1.05rem; }
</style>
