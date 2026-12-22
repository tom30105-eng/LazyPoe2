import { describe, expect, it } from "vitest";
import { dragStep, dragTarget, type NoteDrag } from "./note-drag";

describe("note drag", () => {
  const start: NoteDrag = { x: 100, y: 200, left: 80, top: 90 };
  it("follows the pointer from where the window started", () => {
    expect(dragTarget(start, 150, 180, 1)).toEqual({ x: 130, y: 70 });
    expect(dragTarget(start, 100, 200, 1)).toEqual({ x: 80, y: 90 });
  });
  it("converts the pointer's CSS pixels to the window's physical pixels", () => {
    expect(dragTarget(start, 110, 210, 1.5)).toEqual({ x: 95, y: 105 });
  });
  it("treats an invalid scale as 1", () => {
    expect(dragTarget(start, 110, 210, 0)).toEqual({ x: 90, y: 100 });
    expect(dragTarget(start, 110, 210, NaN)).toEqual({ x: 90, y: 100 });
  });
  it("click without movement does nothing", () => {
    const drag = { ...start };
    // Pressed and released in place, or with a hand tremor: no move, no save.
    expect(dragStep(drag, 100, 200, 1)).toBeNull();
    expect(dragStep(drag, 101, 201, 1.5)).toBeNull();
    expect(drag.moved).toBeFalsy();
  });
  it("becomes a drag past the threshold and stays one, even back at the start", () => {
    const drag = { ...start };
    expect(dragStep(drag, 110, 200, 1)).toEqual({ x: 90, y: 90 });
    expect(dragStep(drag, 100, 200, 1)).toEqual({ x: 80, y: 90 });
  });
});
