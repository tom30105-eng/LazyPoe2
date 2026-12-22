import { describe, expect, it } from "vitest";
import overlayView from "./views/OverlayView.vue?raw";
import titleBar from "./components/TitleBar.vue?raw";
import overlayRust from "../src-tauri/src/overlay.rs?raw";

// The overlay's × (no component test tooling in this repo: checked on the source).
describe("overlay close button", () => {
  const actions = overlayView.match(/<div ref="actions" class="actions">([\s\S]*?)\n\s*<\/div>/)?.[1] ?? "";
  const buttons: string[] = [...(actions.match(/<button[\s\S]*?<\/button>/g) ?? [])];
  const close = buttons[buttons.length - 1] ?? "";

  it("is always there, last on the right, in the row every view shares", () => {
    expect(close).toContain('class="icon close"');
    expect(close).not.toContain("v-if");
    expect(buttons[buttons.length - 2]).toContain('class="icon pin"');
    expect(overlayView.match(/name="x"/g)).toHaveLength(1);
    // The row itself has no condition, and comes before the views.
    expect(overlayView.indexOf('class="actions"')).toBeLessThan(overlayView.indexOf("<ScreenReadView"));
  });

  it("looks like its neighbours, with a label, and turns red like the main window's", () => {
    expect(close).toContain('<AppIcon name="x" style="width:18px;height:18px" />');
    expect(close).toContain(`:title="t('Close')" :aria-label="t('Close')"`);
    const red = titleBar.match(/button\.close:hover \{ background: (#\w+)/)![1];
    expect(overlayView).toContain(`.actions .icon.close:hover { background: ${red};`);
  });

  it("closes with hide(), without starting a move or a resize", () => {
    expect(close).toContain('@click="hide"');
    expect(overlayView).toMatch(/const hide = \(\) => \{ invalidateWindowWork\(\); return invoke\("hide_overlay"\); \};/);
    expect(overlayView).toMatch(/closest\("button, [^"]*"\)\) return;/);
    const level = (rule: RegExp) => Number(overlayView.match(rule)![1]);
    expect(level(/\.actions \{[^}]*z-index: (\d+)/)).toBeGreaterThan(level(/\.resize \{[^}]*z-index: (\d+)/));
  });

  it("leaves room for the title in a narrow overlay", () => {
    expect(overlayView).toContain("width: clamp(20px, 5.4vw, 28px)");
    expect(overlayView).toMatch(/\.tabs \{ display: flex; flex-wrap: wrap;/);
    expect(overlayView).toContain(".panel :deep(h2) { overflow-wrap: break-word; }");
  });

  it("closes only the clicked window and forgets it was pinned", () => {
    expect(overlayRust).toMatch(/pub fn hide_overlay\(app: AppHandle, window: WebviewWindow\) \{\s*if is_current\(&app, &window\) \{\s*hide\(&app\);\s*\} else \{\s*close_left_behind\(&app, &window\);/);
    expect(overlayRust).toMatch(/pub fn hide\(app: &AppHandle\) \{[\s\S]*?state\.pinned\.store\(false/);
    expect(overlayView).toMatch(/"overlay-hidden", \(\{ payload \}\) => \{\s*if \(!forMe\(payload\)\) return;\s*invalidateWindowWork\(\);\s*pinned\.value = false;/);
  });
});
