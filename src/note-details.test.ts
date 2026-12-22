import { describe, it, expect } from 'vitest';
import { newNoteDetails, noteDetails, changeNoteMode, copyNote, withNoteDefaults, noteLabel, screenTitle, cleanTitle, TITLE_MAX } from './note-details';
describe('note titles', () => {
  it('fills in an empty, hidden title for notes saved before titles existed', () => {
    const old = JSON.parse('{"mode":"tasks","lines":[{"text":"x","checked":true,"priority":"high"}],"appearance":{"pinned":true,"size":30}}');
    const d = withNoteDefaults(old);
    expect([d.title, d.showTitle]).toEqual(['', false]);
    expect(d.lines[0].checked).toBe(true);
    expect([d.appearance.pinned, d.appearance.size, d.appearance.font]).toEqual([true, 30, 'sans-serif']);
    expect(withNoteDefaults(undefined)).toEqual(noteDetails());
  });
  it('names untitled notes "Note N" in Notepad only', () => {
    expect(noteLabel(noteDetails(), 0)).toEqual({ text: 'Note 1', placeholder: true });
    expect(noteLabel({ ...noteDetails(), title: '  Boss route ' }, 4)).toEqual({ text: 'Boss route', placeholder: false });
    expect(screenTitle({ ...noteDetails(), showTitle: true })).toBe('');
  });
  it('shows the title on screen only when asked', () => {
    const titled = { ...noteDetails(), title: 'Boss route' };
    expect(screenTitle(titled)).toBe('');
    expect(screenTitle({ ...titled, showTitle: true })).toBe('Boss route');
  });
  it('keeps titles on one line and bounded', () => {
    expect(cleanTitle('a\nb\tc')).toBe('abc');
    expect([...cleanTitle('é'.repeat(200))].length).toBe(TITLE_MAX);
  });
});
describe('note modes', () => {
  const text = '  [x] literal regex\r\n• untouched\n';
  it('preserves legacy text exactly without parsing', () => {
    expect(copyNote(text, noteDetails())).toBe(text);
    expect(noteDetails().lines).toEqual([]);
  });
  it('creates bullets only on explicit selection and retains line content', () => {
    const list = changeNoteMode(text, noteDetails(), 'bullets');
    expect(list.lines.map(line => line.text).join('\n')).toBe(text);
    expect(copyNote(text, list)).toContain('•   [x] literal regex');
  });
  it('persists tasks and priorities across mode changes without losing original text', () => {
    const tasks = changeNoteMode(text, noteDetails(), 'tasks');
    tasks.lines[0].checked = true;
    tasks.lines[0].priority = 'high';
    const saved = JSON.parse(JSON.stringify(tasks));
    expect(copyNote(text, saved)).toContain('[x] ↑!');
    const plain = changeNoteMode(text, saved, 'text');
    expect(copyNote(text, plain)).toBe(text);
    expect(changeNoteMode(text, plain, 'tasks').lines[0].checked).toBe(true);
  });
});

it('creates transparent independent drafts without changing legacy appearance', () => {
 const draft = newNoteDetails();
 expect(draft.appearance.background).toBe(0);
 expect(draft.appearance.pinned).toBe(false);
 expect(withNoteDefaults(undefined).appearance.background).toBe(0.8);
 draft.appearance.background = 0.45;
 draft.title = 'Route'; draft.showTitle = true;
 const tasks = changeNoteMode('one\ntwo', draft, 'tasks');
 tasks.lines[0].checked = true; tasks.lines[0].priority = 'high';
 const reopened = withNoteDefaults(JSON.parse(JSON.stringify(tasks)));
 expect(reopened).toEqual(tasks);
 expect(reopened.appearance.background).toBe(0.45);
 expect(newNoteDetails().appearance.background).toBe(0);
});
