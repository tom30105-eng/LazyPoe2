<script setup lang="ts">
import AppIcon from "./AppIcon.vue";
import { nextTick, onMounted, ref, watch } from "vue";
import { openUrl } from "@tauri-apps/plugin-opener";
import { newNoteDetails, withNoteDefaults, changeNoteMode, copyNote, priorityIcons, cleanTitle, noteLabel, TITLE_MAX, type NoteDetails, type NoteMode } from "../note-details";
import { copyNotepadText } from "../notepad";
import { t } from "../i18n";
import { saveSettings, type Settings } from "../settings";
const POE_RE = "https://poe.re";
const props = defineProps<{ settings: Settings; focusNote?: { index: number; seq: number } }>();
const emit = defineEmits<{ saved: [settings: Settings] }>();
const draft = ref("");
const draftDetails = ref(newNoteDetails());

const editing = ref<number | null>(null);
const busy = ref(false);
const status = ref("");
const input = ref<HTMLTextAreaElement>();
const rowButtons = ref<HTMLButtonElement[]>([]);
const items = ref<HTMLLIElement[]>([]);
const opened = ref<number | null>(null);
onMounted(() => input.value?.focus());
function setDraftDetails(value: NoteDetails) { draftDetails.value = value; }
function details(index:number):NoteDetails { return withNoteDefaults(props.settings.noteDetails?.[index]); }
function label(index:number) { const l=noteLabel(details(index),index); return l.placeholder ? t("Note {n}",{n:index+1}) : l.text; }
async function updateDetails(index:number, value:NoteDetails) { const all=props.settings.notepad.map((_,i)=>details(i)); all[index]=value; await persist([...props.settings.notepad],all); }
async function persist(texts: string[], all = texts.map((_,i)=>details(i))) {
  busy.value = true;
  status.value = "";
  try {
    emit("saved", await saveSettings({ notepad: texts, noteDetails: all }));
    return true;
  } catch { status.value = "Could not save the text. Your changes are still here."; return false; }
  finally { busy.value = false; }
}
async function save() {
  const texts = [...props.settings.notepad];
  if (editing.value === null) texts.push(draft.value);
  else texts[editing.value] = draft.value;
  const all = props.settings.notepad.map((_,i)=>details(i));
  if (editing.value === null) all.push(draftDetails.value);
  else all[editing.value] = { ...draftDetails.value, appearance: { ...draftDetails.value.appearance, x: details(editing.value).appearance.x, y: details(editing.value).appearance.y } };
  if (await persist(texts, all)) { draftDetails.value = newNoteDetails(); draft.value = ""; editing.value = null; await nextTick(); input.value?.focus(); }
}
function edit(index: number) {
  draftDetails.value = JSON.parse(JSON.stringify(details(index))); editing.value = index; draft.value = props.settings.notepad[index]; status.value = "";
  nextTick(() => input.value?.focus());
}
/** Opens a note for editing (double-click on its screen note): plain text in the editor above, a
 * list at its first item; the note is scrolled into view and marked. Nothing is saved. */
