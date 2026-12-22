<script setup lang="ts">
// A question asked in the page before something is lost, as the notepad does: Cancel has the focus,
// and Escape or a click elsewhere cancels.
import { onMounted, ref } from "vue";
import { t } from "../i18n";

defineProps<{ question: string; action: string }>();
const emit = defineEmits<{ yes: []; no: [] }>();
const cancel = ref<HTMLButtonElement | null>(null);
onMounted(() => cancel.value?.focus?.());
function leave(event: FocusEvent) {
  const box = event.currentTarget as HTMLElement | null;
  if (!box?.contains(event.relatedTarget as Node | null)) emit("no");
}
</script>

<template>
  <div class="confirm" role="alertdialog" :aria-label="t('Confirm')" @keydown.esc.stop.prevent="emit('no')" @focusout="leave">
    <span>{{ question }}</span>
    <button type="button" class="danger" @click="emit('yes')">{{ action }}</button>
    <button ref="cancel" type="button" class="cancel" @click="emit('no')">{{ t("Cancel") }}</button>
  </div>
</template>

<style scoped>
.confirm { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; border: 1px solid #e0574a; border-radius: 4px; background: #2a1210; padding: 0.3rem 0.6rem; margin: 0.3rem 0; overflow-wrap: anywhere; font-size: 0.85em; }
.confirm span { color: #ffb3b3; flex: 1 1 12em; }
button { background: #1e1a15; color: #c9c2ad; border: 1px solid #3a342a; border-radius: 3px; padding: 0.2rem 0.6rem; font: inherit; cursor: pointer; }
button:hover { border-color: #d8b36a; }
button:focus-visible { outline: 2px solid #d8b36a; outline-offset: 1px; }
.danger { background: #5a1f1a; color: #ffd9d4; border-color: #e0574a; }
</style>
