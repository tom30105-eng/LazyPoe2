<script setup lang="ts">
import AppIcon from "./AppIcon.vue";
// The developer's note about the Spanish version (see spanish-note.ts). Main window only.
import { nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { openUrl } from "@tauri-apps/plugin-opener";
import { SPANISH_NOTE as note } from "../i18n-es";
import { DISCORD_URL, DONATE_URL } from "../links";
import { spanishNoteOpen } from "../spanish-note";

const dialog = ref<HTMLElement>();
let before: HTMLElement | null = null;
const close = () => (spanishNoteOpen.value = false);
function onKey(e: KeyboardEvent) {
  if (!spanishNoteOpen.value) return;
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    close();
  } else if (e.key === "Tab") {
    // The focus stays in the dialog.
    const buttons = [...(dialog.value?.querySelectorAll("button") ?? [])];
    const from = buttons.indexOf(document.activeElement as HTMLButtonElement);
    e.preventDefault();
    buttons[(from + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus();
  }
}
watch(spanishNoteOpen, async (open) => {
  if (open) before = document.activeElement as HTMLElement | null;
  await nextTick();
  if (open) dialog.value?.focus();
  else before?.focus();
});
onMounted(() => window.addEventListener("keydown", onKey, true));
onUnmounted(() => window.removeEventListener("keydown", onKey, true));
</script>

<template>
  <div v-if="spanishNoteOpen" class="backdrop" @click.self="close">
    <div ref="dialog" class="dialog" role="dialog" aria-modal="true" aria-labelledby="spanish-note-title" lang="es" tabindex="-1">
      <h2 id="spanish-note-title">{{ note.title }}</h2>
      <p v-for="text in note.paragraphs" :key="text">{{ text }}</p>
      <div class="buttons">
        <button @click="openUrl(DISCORD_URL)">{{ note.discord }} <AppIcon name="external-link" /></button>
        <button @click="openUrl(DONATE_URL)">{{ note.support }} <AppIcon name="external-link" /></button>
        <button class="accent" @click="close">{{ note.close }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* As WhatsNew.vue. */
.backdrop { position: fixed; inset: 0; z-index: 890; background: rgba(0, 0, 0, 0.55); display: flex; align-items: center; justify-content: center; }
.dialog {
  box-sizing: border-box;
  width: min(38em, calc(100vw - 2em));
  max-height: calc(100vh - 3em);
  overflow: auto;
  background: #1b1713;
  border: 1px solid #2fd6a6;
  border-radius: 6px;
  padding: 1em 1.3em;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.7);
  outline: none;
}
h2 { margin: 0.2em 0 0.6em; font-size: 1.3em; color: #e8c77a; }
p { margin: 0 0 0.8em; color: #e8e2d0; line-height: 1.45; }
.buttons { display: flex; flex-wrap: wrap; gap: 0.6em; margin-top: 1em; }
button { background: #3a342a; color: #e8e2d0; border: 1px solid #6b604c; border-radius: 4px; padding: 0.35em 1em; font: inherit; cursor: pointer; }
button:hover { border-color: #8a7c60; }
button:focus-visible { outline: 2px solid #d8b36a; outline-offset: 2px; }
.accent { margin-left: auto; background: #10302a; color: #2fd6a6; border-color: #2fd6a6; }
.accent:hover { background: #154038; border-color: #2fd6a6; }
</style>