async function openForEditing(index: number) {
  if (index >= props.settings.notepad.length) return;
  opened.value = index;
  await nextTick();
  const item = items.value[index];
  if (details(index).mode === "text") { edit(index); await nextTick(); input.value?.scrollIntoView({ block: "center" }); return; }
  item?.scrollIntoView({ block: "center" });
  (item?.querySelector<HTMLElement>(".line input:not([type=checkbox])") ?? item?.querySelector<HTMLElement>(".title input"))?.focus();
}
watch(() => props.focusNote?.seq, () => { if (props.focusNote) void openForEditing(props.focusNote.index); }, { immediate: true });
function cancel() { draftDetails.value = newNoteDetails(); editing.value = null; draft.value = ""; input.value?.focus(); }
/** The note whose Delete waits for a confirmation, shown in the page (no system dialog). */
const deleting = ref<number | null>(null);
const deleteButtons = ref<HTMLButtonElement[]>([]);
const keepButton = ref<HTMLButtonElement[]>([]);
async function askDelete(index: number) {
  deleting.value = index;
  await nextTick();
  keepButton.value[0]?.focus();
}
/** Cancel, Escape or a click elsewhere: the note stays. */
function keepNote(refocus = true) {
  const index = deleting.value;
  deleting.value = null;
  if (refocus && index !== null) nextTick(() => deleteButtons.value[index]?.focus());
}
function leaveConfirm(event: FocusEvent) {
  const box = event.currentTarget as HTMLElement | null;
  if (!box?.contains(event.relatedTarget as Node | null)) keepNote(false);
}
async function confirmDelete() {
  const index = deleting.value;
  deleting.value = null;
  if (index !== null) await remove(index);
}
watch(() => props.settings.notepad.length, () => { deleting.value = null; });
async function remove(index: number) {
  if (await persist(props.settings.notepad.filter((_, i) => i !== index), props.settings.notepad.map((_,i)=>details(i)).filter((_,i)=>i!==index))) {
    if (editing.value === index) cancel();
    else if (editing.value !== null && editing.value > index) editing.value--;
    await nextTick(); (rowButtons.value[Math.min(index, props.settings.notepad.length - 1)] ?? input.value)?.focus();
  }
}
async function copy(text: string) {
  try { await copyNotepadText(text); status.value = "Copied to clipboard."; }
  catch { status.value = "Could not copy. Try again."; }
}
async function openSite() {
  try { await openUrl("https://poe.re"); }
  catch { status.value = "Could not open the browser."; }
}
</script>
<template>
  <section class="notepad" :aria-label="t('Notepad')">
    <h1>{{ t("Notepad") }}</h1>
    <p>{{ t("Save and copy your regex rules from sites like") }} <a href="https://poe.re" @click.prevent="openSite">{{ POE_RE }} <AppIcon name="external-link" /></a>. {{ t("Any text is welcome. Stored only on this device.") }}</p>
    <p>{{t("Screen notes stay visible. Drag with the main menu focused; otherwise locked and clicks pass through. Edit tasks here.")}}</p>
    <form @submit.prevent="save">
      <label for="notepad-text">{{ t(editing === null ? "New text" : "Edit text") }}</label>
      <textarea v-show="draftDetails.mode === 'text'" id="notepad-text" ref="input" v-model="draft" :disabled="busy" spellcheck="false" rows="3" />
        <div class="title">
          <label>{{ t("Title") }} <input type="text" :value="draftDetails.title" :maxlength="TITLE_MAX" :placeholder="t('Note {n}',{n:(editing ?? settings.notepad.length)+1})" :disabled="busy" @change="setDraftDetails({...draftDetails,title:cleanTitle(($event.target as HTMLInputElement).value)})" /></label>
          <label class="check"><input type="checkbox" :checked="draftDetails.showTitle" :disabled="busy" @change="setDraftDetails({...draftDetails,showTitle:($event.target as HTMLInputElement).checked})" /> {{ t("Show title on screen note") }}</label>
        </div>

        <label>{{ t('Note format') }} <select :value="draftDetails.mode" :disabled="busy" @change="setDraftDetails(changeNoteMode(draft,draftDetails,($event.target as HTMLSelectElement).value as NoteMode))"><option value="text">{{t('Plain text')}}</option><option value="bullets">{{t('Bullet list')}}</option><option value="tasks">{{t('Task list')}}</option></select></label>
        <div v-if="draftDetails.mode !== 'text'">
          <div v-for="(line,n) in draftDetails.lines" :key="n" class="line">
            <input v-if="draftDetails.mode==='tasks'" type="checkbox" :checked="line.checked" :aria-label="t('Completed')" :disabled="busy" @change="setDraftDetails({...draftDetails,lines:draftDetails.lines.map((v,i)=>i===n?{...v,checked:($event.target as HTMLInputElement).checked}:v)})" />
            <span v-else>•</span>
            <input :value="line.text" :aria-label="t('List item')" :disabled="busy" @change="setDraftDetails({...draftDetails,lines:draftDetails.lines.map((v,i)=>i===n?{...v,text:($event.target as HTMLInputElement).value}:v)})" />
            <select :value="line.priority" :aria-label="t('Priority')" :disabled="busy" @change="setDraftDetails({...draftDetails,lines:draftDetails.lines.map((v,i)=>i===n?{...v,priority:($event.target as HTMLSelectElement).value as typeof v.priority}:v)})"><option v-for="(icon,key) in priorityIcons" :key="key" :value="key">{{icon}} {{t(key==='none'?'None':key==='low'?'Low':key==='normal'?'Normal':'High')}}</option></select>
            <button type="button" :disabled="busy" @click="setDraftDetails({...draftDetails,lines:draftDetails.lines.filter((_,i)=>i!==n)})">{{t('Delete')}}</button>
          </div>
          <button type="button" :disabled="busy" @click="setDraftDetails({...draftDetails,lines:[...draftDetails.lines,{text:'',checked:false,priority:'none'}]})">{{t('Add item')}}</button>
        </div>
        <button type="button" :disabled="busy" @click="setDraftDetails({...draftDetails,appearance:{...draftDetails.appearance,pinned:!draftDetails.appearance.pinned}})">{{t(draftDetails.appearance.pinned?'Hide screen note':'Show screen note')}}</button>
        <label>{{t("Background opacity")}} <input type="number" min="0" max="1" step="0.05" :value="draftDetails.appearance.background" :disabled="busy" @change="setDraftDetails({...draftDetails,appearance:{...draftDetails.appearance,background:Number(($event.target as HTMLInputElement).value)}})" /></label>
        <details><summary>{{t('Screen note style')}}</summary>
          <label>{{t('Font')}} <select :value="draftDetails.appearance.font" :disabled="busy" @change="setDraftDetails({...draftDetails,appearance:{...draftDetails.appearance,font:($event.target as HTMLSelectElement).value as 'serif'}})"><option value="sans-serif">{{t("Sans serif")}}</option><option value="serif">{{t("Serif")}}</option><option value="monospace">{{t("Monospace")}}</option></select></label>
          <label v-for="field in (['size','width','height'] as const)" :key="field">{{t(field==='size'?'Font size':field==='width'?'Width':'Height')}} <input type="number" :min="field==='size'?12:field==='width'?160:80" :max="field==='size'?72:field==='width'?1600:1200" :step="1" :value="draftDetails.appearance[field]" :disabled="busy" @change="setDraftDetails({...draftDetails,appearance:{...draftDetails.appearance,[field]:Number(($event.target as HTMLInputElement).value)}})" /></label>
          <label>{{t('Text color')}} <input type="color" :value="draftDetails.appearance.color" :disabled="busy" @change="setDraftDetails({...draftDetails,appearance:{...draftDetails.appearance,color:($event.target as HTMLInputElement).value}})" /></label>
        </details>
      <button :disabled="busy || (draft.length === 0 && !draftDetails.lines.length)">{{ t("Save text") }}</button>
      <button type="button" :disabled="busy" @click="cancel">{{ t("Cancel") }}</button>
    </form>
    <p role="status" aria-live="polite">{{ t(status) }}</p>
    <p v-if="!settings.notepad.length">{{ t("No saved texts yet.") }}</p>
    <ul>
      <li v-for="(text, index) in settings.notepad" :key="index" :ref="el => { if (el) items[index] = el as HTMLLIElement }" :class="{opened:opened===index}" :aria-label="label(index)">
        <template v-if="editing !== index">
        <h2 :class="{untitled:!details(index).title.trim()}">{{ label(index) }}</h2>
        <div class="title">
          <label>{{ t("Title") }} <input type="text" :value="details(index).title" :maxlength="TITLE_MAX" :placeholder="t('Note {n}',{n:index+1})" :disabled="busy" @change="updateDetails(index,{...details(index),title:cleanTitle(($event.target as HTMLInputElement).value)})" /></label>
          <label class="check"><input type="checkbox" :checked="details(index).showTitle" :disabled="busy" @change="updateDetails(index,{...details(index),showTitle:($event.target as HTMLInputElement).checked})" /> {{ t("Show title on screen note") }}</label>
        </div>
        <pre v-if="details(index).mode === 'text'">{{ text }}</pre>
        <label>{{ t('Note format') }} <select :value="details(index).mode" :disabled="busy" @change="updateDetails(index,changeNoteMode(text,details(index),($event.target as HTMLSelectElement).value as NoteMode))"><option value="text">{{t('Plain text')}}</option><option value="bullets">{{t('Bullet list')}}</option><option value="tasks">{{t('Task list')}}</option></select></label>
        <div v-if="details(index).mode !== 'text'">
          <div v-for="(line,n) in details(index).lines" :key="n" class="line">
            <input v-if="details(index).mode==='tasks'" type="checkbox" :checked="line.checked" :aria-label="t('Completed')" :disabled="busy" @change="updateDetails(index,{...details(index),lines:details(index).lines.map((v,i)=>i===n?{...v,checked:($event.target as HTMLInputElement).checked}:v)})" />
            <span v-else>•</span>
            <input :value="line.text" :aria-label="t('List item')" :disabled="busy" @change="updateDetails(index,{...details(index),lines:details(index).lines.map((v,i)=>i===n?{...v,text:($event.target as HTMLInputElement).value}:v)})" />
            <select :value="line.priority" :aria-label="t('Priority')" :disabled="busy" @change="updateDetails(index,{...details(index),lines:details(index).lines.map((v,i)=>i===n?{...v,priority:($event.target as HTMLSelectElement).value as typeof v.priority}:v)})"><option v-for="(icon,key) in priorityIcons" :key="key" :value="key">{{icon}} {{t(key==='none'?'None':key==='low'?'Low':key==='normal'?'Normal':'High')}}</option></select>
            <button :disabled="busy" @click="updateDetails(index,{...details(index),lines:details(index).lines.filter((_,i)=>i!==n)})">{{t('Delete')}}</button>
          </div>
          <button :disabled="busy" @click="updateDetails(index,{...details(index),lines:[...details(index).lines,{text:'',checked:false,priority:'none'}]})">{{t('Add item')}}</button>
        </div>
        <button :disabled="busy" @click="updateDetails(index,{...details(index),appearance:{...details(index).appearance,pinned:!details(index).appearance.pinned}})">{{t(details(index).appearance.pinned?'Hide screen note':'Show screen note')}}</button>
        <label>{{t("Background opacity")}} <input type="number" min="0" max="1" step="0.05" :value="details(index).appearance.background" :disabled="busy" @change="updateDetails(index,{...details(index),appearance:{...details(index).appearance,background:Number(($event.target as HTMLInputElement).value)}})" /></label>
        <details><summary>{{t('Screen note style')}}</summary>
          <label>{{t('Font')}} <select :value="details(index).appearance.font" :disabled="busy" @change="updateDetails(index,{...details(index),appearance:{...details(index).appearance,font:($event.target as HTMLSelectElement).value as 'serif'}})"><option value="sans-serif">{{t("Sans serif")}}</option><option value="serif">{{t("Serif")}}</option><option value="monospace">{{t("Monospace")}}</option></select></label>
          <label v-for="field in (['size','width','height'] as const)" :key="field">{{t(field==='size'?'Font size':field==='width'?'Width':'Height')}} <input type="number" :min="field==='size'?12:field==='width'?160:80" :max="field==='size'?72:field==='width'?1600:1200" :step="1" :value="details(index).appearance[field]" :disabled="busy" @change="updateDetails(index,{...details(index),appearance:{...details(index).appearance,[field]:Number(($event.target as HTMLInputElement).value)}})" /></label>
          <label>{{t('Text color')}} <input type="color" :value="details(index).appearance.color" :disabled="busy" @change="updateDetails(index,{...details(index),appearance:{...details(index).appearance,color:($event.target as HTMLInputElement).value}})" /></label>
        </details>
        <div class="actions">
          <button :ref="el => { if (el) rowButtons[index] = el as HTMLButtonElement }" type="button" @click="copy(copyNote(text,details(index)))">{{ t("Copy") }}</button>
          <button v-if="details(index).mode==='text'" type="button" :disabled="busy" @click="edit(index)">{{ t("Edit text") }}</button>
          <button :ref="el => { if (el) deleteButtons[index] = el as HTMLButtonElement }" type="button" :disabled="busy || deleting === index" :aria-expanded="deleting === index" @click="askDelete(index)">{{ t("Delete") }}</button>
        </div>
        <div v-if="deleting === index" class="confirm" role="alertdialog" :aria-label="t('Confirm')" @keydown.esc.stop.prevent="keepNote()" @focusout="leaveConfirm">
          <span>{{ t("Delete this note?") }}</span>
          <button type="button" class="danger" :disabled="busy" @click="confirmDelete">{{ t("Delete") }}</button>
          <button ref="keepButton" type="button" @click="keepNote()">{{ t("Cancel") }}</button>
        </div>
        </template>
        <p v-else>{{ t("Edit text") }}</p>
      </li>
    </ul>
  </section>
