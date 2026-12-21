<script setup lang="ts">
import { ref } from "vue";
import { localZhTw, saveLocalZhTw, clearLocalZhTw } from "../zh-tw-local";
import { modData } from "../mod-data";

const failed = ref(false);
async function load(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  failed.value = false;
  try {
    if (file.size > 4_000_000) throw new Error("size");
    saveLocalZhTw(await file.text());
  } catch {
    failed.value = true;
  } finally {
    input.value = "";
  }
}
function remove() {
  try {
    clearLocalZhTw();
    failed.value = false;
  } catch {
    failed.value = true;
  }
}
</script>

<template>
  <section class="zh-preview">
    <h3>繁中裝備資料預覽</h3>
    <p>已查證的工藝預測目前涵蓋聖禮箭袋與「串起之」。可匯入本機資料顯示其他裝備可能的英文對照，供核對用。</p>
    <label class="file-control">
      <span>匯入本機繁中資料</span>
      <input type="file" :accept="'.json,application/json'" @change="load" />
    </label>
    <p v-if="failed" role="alert">無法讀取或儲存檔案。請使用此專案產生的繁中資料檔。</p>
    <p v-if="!localZhTw">尚未匯入本機資料。</p>
    <template v-else>
      <p v-if="localZhTw.version !== modData.version" role="status">資料版本與目前遊戲資料不符，已暫停預覽。請重新產生資料檔。</p>
      <p v-else role="status">可預覽 {{ localZhTw.bases.size }} 個底材與 {{ localZhTw.stats.size }} 種詞綴文字，已排除 {{ localZhTw.conflicts }} 筆有歧義或不適用的對照。</p>
      <button type="button" @click="remove">移除本機資料</button>
    </template>
  </section>
</template>

<style scoped>
.zh-preview { margin-block: .8rem; overflow-wrap: anywhere; }
.file-control { position: relative; display: inline-block; padding: .3rem .55rem; background: #1e1a15; color: #e8e2d0; border: 1px solid #6b604c; border-radius: 3px; }
.file-control input { position: absolute; inset: 0; opacity: 0; width: 100%; cursor: pointer; }
.file-control:focus-within { outline: 2px solid #c9aa71; outline-offset: 2px; }
</style>
