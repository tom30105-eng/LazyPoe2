import { describe, expect, it } from "vitest";
import noteView from "./views/NoteView.vue?raw";
import notesCap from "../src-tauri/capabilities/notes.json";

// The screen note's × (no component test tooling in this repo: checked on the source).
describe("screen note close button", () => {
  const button = noteView.match(/<button[^>]*class="close"[^>]*>/)?.[0] ?? "";
  it("exists only while the note is unlocked", () => {
    expect(button).toContain('v-if="note.unlocked"');
  });
  it("never starts a drag and only hides the note", () => {
    expect(button).toContain("@pointerdown.stop");
    expect(button).toContain("@pointerup.stop");
    expect(button).toContain('@click.stop="close"');
    expect(noteView).toMatch(/function close\(\)\{if\(note\.value\?\.unlocked\)void invoke\("hide_note"\)/);
    expect(noteView).not.toMatch(/invoke\("(delete|remove)_note"/);
  });
  it("has an English label and the window may call hide_note", () => {
    expect(button).toContain(":aria-label=\"t('Hide from screen (stays in Notepad)')\"");
    expect(notesCap.permissions).toContain("allow-hide-note");
  });
  it("double-click opens the note in Notepad only when unlocked and not dragged; never from the ×", () => {
    expect(noteView).toContain('@dblclick="openInNotepad"');
    expect(noteView).toMatch(/function openInNotepad\(\)\{if\(note\.value\?\.unlocked && !dragged\)void invoke\("edit_note"\)/);
    expect(noteView).toContain('dragged=drag?.moved===true');
    expect(button).toContain('@dblclick.stop');
    expect(notesCap.permissions).toContain('allow-edit-note');
  });
});
