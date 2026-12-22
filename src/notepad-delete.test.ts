import { afterEach, describe, expect, it, vi } from "vitest";
import { createRenderer, h, nextTick, ssrContextKey, type Component } from "vue";
import { invoke } from "@tauri-apps/api/core";
import NotepadPanel from "./components/NotepadPanel.vue";
import notepadPanel from "./components/NotepadPanel.vue?raw";
import type { Settings } from "./settings";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));

interface Node { text: string; props: Record<string, unknown>; children: Node[]; parent?: Node }
const node = (text = ""): Node => ({ text, props: {}, children: [] });
const renderer = createRenderer<Node, Node>({
  createElement: () => node(), createText: node, createComment: node,
  setText: (n, text) => { n.text = text; }, setElementText: (n, text) => { n.text = text; n.children = []; },
  patchProp: (n, key, _old, value) => { n.props[key] = value; },
  insert(n, parent, anchor) { n.parent = parent; const at = anchor ? parent.children.indexOf(anchor) : -1; if (at < 0) parent.children.push(n); else parent.children.splice(at, 0, n); },
  remove(n) { if (n.parent) n.parent.children = n.parent.children.filter(c => c !== n); },
  parentNode: n => n.parent ?? null, nextSibling: () => null,
});
afterEach(() => { vi.clearAllMocks(); });

interface State {
  deleting: number | null;
  askDelete: (index: number) => Promise<void>;
  keepNote: (refocus?: boolean) => void;
  leaveConfirm: (event: FocusEvent) => void;
  confirmDelete: () => Promise<void>;
}
const saves = () => vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd === "save_settings");

function mountPanel() {
  vi.mocked(invoke).mockImplementation(async (_cmd, args) => (args as { changes: Partial<Settings> }).changes as never);
  const app = renderer.createApp({ render: () => h({ ...NotepadPanel, render: () => null } as unknown as Component, {
    settings: { notepad: ["first", "second"], noteDetails: [] } as unknown as Settings,
  }) });
  app.provide(ssrContextKey, { modules: new Set() });
  app.mount(node());
  const state = (app._instance!.subTree.component as unknown as { setupState: State }).setupState;
  return { app, state };
}

describe("deleting a notepad note", () => {
  it("asks first, and Cancel keeps the note", async () => {
    const { app, state } = mountPanel();
    await state.askDelete(1);
    expect(state.deleting).toBe(1);
    expect(saves()).toHaveLength(0);
    state.keepNote();
    await nextTick();
    expect(state.deleting).toBeNull();
    expect(saves()).toHaveLength(0);
    app.unmount();
  });

  it("a click elsewhere keeps the note, a click inside the confirmation does not dismiss it", async () => {
    const { app, state } = mountPanel();
    await state.askDelete(0);
    const inside = {}, box = { contains: (n: unknown) => n === inside };
    state.leaveConfirm({ currentTarget: box, relatedTarget: inside } as unknown as FocusEvent);
    expect(state.deleting).toBe(0);
    state.leaveConfirm({ currentTarget: box, relatedTarget: null } as unknown as FocusEvent);
    expect(state.deleting).toBeNull();
    expect(saves()).toHaveLength(0);
    app.unmount();
  });

  it("confirming removes only that note", async () => {
    const { app, state } = mountPanel();
    await state.askDelete(0);
    await state.confirmDelete();
    expect(state.deleting).toBeNull();
    expect(saves()).toHaveLength(1);
    expect((saves()[0][1] as { changes: Settings }).changes.notepad).toEqual(["second"]);
    app.unmount();
  });

  it("the Delete button only asks; Escape and Cancel are wired to keep the note", () => {
    expect(notepadPanel).toMatch(/@click="askDelete\(index\)">\{\{ t\("Delete"\) \}\}/);
    expect(notepadPanel).not.toMatch(/@click="remove\(index\)"/);
    expect(notepadPanel).toContain(`@keydown.esc.stop.prevent="keepNote()" @focusout="leaveConfirm"`);
    expect(notepadPanel).toContain(`@click="confirmDelete">{{ t("Delete") }}`);
    expect(notepadPanel).toContain(`@click="keepNote()">{{ t("Cancel") }}`);
  });
});
