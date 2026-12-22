/** Persisted overlay appearance. Text remains in the existing plain-text notepad. */
export interface NoteAppearance {
  pinned: boolean;
  font: 'sans-serif' | 'serif' | 'monospace';
  size: number;
  color: string;
  background: number;
  x: number;
  y: number;
  width: number;
  height: number;
}
export const defaultNoteAppearance = (): NoteAppearance => ({
  pinned: false, font: 'sans-serif', size: 20, color: '#e8e2d0',
  background: 0.8, x: 80, y: 80, width: 320, height: 180,
});
export function normalizeNoteAppearance(value: Partial<NoteAppearance>): NoteAppearance {
  const defaults = defaultNoteAppearance();
  const number = (v: unknown, fallback: number, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
  return {
    pinned: value.pinned === true,
    font: ['sans-serif', 'serif', 'monospace'].includes(value.font ?? '') ? value.font! : defaults.font,
    size: number(value.size, defaults.size, 12, 72),
    color: /^#[0-9a-f]{6}$/i.test(value.color ?? '') ? value.color! : defaults.color,
    background: number(value.background, defaults.background, 0, 1),
    x: number(value.x, defaults.x, -100000, 100000),
    y: number(value.y, defaults.y, -100000, 100000),
    width: number(value.width, defaults.width, 160, 1600),
    height: number(value.height, defaults.height, 80, 1200),
  };
}
