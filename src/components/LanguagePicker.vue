<script setup lang="ts">
import { isTauri } from "@tauri-apps/api/core";
import { nextTick, onMounted, onUnmounted, ref } from "vue";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getSettings, saveSettings, type Settings } from "../settings";
import { applyLanguage, language, savePreviewLanguage, t, type Language } from "../i18n";
import { languageSwitched } from "../spanish-note";
defineProps<{ compact?: boolean }>();
const chosen = ref<Settings['language']>('auto');
const open = ref(false);
const busy = ref(false);
const failed = ref(false);
const root = ref<HTMLElement>();
const trigger = ref<HTMLButtonElement>();
const flags = ref<HTMLButtonElement[]>([]);
const names = { en: 'English', fr: 'Français', es: 'Español', 'zh-TW': '繁體中文（台灣）' };
const languages: Language[] = ['en', 'fr', 'es', 'zh-TW'];
let unlisten: UnlistenFn | undefined;
let disposed = false;
function close(focus = false) { open.value = false; if (focus) trigger.value?.focus(); }
function outside(event: PointerEvent) { if (!root.value?.contains(event.target as Node)) close(); }
async function toggle() { open.value = !open.value; if (open.value) { await nextTick(); flags.value[0]?.focus(); } }
function navigate(event: KeyboardEvent) {
  if (event.key === 'Escape') { event.preventDefault(); close(true); }
  else if (['ArrowRight','ArrowDown','ArrowLeft','ArrowUp','Home','End'].includes(event.key) && open.value) {
    event.preventDefault();
    const buttons = flags.value.filter(button => button?.isConnected);
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (current + (['ArrowLeft','ArrowUp'].includes(event.key) ? -1 : 1) + buttons.length) % buttons.length;
    buttons[index]?.focus();
  }
}
onMounted(async () => {
  document.addEventListener('pointerdown', outside);
  if (!isTauri()) return;
  chosen.value = (await getSettings()).language;
  const release = await listen<Settings>('settings-changed', ({payload}) => { chosen.value = payload.language; });
  if (disposed) release(); else unlisten = release;
});
onUnmounted(() => { disposed = true; unlisten?.(); document.removeEventListener('pointerdown', outside); });
async function change(value: Language) {
  if (busy.value) return;
  busy.value = true; failed.value = false;
  try {
    if (!isTauri()) {
      savePreviewLanguage(value);
      close(true);
      return;
    }
    const before = chosen.value;
    const updated = await saveSettings({language: value});
    chosen.value = updated.language;
    applyLanguage(updated.language);
    languageSwitched(before, updated.language);
    close(true);
  } catch { failed.value = true; }
  finally { busy.value = false; }
}
</script>
<template>
  <div ref="root" class="language-picker" :class="{compact}" @keydown="navigate" @focusout="event => { if (!root?.contains(event.relatedTarget as Node)) close(); }">
    <button ref="trigger" type="button" class="flag" :aria-label="t('Language') + ': ' + names[language]" aria-haspopup="true" :aria-expanded="open" @click="toggle">
      <span v-if="language === 'zh-TW'" class="zh-badge" aria-hidden="true">繁中</span>
      <svg v-else aria-hidden="true" viewBox="0 0 30 20"><template v-if="language === 'fr'"><path fill="#fff" d="M0 0h30v20H0z"/><path fill="#2449a4" d="M0 0h10v20H0z"/><path fill="#da2938" d="M20 0h10v20H20z"/></template><template v-else-if="language === 'es'"><path fill="#aa151b" d="M0 0h30v20H0z"/><path fill="#f1bf00" d="M0 5h30v10H0z"/></template><template v-else><path fill="#fff" d="M0 0h30v20H0z"/><path stroke="#b22234" stroke-width="1.54" d="M0 .77h30M0 3.85h30M0 6.92h30M0 10h30M0 13.08h30M0 16.15h30M0 19.23h30"/><path fill="#3c3b6e" d="M0 0h13v10.77H0z"/><path fill="#fff" d="m2 2 .4 1 1 .1-.8.7.3 1-1-.6-.9.6.3-1-.8-.7 1-.1zM6 2l.4 1 1 .1-.8.7.3 1-1-.6-.9.6.3-1-.8-.7 1-.1zM10 2l.4 1 1 .1-.8.7.3 1-1-.6-.9.6.3-1-.8-.7 1-.1zM4 6l.4 1 1 .1-.8.7.3 1-1-.6-.9.6.3-1-.8-.7 1-.1zM8 6l.4 1 1 .1-.8.7.3 1-1-.6-.9.6.3-1-.8-.7 1-.1z"/></template></svg>
    </button>
    <div v-if="open" class="flags" :aria-label="t('Language')">
      <button v-for="(code, index) in languages.filter(code => code !== language)" :key="code" :ref="el => { if (el) flags[index] = el as HTMLButtonElement; }" type="button" class="flag" :disabled="busy" :aria-label="names[code]" @click="change(code)">
        <span v-if="code === 'zh-TW'" class="zh-badge" aria-hidden="true">繁中</span>
        <svg v-else aria-hidden="true" viewBox="0 0 30 20"><template v-if="code === 'fr'"><path fill="#fff" d="M0 0h30v20H0z"/><path fill="#2449a4" d="M0 0h10v20H0z"/><path fill="#da2938" d="M20 0h10v20H20z"/></template><template v-else-if="code === 'es'"><path fill="#aa151b" d="M0 0h30v20H0z"/><path fill="#f1bf00" d="M0 5h30v10H0z"/></template><template v-else><path fill="#fff" d="M0 0h30v20H0z"/><path stroke="#b22234" stroke-width="1.54" d="M0 .77h30M0 3.85h30M0 6.92h30M0 10h30M0 13.08h30M0 16.15h30M0 19.23h30"/><path fill="#3c3b6e" d="M0 0h13v10.77H0z"/><path fill="#fff" d="M2 2h1v1H2zM6 2h1v1H6zM10 2h1v1h-1zM4 5h1v1H4zM8 5h1v1H8zM2 8h1v1H2zM6 8h1v1H6zM10 8h1v1h-1z"/></template></svg>
      </button>
    </div>
    <span v-if="failed" class="error" role="alert">!</span>
  </div>
</template>
<style scoped>
.language-picker { position:relative; display:inline-flex; align-items:center; }
.flag { display:flex; padding:.3rem; border:1px solid transparent; border-radius:3px; background:transparent; cursor:pointer; }
.flag:hover { background:#2a251e; }
.flag:focus-visible { outline:2px solid #c9aa71; outline-offset:2px; }
.flag:disabled { opacity:.5; }
.zh-badge { color:#e8e2d0; font-size:.72rem; line-height:16px; white-space:nowrap; }
svg { display:block; width:24px; height:16px; }
.flags { position:absolute; top:100%; left:0; z-index:100; display:flex; gap:.3rem; padding:.35rem; background:#1e1a15; border:1px solid #3a342a; border-radius:3px; }
.error { color:#e05a4f; }
</style>
