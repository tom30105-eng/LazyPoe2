import { shallowRef } from "vue";
import bundled from "./data/mod-data.json";
import confirmed from "./data/zh-tw-confirmed.json";
import type { ModData } from "./item/possible-mods";
import { validateSource } from "./zh-tw-source";

const key = "lazypoe2.twdev.localSource";
const maxLength = 4_000_000;
const canonical = bundled as unknown as ModData;
export const localCraft = shallowRef<Awaited<ReturnType<typeof validateSource>>>();
let generation = 0;

export function activeLocalCatalog(data: ModData) {
  return localCraft.value?.catalog.repoeVersion === data.version ? localCraft.value.catalog : undefined;
}

async function readSource(text: string) {
  if (text.length > maxLength) throw new Error("source size");
  return validateSource(JSON.parse(text), canonical, confirmed);
}

export async function saveLocalCraft(text: string) {
  const request = ++generation;
  const parsed = await readSource(text);
  if (request !== generation) return;
  localStorage.setItem(key, text);
  localCraft.value = parsed;
}

export function clearLocalCraft() {
  ++generation;
  localStorage.removeItem(key);
  localCraft.value = undefined;
}

async function restore() {
  const request = ++generation;
  try {
    const text = localStorage.getItem(key);
    const parsed = text ? await readSource(text) : undefined;
    if (request === generation) localCraft.value = parsed;
  } catch {
    if (request === generation) localCraft.value = undefined;
  }
}

if (typeof window !== "undefined") {
  void restore();
  window.addEventListener("storage", event => { if (event.key === key || event.key === null) void restore(); });
}
