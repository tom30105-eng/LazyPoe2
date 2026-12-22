import { DRAG_THRESHOLD } from "./note-drag";

/** The edge or corner a note is resized from. */
export type NoteEdge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
export const NOTE_EDGES: NoteEdge[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

/** Smallest and largest note window, in physical pixels: the Notepad fields' limits (note_overlay.rs). */
export const NOTE_MIN = { width: 160, height: 80 };
export const NOTE_MAX = { width: 1600, height: 1200 };

/**
 * A resize in progress: the edge held, the pointer's screen position at the press (CSS pixels) and
 * the window's place and size then (physical pixels).
 */
export interface NoteResize {
  edge: NoteEdge;
  x: number;
  y: number;
  left: number;
  top: number;
  width: number;
  height: number;
  moved?: boolean;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * The window's place and size (physical pixels) for the pointer at (screenX, screenY), or null while
 * the press is still a click. From the left or top, the opposite edge stays put, also at the limits.
 */
export function resizeStep(r: NoteResize, screenX: number, screenY: number, scale: number) {
  if (!r.moved && Math.hypot(screenX - r.x, screenY - r.y) < DRAG_THRESHOLD) return null;
  r.moved = true;
  const ratio = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const dx = (screenX - r.x) * ratio;
  const dy = (screenY - r.y) * ratio;
  let { left: x, top: y, width, height } = r;
  if (r.edge.includes("e")) width = clamp(r.width + dx, NOTE_MIN.width, NOTE_MAX.width);
  if (r.edge.includes("w")) {
    width = clamp(r.width - dx, NOTE_MIN.width, NOTE_MAX.width);
    x = r.left + r.width - width;
  }
  if (r.edge.includes("s")) height = clamp(r.height + dy, NOTE_MIN.height, NOTE_MAX.height);
  if (r.edge.includes("n")) {
    height = clamp(r.height - dy, NOTE_MIN.height, NOTE_MAX.height);
    y = r.top + r.height - height;
  }
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
}
