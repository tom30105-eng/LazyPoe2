<script setup lang="ts">
// Backup: export the settings to a file and import them back (another computer, a reinstall), or
// share only the build profiles. Personal data is left out unless the user unticks the box.
import { ref } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { t } from "../i18n";

interface ImportSummary {
  kind: "all" | "profiles";
  version: string;
  profiles: string[];
  account: boolean;
  /** Saved crafts and trades. */
  saved: number;
}

const profilesOnly = ref(false);
const leaveOutPersonal = ref(true);
const message = ref("");
const error = ref("");
const pending = ref<ImportSummary | null>(null);
const busy = ref(false);

async function run(action: () => Promise<void>) {
  message.value = "";
  error.value = "";
  busy.value = true;
  try {
    await action();
  } catch (e) {
    error.value = t(String(e));
  } finally {
    busy.value = false;
  }
}

const exportFile = () =>
  run(async () => {
    const saved = await invoke<boolean>("export_settings", { profilesOnly: profilesOnly.value, personal: !profilesOnly.value && !leaveOutPersonal.value });
    if (saved) message.value = t(profilesOnly.value ? "Build profiles exported." : "Settings exported.");
  });

const pick = () =>
  run(async () => {
    if (pending.value) await invoke("import_apply", { apply: false });
    pending.value = await invoke<ImportSummary | null>("import_pick");
  });

const apply = (yes: boolean) =>
  run(async () => {
    const kind = pending.value?.kind;
    pending.value = null;
    await invoke("import_apply", { apply: yes });
    if (yes) message.value = t(kind === "profiles" ? "Build profiles added." : "Settings imported.");
  });
</script>

<template>
  <section class="backup">
    <h2>{{ t("Backup") }}</h2>
    <p class="help">{{ t("Save your settings to a file, to bring them to another computer or after a reinstall, or share your build profiles (map marks and item rules) with a friend.") }} {{ t("Your saved crafts and trades are in it too, unless you export only the profiles.") }}</p>

    <label class="check">
      <input v-model="profilesOnly" type="checkbox" />
      <span>
        <span class="name">{{ t("Only the build profiles") }}</span>
        <span class="help">{{ t("Map marks and item rules, nothing else: imported, they are added next to the profiles already there.") }}</span>
      </span>
    </label>
    <label v-if="!profilesOnly" class="check">
      <input v-model="leaveOutPersonal" type="checkbox" />
      <span>
        <span class="name">{{ t("Leave out personal data") }}</span>
        <span class="help">{{ t("Your account name and supporter code stay out of the file.") }}</span>
      </span>
    </label>

    <div class="row">
      <button :disabled="busy" @click="exportFile">{{ t("Export…") }}</button>
      <button :disabled="busy" @click="pick">{{ t("Import…") }}</button>
      <span v-if="message" class="ok">{{ message }}</span>
      <span v-if="error" class="error">{{ error }}</span>
    </div>

    <div v-if="pending" class="pending">
      <p v-if="pending.kind === 'profiles'">
        {{ t("Build profiles from LazyPoe2 {version}: {names}. They will be added next to yours.", { version: pending.version, names: pending.profiles.join(", ") || "—" }) }}
      </p>
      <template v-else>
        <p>{{ t("Settings from LazyPoe2 {version}, with the profiles {names}.", { version: pending.version, names: pending.profiles.join(", ") || "—" }) }}</p>
        <p v-if="pending.saved">{{ t("Saved crafts and trades in the file: {n}. They are added to yours, which stay as they are.", { n: pending.saved }) }}</p>
        <p class="warning">{{ t("They replace all your current settings (shortcuts, overlay, profiles…).") }}</p>
        <p v-if="pending.account" class="help">
          {{ t("The file also holds an account name.") }}
        </p>
        <p v-else class="help">{{ t("Your account name and supporter code stay as they are.") }}</p>
      </template>
      <div class="row">
        <button :disabled="busy" class="primary" @click="apply(true)">{{ pending.kind === "profiles" ? t("Add them") : t("Replace my settings") }}</button>
        <button :disabled="busy" @click="apply(false)">{{ t("Cancel") }}</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
button { background: #3a342a; color: #e8e2d0; border: 1px solid #6b604c; padding: 0.25rem 0.8rem; cursor: pointer; font: inherit; }
button:hover:not(:disabled) { border-color: #8a7c60; }
button:disabled { opacity: 0.6; cursor: default; }
button:focus-visible { outline: 2px solid #d8b36a; outline-offset: 2px; }

.backup { margin-top: 1.2rem; }
h2 { font-size: 1.1rem; color: #d8b36a; margin: 0 0 0.4rem; }
.check { display: flex; align-items: flex-start; gap: 0.5rem; cursor: pointer; color: #c9c2ad; margin: 0.4rem 0; }
.check input { margin-top: 0.25rem; }
.name { display: block; color: #e8e2d0; }
.help { display: block; color: #8a8170; font-size: 0.85em; margin: 0.2rem 0 0.4rem; }
.warning { display: block; color: #e0a84a; font-size: 0.85em; margin: 0.2rem 0; }
.row { display: flex; align-items: center; gap: 0.5rem; margin: 0.5rem 0 0.2rem; flex-wrap: wrap; }
.ok { color: #8fd6a8; font-size: 0.9em; }
.error { color: #ff7a6b; font-size: 0.9em; }
.pending { margin-top: 0.5rem; padding: 0.4rem 0.6rem; background: #1d1913; border: 1px solid #3a342a; border-radius: 4px; }
.pending p { margin: 0.2rem 0; color: #c9c2ad; }
button.primary { border-color: #a8692c; color: #f0c68a; }
</style>
