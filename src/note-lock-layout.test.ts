import { describe, expect, it } from "vitest";
import noteView from "./views/NoteView.vue?raw";

describe("screen note lock geometry", () => {
  it("reserves the same hint space when locked, including wrapping and close-button clearance", () => {
    const hint = noteView.match(/<small\b[^>]*>/)![0];
    expect(hint).not.toMatch(/v-if|v-show/);
    expect(hint).toContain(`:class="{hidden:!note.unlocked}"`);
    expect(hint).toContain(`:aria-hidden="!note.unlocked"`);
    expect(noteView).toContain("small.hidden{visibility:hidden;pointer-events:none;}");
    expect(noteView).toContain("small{padding-right:26px;}");
    // Editing uses an inset outline, never a border that changes content coordinates.
    const editable = noteView.match(/section\.editable\{([^}]+)\}/)![1];
    expect(editable).toContain("outline-offset:-1px");
    expect(editable).not.toMatch(/(?:padding|margin|border|width|height):/);
    expect(noteView).toMatch(/section\{[^}]*pointer-events:none/);
    // Hidden controls cannot collapse flow: close and resize controls are out of flow.
    expect(noteView).toMatch(/\.close\{position:absolute/);
    expect(noteView).toMatch(/\.resize\{position:fixed/);
  });
});
