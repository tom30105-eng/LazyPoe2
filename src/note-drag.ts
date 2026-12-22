/** Where a dragged note started: the pointer's screen position (CSS pixels) and the window's (physical pixels). */
export interface NoteDrag { x: number; y: number; left: number; top: number; moved?: boolean }

/** Pointer travel (CSS pixels) below which a press is a click, not a drag. */
export const DRAG_THRESHOLD = 3;

/** The note window's physical position for the pointer at (screenX, screenY), in CSS pixels. */
export function dragTarget(drag: NoteDrag, screenX: number, screenY: number, scale: number) {
  const ratio = Number.isFinite(scale) && scale > 0 ? scale : 1;
  return {
    x: Math.round(drag.left + (screenX - drag.x) * ratio),
    y: Math.round(drag.top + (screenY - drag.y) * ratio),
  };
}

/**
 * The window move for the pointer at (screenX, screenY), or null while the press is still a click.
 * Once the pointer has travelled past the threshold the press stays a drag until released.
 */
export function dragStep(drag: NoteDrag, screenX: number, screenY: number, scale: number) {
  if (!drag.moved && Math.hypot(screenX - drag.x, screenY - drag.y) < DRAG_THRESHOLD) return null;
  drag.moved = true;
  return dragTarget(drag, screenX, screenY, scale);
}
