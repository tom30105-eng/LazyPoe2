// Shared by the price check and the market view: how a trade listing's price reads.
import { CDN, CURRENCIES as CRAFT_CURRENCIES } from "./currency";
import { modData } from "../mod-data";
import { t } from "../i18n";

const CURRENCIES: Record<string, string> = {
  divine: "Divine", exalted: "Exalted", chaos: "Chaos", annul: "Annul", regal: "Regal", alch: "Alch", aug: "Aug",
  transmute: "Transmute", vaal: "Vaal", mirror: "Mirror", chance: "Chance", "greater-exalted": "Greater Exalted",
  "perfect-exalted": "Perfect Exalted", "greater-chaos": "Greater Chaos", "perfect-chaos": "Perfect Chaos",
};
export const currencyName = (id: string) => CURRENCIES[id] ?? id;
/** Full game names, for the icons of currencies the crafting list doesn't have. */
const FULL_NAMES: Record<string, string> = {
  "greater-exalted": "Greater Exalted Orb", "perfect-exalted": "Perfect Exalted Orb",
  "greater-chaos": "Greater Chaos Orb", "perfect-chaos": "Perfect Chaos Orb", mirror: "Mirror of Kalandra",
};
/** The same icons as the currencies to craft with (official CDN). */
export const currencyIcon = (id: string): string | undefined => {
  const icon = modData.icons?.[FULL_NAMES[id] ?? ""];
  return CRAFT_CURRENCIES.find((c) => c.id === id)?.icon ?? (icon && CDN + icon);
};
/** "3 min", "5 h", "2 d": how long ago the item was listed. */
export function age(iso: string) {
  const mins = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (!Number.isFinite(mins)) return "";
  if (mins < 60) return `${mins} min`;
  if (mins < 48 * 60) return `${Math.round(mins / 60)} h`;
  return `${Math.round(mins / 1440)} d`;
}

/** A trade-site error as the user reads it (its rate limit: how long to wait). */
export function errorText(e: unknown) {
  const text = String(e);
  const wait = /^wait:(\d+)/.exec(text);
  return wait ? t("The trade site limits searches: try again in {secs} s.", { secs: wait[1] }) : t("Prices unavailable: {error}", { error: text });
}
