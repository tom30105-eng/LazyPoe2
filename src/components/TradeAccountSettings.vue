<script setup lang="ts">
import AppIcon from "./AppIcon.vue";
// Options → Price check → Your account: the user's account name, so the price check hides their
// own listings.
import { onMounted, onUnmounted, ref } from "vue";
import { openUrl } from "@tauri-apps/plugin-opener";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getSettings, saveSettings, type Settings } from "../settings";
import { DEFAULT_TRADE_OPTIONS } from "../item/trade";
import { t } from "../i18n";

const settings = ref<Settings | null>(null);
/** The account name is shown as ****** once saved; Change shows the field again. */
const editingAccount = ref(false);
const accountInput = ref("");
/** The site's account page: the account name is at the top left. */
const openSite = () => openUrl("https://www.pathofexile.com/my-account");

const trade = () => ({ ...DEFAULT_TRADE_OPTIONS, ...settings.value?.trade });

async function setAccount(account: string) {
  settings.value = await saveSettings({ trade: { account: account.trim() } });
}

function changeAccount() {
  accountInput.value = trade().account;
  editingAccount.value = true;
}

async function saveAccount() {
  await setAccount(accountInput.value);
  accountInput.value = "";
  editingAccount.value = false;
}

async function removeAccount() {
  await setAccount("");
  editingAccount.value = false;
}

let unlisten: UnlistenFn | undefined;
onMounted(async () => {
  settings.value = await getSettings();
  unlisten = await listen<Settings>("settings-changed", ({ payload }) => (settings.value = payload));
});
onUnmounted(() => unlisten?.());
</script>

<template>
  <div v-if="settings" class="own-account">
    <p class="name">{{ t("Your account") }}</p>
    <div class="row">
      <template v-if="trade().account && !editingAccount">
        <input class="account" type="text" value="******" readonly />
        <button @click="changeAccount">{{ t("Change") }}</button>
        <button @click="removeAccount">{{ t("Remove") }}</button>
      </template>
      <template v-else>
        <input
          v-model="accountInput"
          class="account"
          type="text"
          placeholder="Name#1234"
          autocomplete="off"
          spellcheck="false"
          @keydown.enter="saveAccount"
        />
        <button :disabled="!accountInput.trim()" @click="saveAccount">{{ t("Save") }}</button>
        <button v-if="editingAccount" @click="editingAccount = false">{{ t("Cancel") }}</button>
      </template>
      <button class="link" @click="openSite">{{ t("Open pathofexile.com") }} <AppIcon name="external-link" /></button>
    </div>
    <p class="help">{{ t("Your Path of Exile account name, with its # and 4 digits: pathofexile.com shows it at the top left once you're logged in (“Logged in as Name#1234”). Only used on this PC, to leave your own items for sale out of the prices: it isn't sent anywhere and nobody sees it.") }}</p>
  </div>
</template>

<style scoped>
.name { color: #e8e2d0; margin: 0.3rem 0; }
.row { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
input { background: #17140f; color: #e8e2d0; border: 1px solid #3a342a; border-radius: 4px; padding: 0.25rem 0.45rem; font: inherit; }
.account { width: 14rem; }
button { background: #1e1a15; color: #c9c2ad; border: 1px solid #3a342a; border-radius: 4px; padding: 0.2rem 0.6rem; cursor: pointer; font: inherit; }
button:disabled { opacity: 0.5; cursor: default; }
button.link { background: none; border: none; color: #2fd6a6; text-decoration: underline; padding: 0; }
.help { color: #8a8170; font-size: 0.85em; margin: 0.2rem 0 0.6rem; }
</style>
