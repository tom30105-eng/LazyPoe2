import type { NoteAppearance } from './note-appearance';
import { defaultNoteAppearance } from './note-appearance';
export type NoteMode = 'text' | 'bullets' | 'tasks';
export type Priority = 'none' | 'low' | 'normal' | 'high';
export interface NoteLine { text: string; checked: boolean; priority: Priority }
/** `title` names the note: always shown in Notepad, on the screen note only when `showTitle` is on. */
export interface NoteDetails { mode: NoteMode; lines: NoteLine[]; appearance: NoteAppearance; title: string; showTitle: boolean }
export const priorityIcons: Record<Priority, string> = { none: '—', low: '↓', normal: '◆', high: '↑!' };
/** Longest note title kept, in characters (the same bound as the Rust side). */
export const TITLE_MAX = 80;
/** Legacy content is never split or interpreted until the user explicitly selects a list. */
export function noteDetails(): NoteDetails {
  return { mode: 'text', lines: [], appearance: defaultNoteAppearance(), title: '', showTitle: false };
}
/** Saved details with the fields added later filled in (notes saved before titles existed). */
export function withNoteDefaults(saved: Partial<NoteDetails> | undefined): NoteDetails {
  const d = noteDetails();
  if (!saved) return d;
  return {
    ...d, ...saved,
    title: typeof saved.title === 'string' ? cleanTitle(saved.title) : '',
    showTitle: saved.showTitle === true,
    appearance: { ...d.appearance, ...saved.appearance },
  };
}
/** A title as stored: one line, bounded. */
export function cleanTitle(title: string): string {
  return [...title.replace(/\p{Cc}/gu, '')].slice(0, TITLE_MAX).join('');
}
/** How Notepad names a note: its title, or "Note N" (1-based) when it has none. */
export function noteLabel(details: NoteDetails, index: number): { text: string; placeholder: boolean } {
  const title = details.title.trim();
  return title ? { text: title, placeholder: false } : { text: `Note ${index + 1}`, placeholder: true };
}
/** The title shown on the screen note, or nothing. */
export function screenTitle(details: NoteDetails): string {
  return details.showTitle ? details.title.trim() : '';
}
export function changeNoteMode(text: string, details: NoteDetails, mode: NoteMode): NoteDetails {
  return { ...details, mode, lines: mode !== 'text' && !details.lines.length
    ? text.split('\n').map(text => ({ text, checked: false, priority: 'none' })) : details.lines };
}
export function copyNote(text: string, details: NoteDetails): string {
  if (details.mode === 'text') return text;
  return details.lines.map(line => `${details.mode === 'tasks' ? (line.checked ? '[x]' : '[ ]') : '•'} ${line.priority === 'none' ? '' : `${priorityIcons[line.priority]} `}${line.text}`).join('\n');
}

/** Creation only: legacy defaults remain unchanged. */
export function newNoteDetails(): NoteDetails {
  const d = noteDetails();
  return { ...d, appearance: { ...d.appearance, background: 0 } };
}
