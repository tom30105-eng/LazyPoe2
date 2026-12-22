// How Wealth writes numbers and times: never more than two decimals.
import { language } from "../i18n";

const two = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export function num(n: number): string {
  if (n > 0 && n < 0.005) return "<0.01";
  return two.format(Math.abs(n) < 0.005 ? 0 : n);
}
export const signed = (n: number) => (n >= 0.005 ? `+${num(n)}` : num(n));

/** "1 h 02 min", "12 min", "45 s". */
export function duration(seconds: number): string {
  if (language.value === "zh-TW") {
    if (seconds < 60) return `${Math.round(seconds)} 秒`;
    const minutes = Math.round(seconds / 60);
    return minutes < 60 ? `${minutes} 分` : `${Math.floor(minutes / 60)} 小時 ${minutes % 60} 分`;
  }
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
}

const pad = (n: number) => String(n).padStart(2, "0");
const MONTHS = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  fr: ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."],
  es: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"],
};
const day = (d: Date, locale: keyof typeof MONTHS) => `${d.getDate()} ${MONTHS[locale][d.getMonth()]}`;
/** "20 Dec 17:25" (with the year when it isn't this one). */
export function when(at: number, now = Date.now()): string {
  const d = new Date(at);
  const locale = language.value;
  if (locale === "zh-TW") {
    const year = d.getFullYear() === new Date(now).getFullYear() ? "" : `${d.getFullYear()} 年 `;
    return `${year}${d.getMonth() + 1} 月 ${d.getDate()} 日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  return `${day(d, locale)}${d.getFullYear() === new Date(now).getFullYear() ? "" : ` ${d.getFullYear()}`} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export interface Label { x: number; text: string; anchor: "start" | "middle" | "end" }
/** The dates written under the curve: as many points' as fit, the first and last ones first. */
export function dateLabels(points: { x: number; at: number }[], left: number, right: number): Label[] {
  const first = points[0], last = points[points.length - 1];
  if (!first || !last) return [];
  const char = 6.2, gap = 12;
  const placed: { from: number; to: number; label: Label }[] = [];
  const place = (p: { x: number; at: number }) => {
    const text = when(p.at, last.at), width = text.length * char;
    const anchor = p.x - width / 2 < left ? "start" : p.x + width / 2 > right ? "end" : "middle";
    const from = anchor === "start" ? p.x : anchor === "end" ? p.x - width : p.x - width / 2;
    if (placed.some((o) => from < o.to + gap && from + width + gap > o.from)) return;
    placed.push({ from, to: from + width, label: { x: p.x, text, anchor } });
  };
  place(last);
  place(first);
  points.slice(1, -1).forEach(place);
  return placed.sort((a, b) => a.from - b.from).map((p) => p.label);
}
