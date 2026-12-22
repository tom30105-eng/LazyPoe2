import { describe, expect, it } from "vitest";
import { NOTE_EDGES, NOTE_MAX, NOTE_MIN, resizeStep, type NoteEdge, type NoteResize } from "./note-resize";
import noteView from "./views/NoteView.vue?raw";
import notepadPanel from "./components/NotepadPanel.vue?raw";
import noteRs from "../src-tauri/src/note_overlay.rs?raw";

// A 320x180 note at (100, 200), pressed at (500, 500) on the screen.
const start = (edge: NoteEdge): NoteResize => ({ edge, x: 500, y: 500, left: 100, top: 200, width: 320, height: 180 });

describe("resizing a screen note", () => {
  it("a press that does not travel is a click, not a resize", () => {
    const r = start("se");
    expect(resizeStep(r, 501, 501, 1)).toBeNull();
    expect(r.moved).toBeUndefined();
  });

  it("grows from the right and bottom, the top-left corner staying put", () => {
    expect(resizeStep(start("se"), 540, 520, 1)).toEqual({ x: 100, y: 200, width: 360, height: 200 });
    expect(resizeStep(start("e"), 540, 900, 1)).toEqual({ x: 100, y: 200, width: 360, height: 180 });
    expect(resizeStep(start("s"), 900, 520, 1)).toEqual({ x: 100, y: 200, width: 320, height: 200 });
  });

  it("from the left or top, the window moves so the opposite edge stays put", () => {
    const r = resizeStep(start("nw"), 460, 480, 1)!;
    expect(r).toEqual({ x: 60, y: 180, width: 360, height: 200 });
    expect(r.x + r.width).toBe(100 + 320);
    expect(r.y + r.height).toBe(200 + 180);
  });

  it("stops at the limits without the opposite edge drifting", () => {
    const small = resizeStep(start("nw"), 900, 900, 1)!;
    expect([small.width, small.height]).toEqual([NOTE_MIN.width, NOTE_MIN.height]);
    expect([small.x + small.width, small.y + small.height]).toEqual([420, 380]);
    const big = resizeStep(start("se"), 5000, 5000, 1)!;
    expect([big.width, big.height]).toEqual([NOTE_MAX.width, NOTE_MAX.height]);
  });

  it("converts the pointer's CSS pixels to the window's physical pixels", () => {
    // At 150 % display scale, 40 CSS pixels are 60 physical ones; an unknown scale counts as 1.
    expect(resizeStep(start("e"), 540, 500, 1.5)!.width).toBe(380);
    expect(resizeStep(start("e"), 540, 500, Number.NaN)!.width).toBe(360);
  });

  it("uses the same limits as Notepad's Width and Height fields and the saved settings", () => {
    expect(notepadPanel).toContain(`field==='width'?160:80`);
    expect(notepadPanel).toContain(`field==='width'?1600:1200`);
    expect(noteRs).toContain(`const MIN_SIZE: (f64, f64) = (${NOTE_MIN.width}., ${NOTE_MIN.height}.);`);
    expect(noteRs).toContain(`const MAX_SIZE: (f64, f64) = (${NOTE_MAX.width}., ${NOTE_MAX.height}.);`);
  });

  it("offers every edge and corner only while the note is unlocked, apart from drag and edit", () => {
    expect(NOTE_EDGES.sort()).toEqual(["e", "n", "ne", "nw", "s", "se", "sw", "w"]);
    // Handles exist only for an unlocked note (a locked one lets every click through).
    expect(noteView).toMatch(/<template v-if="note\.unlocked">\s*<div v-for="edge in NOTE_EDGES"/);
    // Their presses, moves and double-clicks never reach the note's drag or "edit in Notepad".
    const handle = /<div v-for="edge in NOTE_EDGES"[^>]*>/.exec(noteView)![0];
    for (const event of ["pointerdown", "pointermove", "pointerup", "pointercancel", "dblclick"]) expect(handle).toContain(`@${event}.stop`);
    expect(noteView).toMatch(/function startResize\(edge:NoteEdge,e:PointerEvent\)\{\s*if\(!note\.value\?\.unlocked/);
    // One native resize per frame while moving; saved once, on release.
    expect(noteView).toContain(`invoke("resize_note",{...step,done})`);
    expect(noteView).toMatch(/requestAnimationFrame\(\(\)=>\{resizeFrame=0;if\(latestResize\)void resizeTo\(latestResize,false\);\}\)/);
    expect(noteView).toMatch(/async function endResize\(e:PointerEvent\)\{[^}]*resizeTo\(e,true\)/);
  });

  it("the backend refuses a resize while the note is locked, and saves only that note", () => {
    const body = /pub fn resize_note\([\s\S]*?\n\}/.exec(noteRs)![0];
    expect(body).toMatch(/if !unlocked\(&app\)[^{]*\{\s*set_moving\(&label, None\);\s*return Err\("locked"\.into\(\)\);/);
    expect(body).toMatch(/settings::update\(&app, \|s\| \{\s*if !unlocked\(&app\)/);
    expect(body).toContain("let d = s.note_details.get_mut(i).ok_or(\"removed\")?;");
  });
});
