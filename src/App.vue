<script setup lang="ts">
import { onMounted, onUnmounted } from "vue";
import { followSettingsTheme, followStoredTheme } from "./theme-sync";
import "./theme.css";
import AppTooltip from "./components/AppTooltip.vue";
import NoteView from "./views/NoteView.vue";
import MainView from "./views/MainView.vue";
import OverlayView from "./views/OverlayView.vue";
import LabelsView from "./views/LabelsView.vue";

// The overlay window loads index.html?view=overlay, the price labels index.html?view=labels.
const view = new URLSearchParams(window.location.search).get("view");
const isOverlay = view === "overlay";

// Screen notes may not read the settings nor listen to app events (capabilities/notes.json).
let releaseTheme: (() => void) | undefined;
let disposed = false;
onMounted(async () => {
  if (view === "note") { releaseTheme = followStoredTheme(); return; }
  releaseTheme = await followSettingsTheme(() => disposed);
});
onUnmounted(() => { disposed = true; releaseTheme?.(); });
</script>

<template>
  <NoteView v-if="view === 'note'" />
  <LabelsView v-else-if="view === 'labels'" />
  <OverlayView v-else-if="isOverlay" />
  <MainView v-else />
  <AppTooltip />
</template>

<style>
:root {
  font-family: Inter, Avenir, Helvetica, Arial, sans-serif;
  font-size: 15px;
  color: #e8e2d0;
  background-color: #14110e;
}
body { margin: 0; }
:root[lang="zh-TW"] {
  font-family: Inter, "Noto Sans CJK TC", "Microsoft JhengHei", "PingFang TC", sans-serif;
  line-break: strict;
  overflow-wrap: anywhere;
}
:root[lang="zh-TW"] button { white-space: normal; }
:root[lang="zh-TW"] :focus-visible { outline-offset: 2px; }

/* Scrollbars in the app's colours. */
::-webkit-scrollbar { width: 10px; height: 10px; }
::-webkit-scrollbar-track { background: #14110e; }
::-webkit-scrollbar-thumb { background: #3a342a; border-radius: 5px; border: 2px solid #14110e; }
::-webkit-scrollbar-thumb:hover { background: #6b604c; }
::-webkit-scrollbar-corner { background: #14110e; }
</style>
