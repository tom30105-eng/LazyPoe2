<script setup lang="ts">
// Startup and how to open the LazyPoe2 window: hot corner (the shortcut is in the Shortcuts section).
import { onMounted, onUnmounted, ref } from "vue";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getSettings, saveSettings, type Settings } from "../settings";
import { language, t } from "../i18n";
import { normalizeTheme } from "../theme";
import ZhTwPreviewSettings from "./ZhTwPreviewSettings.vue";
import LanguagePicker from "./LanguagePicker.vue";

const settings = ref<Settings | null>(null);

async function toggleQuitWithGame() {
  if (!settings.value) return;
  settings.value = await saveSettings({ quitWithGame: !settings.value.quitWithGame });
}

async function update(change: Partial<Settings["hotCorner"]>) {
  if (!settings.value) return;
  settings.value = await saveSettings({ hotCorner: change });
}

function setDelay(e: Event) {
  const seconds = Number((e.target as HTMLInputElement).value);
  if (Number.isFinite(seconds)) update({ delayMs: Math.round(Math.min(10, Math.max(0.3, seconds)) * 1000) });
}

let unlisten: UnlistenFn | undefined;
onMounted(async () => {
  settings.value = await getSettings().catch(() => null);
  if (!settings.value) return;
  unlisten = await listen<Settings>("settings-changed", ({ payload }) => (settings.value = payload));
});
onUnmounted(() => unlisten?.());
</script>

<template>
  <section v-if="settings" class="window-settings">
    <h2>{{ t("Theme") }}</h2>
    <label>{{ t("Theme") }}
      <select class="theme-select" :value="normalizeTheme(settings.theme)" @change="saveSettings({ theme: ($event.target as HTMLSelectElement).value as Settings['theme'] })">
        <option value="amethyst">{{ t("Amethyst and gold") }}</option>
        <option value="minimal">{{ t("Minimal") }}</option>
      </select>
    </label>
    <p class="help">{{ t("Changes all windows immediately. Screen note styles and item colors stay yours.") }}</p>
    <h2>{{ t("Language") }}</h2>
    <LanguagePicker />
    <p v-if="settings?.language === 'es'" class="help">{{ t("The names of items, currencies and modifiers stay in English for now.") }}</p>
    <p class="help">{{ t("Items copied from a French game client are read too, whatever this setting.") }}</p>

    <ZhTwPreviewSettings v-if="language === 'zh-TW'" />
    <template v-if="settings">
    <h2 class="next">{{ t("Startup and window") }}</h2>
    <label class="check startup">
      <input type="checkbox" disabled />
      <span>
        <span class="name">{{ t("Start with Windows") }}</span>
        <span class="help">{{ t("Off") }}</span>
      </span>
    </label>
    <label class="check">
      <input type="checkbox" :checked="settings.quitWithGame" @change="toggleQuitWithGame" />
      <span>
        <span class="name">{{ t("Quit LazyPoe2 when Path of Exile 2 closes") }}</span>
        <span class="help">{{ t("After the game has run, LazyPoe2 quits once it stays closed for 10 seconds, so a restart doesn't count.") }}</span>
      </span>
    </label>
    <label class="check">
      <input type="checkbox" :checked="settings.hotCorner.enabled" @change="update({ enabled: !settings.hotCorner.enabled })" />
      <span>
        <span class="name">{{ t("Hot corner") }}</span>
        <span class="help">{{ t("Keep the mouse in a corner of any screen to open LazyPoe2.") }}</span>
      </span>
    </label>
    <div class="options" :class="{ off: !settings.hotCorner.enabled }">
      <div class="corner">
        <button :class="{ on: settings.hotCorner.corner === 'topLeft' }" @click="update({ corner: 'topLeft' })">{{ t("↖ Top left") }}</button>
        <button :class="{ on: settings.hotCorner.corner === 'topRight' }" @click="update({ corner: 'topRight' })">{{ t("Top right ↗") }}</button>
      </div>
      <label class="delay">
        {{ t("After") }}
        <input type="number" min="0.3" max="10" step="0.1" :value="settings.hotCorner.delayMs / 1000" @change="setDelay" />
        s
      </label>
      <label class="check">
        <input type="checkbox" :checked="settings.hotCorner.inGame" @change="update({ inGame: !settings.hotCorner.inGame })" />
        <span class="help">{{ t("Also while the game is in front") }}</span>
      </label>
    </div>
    <p class="help">{{ t("You can also set a shortcut to open the window, under Shortcuts, or click the tray icon.") }}</p>
    </template>
  </section>
</template>

<style scoped>
.theme-select { background:#211c16; color:#e8e2d0; border:1px solid #6b604c; border-radius:3px; padding:.35rem .5rem; margin-left:.5rem; max-width:100%; }
.theme-select:focus-visible { outline:2px solid #c9aa71; outline-offset:2px; }
.window-settings { margin-top: 1.2rem; }
h2 { font-size: 1.1rem; color: #d8b36a; margin: 0 0 0.4rem; }
h2.next { margin-top: 1rem; }
.language { background: #1e1a15; color: #e8e2d0; border: 1px solid #3a342a; padding: 0.25rem 0.5rem; margin-bottom: 0.2rem; }
.startup { margin-bottom: 0.6rem; }
.check { display: flex; align-items: center; gap: 0.5rem; cursor: pointer; }
.name { display: block; color: #e8e2d0; }
.help { display: block; color: #8a8170; font-size: 0.85em; }
.options { display: flex; flex-wrap: wrap; align-items: center; gap: 0.8rem; margin: 0.4rem 0 0.4rem 1.6rem; }
.options.off { opacity: 0.45; }
.corner { display: flex; }
button { background: #3a342a; color: #e8e2d0; border: 1px solid #6b604c; padding: 0.25rem 0.8rem; cursor: pointer; }
.corner button + button { border-left: none; }
button.on { background: #10302a; border-color: #2fd6a6; color: #2fd6a6; }
.delay { color: #c9c2ad; }
.delay input { width: 4rem; background: #1e1a15; color: #e8e2d0; border: 1px solid #3a342a; padding: 0.15rem 0.3rem; }
</style>
