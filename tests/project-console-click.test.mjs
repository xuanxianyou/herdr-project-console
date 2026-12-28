// Regression: clicking an inbox row must hand the click's event context (ecx) to openItem,
// not the render context. The test evaluates the real main.js, renders a waiting row,
// triggers its on_click handler with a separate event cx, and checks that notify happens
// on the event context.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as core from "../mods/project-console/console-core.js";
import * as i18n from "../mods/project-console/i18n.js";
import * as sharedUi from "../mods/project-console/console-shared.js";

const source = readFileSync(new URL("../mods/project-console/main.js", import.meta.url), "utf8");

function node() {
  const n = { elId: null, kids: [], onClick: null };
  let p;
  const impl = {
    id(v) { n.elId = v; return p; },
    child(c) {
      if (c === undefined || c === null) throw new Error("child(value) expects an element, a string, or an entity");
      n.kids.push(c); return p;
    },
    children(list) {
      for (const c of list ?? []) {
        if (c === undefined || c === null) throw new Error("child(value) expects an element, a string, or an entity");
        n.kids.push(c);
      }
      return p;
    },
    when(cond, fn) { if (cond) fn(p); return p; },
    on_click(fn) { n.onClick = fn; return p; },
  };
  p = new Proxy(n, {
    get(target, prop) {
      if (prop in impl) return impl[prop];
      if (prop in target) return target[prop];
      if (prop === "then") return undefined;
      return () => p;
    },
    set(target, prop, value) { target[prop] = value; return true; },
  });
  return p;
}

function loadUiMethods(names, mocks) {
  const base = new URL("../mods/project-console/", import.meta.url);
  const out = {};
  for (const file of ["console-actions.js", "console-project-views.js", "console-form-views.js"]) {
    const src = readFileSync(new URL(file, base), "utf8");
    const exported = [...src.matchAll(/^export const (\w+) =/gm)].map((m) => m[1]);
    const code = src.replace(/^import\s+[\s\S]*?\s+from\s+["'][^"']+["'];?[ \t]*$/gm, "")
      .replace(/^export /gm, "");
    const moduleNames = importNames(src);
    Object.assign(out, new Function(...moduleNames, `${code}\nreturn {${exported.join(",")}};`)(...moduleNames.map((n) => mocks[n])));
  }
  return out;
}

function importNames(text) {
  const names = [];
  for (const m of text.matchAll(/^import\s+([\s\S]*?)\s+from\s+["'][^"']+["'];?/gm)) {
    const spec = m[1].trim();
    const def = /^(\w+)/.exec(spec);
    if (def) names.push(def[1]);
    const ns = /\*\s+as\s+(\w+)/.exec(spec);
    if (ns) names.push(ns[1]);
    const braces = /\{([\s\S]*?)\}/.exec(spec);
    if (braces) for (const part of braces[1].split(",")) {
      const x = part.trim();
      if (!x) continue;
      const as = /\bas\s+(\w+)$/.exec(x);
      names.push(as ? as[1] : x);
    }
  }
  return names;
}

function findById(n, predicate, out = []) {
  if (!n || typeof n !== "object") return out;
  if (n.elId && predicate(String(n.elId))) out.push(n);
  for (const c of n.kids ?? []) findById(c, predicate, out);
  return out;
}

function loadConsole() {
  const make = () => node();
  class View {}
  const inputState = () => ({ on() {}, value() { return ""; }, set_value() {}, set_rows() {} });
  class InputState { static new() { return inputState(); } }
  class TextareaState { static new() { return inputState(); } }
  const theme = new Proxy({}, { get: (_t, p) => (p === "then" ? undefined : "#808080") });
  const mocks = {
    View, div: make, v_flex: make, h_flex: make,
    Input: { new: () => make() }, InputState, Textarea: { new: () => make() }, TextareaState,
    theme: () => theme, exec: async () => ({ code: 0, stdout: "", stderr: "" }), shared: () => null, setShared: () => null, checking: () => true,
    window: () => ({ visible: true, platform: "macos" }), props: () => ({ locale: "en" }),
    run() {}, spaces: () => [], liveAgents: () => [],
    ...core, ...i18n, ...sharedUi,
  };
  const names = importNames(source);
  Object.assign(mocks, loadUiMethods(names, mocks));
  let code = source.replace(/^import\s+[\s\S]*?\s+from\s+["'][^"']+["'];?[ \t]*$/gm, "")
    .replace(/^import\s+["'][^"']+["'];?[ \t]*$/gm, "")
    .replace(/export\s+default\s+class\s+ProjectConsole/, "class ProjectConsole")
    .replace(/^export\s+/gm, "");
  const ProjectConsole = new Function(...names, `${code}\nreturn ProjectConsole;`)(...names.map((n) => mocks[n]));
  return { ProjectConsole, theme };
}

test("clicking an inbox row opens it with the click's event context, not the render context", () => {
  const { ProjectConsole, theme } = loadConsole();
  const view = new ProjectConsole();
  const renderCx = { notifyCount: 0, notify() { this.notifyCount++; }, spawn() {}, timer: { every() {}, after() {} } };
  view.init({}, renderCx);
  const item = {
    project: "Sample Project", kind: "decision", id: "D-1",
    summary: "Which rule?", options: ["Keep", "Drop"], ts: new Date().toISOString(),
  };
  view.data = { time: new Date().toISOString(), projects: [], inbox: [item], unassigned: [] };
  const blocks = view.inboxBlocks(theme, renderCx);
  const cards = [];
  for (const b of blocks) findById(b, (id) => id.startsWith("pc-inbox-") && !id.startsWith("pc-inbox-group-") && id !== "pc-inbox-head", cards);
  assert.equal(cards.length, 1, "one waiting card rendered in the inbox");
  assert.equal(typeof cards[0].onClick, "function", "card has a click handler");

  const eventCx = { notifyCount: 0, notify() { this.notifyCount++; } };
  cards[0].onClick({}, eventCx);

  assert.equal(view.view, "item");
  assert.equal(view.item?.id, "D-1");
  assert.ok(eventCx.notifyCount >= 1, "openItem notified the click's event context");
  assert.equal(renderCx.notifyCount, 0, "render context was not used for the click");
});

test("clicking a live-agent candidate uses the click's event context and defaults the role", () => {
  const { ProjectConsole, theme } = loadConsole();
  const view = new ProjectConsole();
  const renderCx = { notifyCount: 0, notify() { this.notifyCount++; }, spawn() {}, timer: { every() {}, after() {} } };
  view.init({}, renderCx);
  view.data = { time: new Date().toISOString(), projects: [], inbox: [], unassigned: [] };
  const cand = {
    address: "t2", agent: "codex", status: "idle", machine: "local", space: "示例项目", tab: "合成",
  };
  const row = view.candidateRow(theme, cand, renderCx);
  const rows = [];
  findById(row, (id) => id.startsWith("pc-candidate-"), rows);
  assert.equal(rows.length, 1, "candidate row is addressable");
  assert.equal(typeof rows[0].onClick, "function");
  const eventCx = { notifyCount: 0, notify() { this.notifyCount++; } };
  rows[0].onClick({}, eventCx);
  assert.equal(view.addMemberSelected?.address, "t2");
  assert.equal(view.addMemberRole, "合成", "role defaults to the candidate tab name");
  assert.ok(eventCx.notifyCount >= 1, "selectCandidate notified the click's event context");
  assert.equal(renderCx.notifyCount, 0, "render context was not used for the click");
});
