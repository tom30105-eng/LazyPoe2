import { describe, expect, it, vi } from "vitest";
// @ts-expect-error Node-only: the test reads the stylesheet from disk
import { readFileSync } from "node:fs";
import { applyStartupTheme, applyTheme, normalizeTheme, THEME_CACHE_KEY } from "./theme";
import { applyChanges } from "./settings";
// From disk: Vite gives CSS imported with ?raw as an empty string in tests.
const themeCss: string = readFileSync(new URL("./theme.css", import.meta.url), "utf8");
describe("theme persistence", () => {
 it("switches repeatedly and restores the exact Original attribute state", () => {
  const dataset: Record<string, string> = {};
  vi.stubGlobal("document", { documentElement: { dataset } });
  try {
   applyTheme("amethyst");
   expect(dataset.theme).toBe("amethyst");
   applyTheme("minimal");
   expect(dataset).toEqual({});
   applyTheme("amethyst");
   applyTheme("future");
   expect(dataset).toEqual({ theme: "amethyst" });
  } finally { vi.unstubAllGlobals(); }
 });
 it("paints a new window with the last saved theme before the settings load", () => {
  const dataset: Record<string, string> = {};
  const stored = new Map<string, string>();
  vi.stubGlobal("document", { documentElement: { dataset } });
  vi.stubGlobal("localStorage", { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v) });
  try {
   applyStartupTheme(); // Nothing remembered yet: the main theme, like the settings default.
   expect(dataset.theme).toBe("amethyst");
   applyTheme("minimal"); // Settings loaded in one window…
   expect(stored.get(THEME_CACHE_KEY)).toBe("minimal");
   dataset.theme = "amethyst"; // …a window opened later starts on Minimal, not Amethyst.
   applyStartupTheme();
   expect(dataset).toEqual({});
   stored.set(THEME_CACHE_KEY, "future");
   applyStartupTheme();
   expect(dataset.theme).toBe("amethyst");
  } finally { vi.unstubAllGlobals(); }
 });
 it("still applies the theme when local storage is unavailable", () => {
  const dataset: Record<string, string> = {};
  vi.stubGlobal("document", { documentElement: { dataset } });
  vi.stubGlobal("localStorage", { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); } });
  try {
   applyStartupTheme();
   expect(dataset.theme).toBe("amethyst");
   applyTheme("minimal");
   expect(dataset).toEqual({});
  } finally { vi.unstubAllGlobals(); }
 });
 it("keeps the overlay and price labels windows transparent in Amethyst", () => {
  const css = themeCss;
  for (const rule of css.match(/^:root\[data-theme="amethyst"\][^{\s]*\s*\{[^}]*\}/gm) ?? []) {
   if (/background/.test(rule)) expect(rule).toMatch(/:not\(\.overlay\):not\(\.labels\)/);
  }
 });
 it("leaves Minimal untouched: every rule waits for the Amethyst attribute", () => {
  const css = themeCss.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@media[^{]*\{/g, "");
  const selectors = (css.match(/[^{}]+(?=\{)/g) ?? []).flatMap((list: string) => {
   const out = [""];
   let depth = 0;
   for (const c of list) {
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === "," && depth === 0) out.push(""); else out[out.length - 1] += c;
   }
   return out.map((s) => s.trim()).filter(Boolean);
  });
  expect(selectors.length).toBeGreaterThan(10);
  for (const selector of selectors) expect(selector).toMatch(/^:root\[data-theme="amethyst"\]/);
 });
 it("leaves the coloured buttons their own background, so their text stays readable", () => {
  // The generic grey used to win over every component: black on near-black for Refresh and the update button.
  const lists = [...themeCss.matchAll(/^:root\[data-theme="amethyst"\] (?::is\(button,select.*?textarea\)|button:hover):not\(:where\((.*)\)\) \{ background-color/gm)].map((m) => m[1].split(", "));
  expect(lists).toHaveLength(2); // At rest and on hover.
  expect(lists[1]).toEqual(lists[0]);
  const css = (file: string): string => readFileSync(new URL(file, import.meta.url), "utf8");
  const luminance = (hex: string) => {
   const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
   return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (const [file, rule, kept] of [
   ["./components/WealthPanel.vue", "button.refresh", ".wealth .refresh"],
   ["./views/MainView.vue", ".update-banner button", ".update-banner button"],
  ]) {
   expect(lists[0]).toContain(kept);
   const body = css(file).split(`\n${rule} {`)[1]?.split("}")[0] ?? "";
   const back = /background: (#[0-9a-f]{6})/.exec(body)?.[1] ?? "";
   const text = /[^-]color: (#[0-9a-f]{6})/.exec(body)?.[1] ?? "";
   expect(back).toBe("#2fd6a6");
   expect((luminance(back) + 0.05) / (luminance(text) + 0.05)).toBeGreaterThanOrEqual(4.5);
  }
 });
 it("paints no grey field behind the title bar controls, but keeps their hover", () => {
  expect(themeCss).toContain(`:root[data-theme="amethyst"] .titlebar .buttons button:not(:hover) { background-color:transparent; }`);
  expect(themeCss).toMatch(/\.titlebar \.buttons button\.close:hover \{ background-color:#b3302a; \}/);
 });
 it("scales the art to windows wider than it, so its own left edge never shows as a border", () => {
  // The texture is 1672×941: past that ratio, height-only sizing left a seam inside two-column items.
  expect(themeCss).toMatch(/@media \(min-aspect-ratio: 1672\/941\) \{\s*:root\[data-theme="amethyst"\] :is\(\.window, \.panel\):not\(\.panel \.panel\):not\(\.window \.panel\) \{ background-size:cover !important; \}/);
  // One rune: the panel and the item name's bar draw the same art, anchored to the window.
  expect(themeCss.match(/amethyst-rune-texture\.png/g)).toHaveLength(3);
  expect(themeCss).toMatch(/background-repeat:no-repeat !important/);
 });
 it("keeps the item colour in the title bar, see-through so the art stays visible", () => {
  const rule = /\.panel\[style\*="--head-tint"\] \.item-head \{([^}]*)\}/.exec(themeCss)?.[1] ?? "";
  expect(rule).toMatch(/--tint:color-mix\(in srgb, var\(--head-tint\) 32%, transparent\)/);
  expect(rule).toMatch(/background:var\(--tint\)/);
 });
 it("keeps overlay text and controls inside the artwork's own frame", () => {
  // Frame of the 1672x941 texture: 14px from the top, 16px from the right and bottom (texture pixels).
  const panel = /:root\[data-theme="amethyst"\]\.overlay \.panel \{([^}]*)\}/.exec(themeCss)?.[1] ?? "";
  expect(panel).toContain("--art-top:calc(max(100vh, 340px) * 16 / 941)");
  expect(panel).toContain("--art-side:calc(max(100vh, 340px) * 18 / 941)");
  expect(panel).toContain("padding:calc(0.6rem + var(--art-top)) calc(0.8rem + var(--art-side)) calc(0.6rem + var(--art-side)) calc(0.8rem + var(--art-left))");
  // Wider than the art: its left edge and top-left flourish show, scaled to the width.
  expect(themeCss).toContain(".overlay .panel { --art-top:calc(100vw * 30 / 1672); --art-side:calc(100vw * 18 / 1672); --art-left:calc(100vw * 38 / 1672); }");
  // The sticky name moves by exactly the extra padding, so it still reaches the window edge.
  const head = /\.overlay \.panel \.item-head \{([^}]*)\}/.exec(themeCss)?.[1] ?? "";
  expect(head).toContain("top:calc(-0.6rem - var(--art-top))");
  expect(head).toContain("margin-top:calc(-0.45rem - var(--art-top))");
  expect(head).toContain("padding-top:calc(0.45rem + var(--art-top))");
 });
 it("hides what scrolls under the item's name with the very art behind it, tint on top", () => {
  // Same image, size and place as the panel, both anchored to the window: the bar shows exactly
  // the art behind it, so it looks see-through while hiding the lines scrolling under it.
  expect(themeCss).toContain(':root[data-theme="amethyst"].overlay .panel { background-attachment:fixed !important; }');
  const bar = /\.overlay \.panel \.item-head \{\s*background-color:#101013;([^}]*)\}/.exec(themeCss)?.[1] ?? "";
  for (const part of ['background-image:url("./assets/amethyst-rune-texture.png")', "background-attachment:fixed", "background-size:auto max(100%, 340px)", "background-position:top right"]) expect(bar).toContain(part);
  const tinted = /\.overlay \.panel\[style\*="--head-tint"\] \.item-head \{([^}]*)\}/.exec(themeCss)?.[1] ?? "";
  expect(tinted).toContain('background-image:linear-gradient(to bottom, var(--tint) 0%, color-mix(in srgb, var(--tint) 55%, transparent) 45%, transparent 100%), url("./assets/amethyst-rune-texture.png")');
  expect(tinted).toContain("background-attachment:scroll, fixed");
  // Wider than the art, both cover the window the same way.
  expect(themeCss).toMatch(/\.overlay \.panel \.item-head \{ background-size:cover; \}/);
  expect(themeCss).toMatch(/\.overlay \.panel\[style\*="--head-tint"\] \.item-head \{ background-size:100% 100%, cover; \}/);
 });
 it("defaults missing and unknown values to Amethyst", () => {
  for (const value of [undefined, null, "", "future", "original", "obsidian"]) expect(normalizeTheme(value)).toBe("amethyst");
 });
 it("keeps an explicit Minimal choice and migration marker while preserving custom styles", () => {
  const before = { theme: "minimal", themeMigrated: true, noteDetails: [{ color: "#123456" }], textColors: { currentMods: "#abcdef" } };
  const saved = JSON.parse(JSON.stringify(applyChanges(before, { theme: "amethyst" })));
  expect(normalizeTheme(saved.theme)).toBe("amethyst");
  expect(saved.themeMigrated).toBe(true);
  expect(saved.noteDetails).toEqual(before.noteDetails);
  expect(saved.textColors).toEqual(before.textColors);
  expect(normalizeTheme(applyChanges(saved, { theme: "minimal" }).theme)).toBe("minimal");
 });
});
