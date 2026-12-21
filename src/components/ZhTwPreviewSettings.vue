<script setup lang="ts">
import { ref } from "vue";
import { localZhTw, saveLocalZhTw, clearLocalZhTw } from "../zh-tw-local";
import { modData } from "../mod-data";
import { localCraft, saveLocalCraft, clearLocalCraft } from "../zh-tw-craft-local";

const failed = ref(false);
const loading = ref(false);
async function load(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  failed.value = false;
  loading.value = true;
  try {
    if (file.size > 4_000_000) throw new Error("size");
    const text = await file.text();
    if (JSON.parse(text).kind === "poe2db-pairs-v1") await saveLocalCraft(text);
    else saveLocalZhTw(text);
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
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
    <h3>繁中裝備資料</h3>
    <p>匯入自行取得的中英文編年史配對資料，可比對目前的底材與詞綴。一般候選資料仍只提供英文對照。請使用可信來源自行產生資料檔。</p>
    <label class="file-control">
      <span>匯入本機繁中資料</span>
      <input type="file" :disabled="loading" :accept="'.json,application/json'" @change="load" />
    </label>
    <p v-if="failed" role="alert">無法讀取或儲存檔案。請使用此專案產生的繁中資料檔。</p>
    <p v-if="loading" role="status">正在比對資料…</p>
    <template v-if="localCraft">
      <p v-if="localCraft.catalog.repoeVersion !== modData.version" role="status">本機工藝資料已過期，請重新取得相符版本。</p>
      <p v-else role="status">本機比對通過 {{ localCraft.counts.bases }} 個新增底材、{{ localCraft.counts.affixes }} 種新增詞綴與 {{ localCraft.counts.implicit }} 種固定詞綴。未能辨識 {{ localCraft.counts.unresolved }} 筆詞綴、{{ localCraft.counts.baseUnresolved }} 筆底材。</p>
      <button type="button" :disabled="loading" @click="clearLocalCraft">移除本機工藝資料</button>
    </template>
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