</template>
<style scoped>
.notepad { color:#e8e2d0; }
h1 { color:#d8b36a; font-size:1.2rem; }
p { color:#a59d8a; line-height:1.5; }
a { color:#d8b36a; }
label { display:block; margin-bottom:.4rem; }
textarea { box-sizing:border-box; width:100%; resize:vertical; background:#0f0d0a; color:#e8e2d0; border:1px solid #6b604c; border-radius:3px; padding:.6rem; font:inherit; white-space:pre; }
button { background:#3a342a; color:#e8e2d0; border:1px solid #6b604c; border-radius:3px; padding:.35rem .85rem; margin:.4rem .4rem 0 0; font:inherit; cursor:pointer; }
button:hover { border-color:#d8b36a; }
button:disabled { opacity:.5; cursor:default; }
input, select { background:#0f0d0a; color:#e8e2d0; border:1px solid #6b604c; padding:.35rem; font:inherit; max-width:100%; }
li.opened { border-color:#d8b36a; }
h2 { font-size:1rem; margin:0 0 .4rem; color:#d8b36a; overflow-wrap:anywhere; }
h2.untitled { color:#a39a86; font-style:italic; }
.title { display:flex; flex-wrap:wrap; gap:.4rem 1rem; align-items:center; margin-bottom:.5rem; }
.title label:first-child { display:flex; gap:.4rem; align-items:center; flex:1; min-width:12rem; }
.title label:first-child input { flex:1; min-width:0; }
.check { display:flex; gap:.35rem; align-items:center; }
.line { flex-wrap:wrap; display:flex; gap:.4rem; align-items:center; margin:.4rem 0; }
.line input:not([type=checkbox]) { flex:1; min-width:0; }
summary:focus-visible, button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible, a:focus-visible { outline:2px solid #d8b36a; outline-offset:2px; }
ul { list-style:none; padding:0; }
li { border:1px solid #3a342a; background:#1b1712; border-radius:4px; padding:.65rem; margin-bottom:.65rem; }
pre { white-space:pre-wrap; overflow-wrap:anywhere; margin:0; font:inherit; }
.actions { display:flex; flex-wrap:wrap; }
.confirm { display:flex; flex-wrap:wrap; align-items:center; gap:0 .4rem; border:1px solid #e0574a; border-radius:4px; background:#2a1210; padding:.1rem .7rem .4rem; margin-top:.5rem; overflow-wrap:anywhere; }
.confirm span { margin-top:.4rem; color:#ffb3b3; }
button.danger { background:#3a1512; border-color:#e0574a; color:#ff8a7e; }
</style>
