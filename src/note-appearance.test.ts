import { describe, expect, it } from 'vitest';
import { defaultNoteAppearance, normalizeNoteAppearance } from './note-appearance';
describe('note appearance', () => {
  it('defaults old notes to hidden and readable', () => {
    expect(normalizeNoteAppearance({})).toEqual(defaultNoteAppearance());
  });
  it('bounds malformed persisted values and rejects arbitrary CSS', () => {
    const actual = normalizeNoteAppearance({ size: Infinity, background: -1, width: 1, height: 9000, color: 'red;display:none', font: 'url(x)' as never });
    expect(actual.size).toBe(20);
    expect(actual.background).toBe(0);
    expect(actual.width).toBe(160);
    expect(actual.height).toBe(1200);
    expect(actual.color).toBe('#e8e2d0');
    expect(actual.font).toBe('sans-serif');
  });
  it('round trips explicit choices', () => {
    const value = { ...defaultNoteAppearance(), pinned: true, font: 'monospace' as const, background: 0, x: -500 };
    expect(normalizeNoteAppearance(JSON.parse(JSON.stringify(value)))).toEqual(value);
  });
});
