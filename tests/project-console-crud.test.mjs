// Project CRUD UI logic: form routes, submit arguments, busy guards, error states and
// navigation after writes. Uses the same lightweight element mock as the click tests.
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

function loadConsole() {
  const make = () => node();
  class View {}
  const inputState = () => {
    const s = { text: "", handlers: {} };
    return {
      on(event, fn) { s.handlers[event] = fn; },
      value() { return s.text; },
      set_value(v) { s.text = String(v ?? ""); },
      set_rows() {},
      s,
    };
  };
  const InputState = { new: (opts = {}) => { const st = inputState(); if (opts.value) st.set_value(opts.value); return st; } };
  const TextareaState = InputState;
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
  const code = source.replace(/^import\s+[\s\S]*?\s+from\s+["'][^"']+["'];?[ \t]*$/gm, "")
    .replace(/^import\s+["'][^"']+["'];?[ \t]*$/gm, "")
    .replace(/export\s+default\s+class\s+ProjectConsole/, "class ProjectConsole")
    .replace(/^export\s+/gm, "");
  const ProjectConsole = new Function(...names, `${code}\nreturn ProjectConsole;`)(...names.map((n) => mocks[n]));
  return { ProjectConsole, theme };
}

function renderCx() {
  const cx = {
    notifyCount: 0,
    spawned: [],
    notify() { this.notifyCount++; },
    spawn(fn) { const p = fn(cx); this.spawned.push(p); return p; },
    timer: { every() {}, after() {} },
  };
  return cx;
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function makeView() {
  const { ProjectConsole, theme } = loadConsole();
  const view = new ProjectConsole();
  const cx = renderCx();
  view.init({}, cx);
  view.loadedDetail = null;
  view.loadDetail = (slug) => { view.loadedDetail = slug; };
  return { view, cx, theme };
}

test("normalizeRoute accepts the newProject form route only without a slug", () => {
  assert.deepEqual(core.normalizeRoute({ view: "newProject" }), { view: "newProject" });
  assert.deepEqual(core.normalizeRoute({ view: "newProject", slug: "ignored" }), { view: "newProject" });
  assert.deepEqual(core.normalizeRoute({ view: "addMember", slug: "demo" }), { view: "overview" });
});

test("submitNewProject sends the mctl arguments, opens the new detail and guards busy/errors", async () => {
  const { view, cx } = makeView();
  const calls = [];
  view.view = "newProject";
  view.newProjectName = "Fresh";
  view.newProjectSlug = "fresh";
  view.newProjectGoal = "Ship the first sample";
  view.newProjectStartedAt = "2026-12-20";
  view.newProjectDueAt = "2026-12-30";
  view.mctl = async (args) => {
    calls.push(args);
    if (args[0] === "proj" && args[1] === "new") return { code: 0, stdout: JSON.stringify({ slug: "fresh" }) };
    if (args[0] === "proj" && args[1] === "ls") {
      return { code: 0, stdout: JSON.stringify({
        projects: [{ slug: "fresh", name: "Fresh", state: "⚪", label: "", summary: "", pending: 0, members: [], items: [] }],
        inbox: [], unassigned: [],
      }) };
    }
    return { code: 0, stdout: "{}" };
  };
  view.submitNewProject(cx);
  assert.equal(view.creatingProject, true, "busy state while submitting");
  assert.equal(calls.length, 1);
  view.submitNewProject(cx);
  assert.equal(calls.length, 1, "second click while busy is ignored");
  await tick();
  await tick();
  assert.deepEqual(calls[0], ["proj", "new", "--name", "Fresh", "--json", "--slug", "fresh", "--goal", "Ship the first sample", "--started-at", "2026-12-20", "--due-at", "2026-12-30"]);
  assert.equal(view.view, "project");
  assert.equal(view.slug, "fresh");
  assert.equal(view.loadedDetail, "fresh");
  assert.equal(view.creatingProject, false);
  assert.equal(view.newProjectError, null);

  // Failure stays on the form with a clear inline error.
  view.view = "newProject";
  view.slug = null;
  view.newProjectName = "Duplicate";
  view.newProjectSlug = "fresh";
  view.mctl = async (args) => {
    calls.push(args);
    if (args[1] === "new") return { code: 2, stdout: "", stderr: "mctl: project slug 'fresh' already exists" };
    return { code: 0, stdout: "{}" };
  };
  view.submitNewProject(cx);
  await tick();
  await tick();
  assert.equal(view.view, "newProject");
  assert.match(view.newProjectError, /already exists/);
  assert.equal(view.creatingProject, false);
  assert.equal(calls[calls.length - 1].includes("--slug"), true);
});

test("submitAddMember requires a selection/role, sends candidate fields and returns to detail", async () => {
  const { view, cx } = makeView();
  const calls = [];
  const cand = { address: "t2", agent: "codex", status: "idle", machine: "local", space: "示例项目", tab: "合成" };
  view.view = "addMember";
  view.slug = "fresh";
  view.data = { projects: [{ slug: "fresh", name: "Fresh", members: [] }], inbox: [], unassigned: [cand] };

  view.submitAddMember(cx);
  assert.equal(view.addMemberError, i18n.t("en", "addMember.pickFirst"));
  assert.equal(calls.length, 0);
  view.addMemberSelected = cand;
  view.addMemberRole = " ";
  view.submitAddMember(cx);
  assert.equal(view.addMemberError, i18n.t("en", "addMember.needRole"));
  assert.equal(calls.length, 0);

  view.addMemberRole = "Prep";
  view.mctl = async (args) => {
    calls.push(args);
    if (args[1] === "add-member") return { code: 0, stdout: "" };
    if (args[1] === "ls") {
      return { code: 0, stdout: JSON.stringify({
        projects: [{ slug: "fresh", name: "Fresh", members: [{ role: "Prep", machine: "local", space: "示例项目", tab: "合成", agent: "codex", status: "idle" }] }],
        inbox: [], unassigned: [],
      }) };
    }
    return { code: 0, stdout: "{}" };
  };
  view.submitAddMember(cx);
  assert.equal(view.addingMember, true);
  view.submitAddMember(cx);
  assert.equal(calls.length, 1, "busy guard");
  await tick();
  await tick();
  assert.deepEqual(calls[0], ["proj", "add-member", "fresh", "--role", "Prep", "--machine", "local",
    "--space", "示例项目", "--tab", "合成"]);
  assert.equal(view.view, "project");
  assert.equal(view.slug, "fresh");
  assert.equal(view.loadedDetail, "fresh");
  assert.equal(view.addingMember, false);
  assert.equal(view.addMemberSelected, null);

  // Failure keeps the form and shows the CLI error.
  view.view = "addMember";
  view.slug = "fresh";
  view.addMemberSelected = cand;
  view.addMemberRole = "Prep";
  view.mctl = async () => ({ code: 2, stdout: "", stderr: "mctl: role 'Prep' already exists in project 'Fresh'" });
  view.submitAddMember(cx);
  await tick();
  await tick();
  assert.equal(view.view, "addMember");
  assert.equal(view.addingMember, false);
  assert.match(view.addMemberError, /already exists/);
});

test("submitRemoveMember confirms the role, sends remove-member and returns to detail", async () => {
  const { view, cx } = makeView();
  const calls = [];
  view.view = "removeMember";
  view.slug = "fresh";
  view.removeTarget = { role: "Prep", machine: "local", space: "示例项目", tab: "合成" };
  view.mctl = async (args) => {
    calls.push(args);
    if (args[1] === "remove-member") return { code: 0, stdout: "" };
    if (args[1] === "ls") return { code: 0, stdout: JSON.stringify({ projects: [{ slug: "fresh", name: "Fresh", members: [] }], inbox: [], unassigned: [] }) };
    return { code: 0, stdout: "{}" };
  };
  view.submitRemoveMember(cx);
  assert.equal(view.removing, true);
  view.submitRemoveMember(cx);
  assert.equal(calls.length, 1, "busy guard");
  await tick();
  await tick();
  assert.deepEqual(calls[0], ["proj", "remove-member", "fresh", "--role", "Prep"]);
  assert.equal(view.view, "project");
  assert.equal(view.slug, "fresh");
  assert.equal(view.loadedDetail, "fresh");
  assert.equal(view.removeTarget, null);
  assert.equal(view.removing, false);

  view.view = "removeMember";
  view.slug = "fresh";
  view.removeTarget = { role: "Prep" };
  view.mctl = async () => ({ code: 2, stdout: "", stderr: "mctl: project 'Fresh' has no role 'Prep'; roles: (none)" });
  view.submitRemoveMember(cx);
  await tick();
  await tick();
  assert.equal(view.view, "removeMember");
  assert.equal(view.removing, false);
  assert.match(view.removeError, /no role/);
});

test("open form helpers reset state and cancel back to projects", () => {
  const { view, cx } = makeView();
  view.newProjectName = "Draft";
  view.openNewProject(cx);
  assert.equal(view.view, "newProject");
  assert.equal(view.newProjectName, "");
  assert.equal(view.creatingProject, false);
  view.cancelNewProject(cx);
  assert.equal(view.view, "overview");

  view.data = { projects: [{ slug: "demo", name: "Demo", members: [] }], inbox: [], unassigned: [] };
  view.openAddMember(view.data.projects[0], cx);
  assert.equal(view.view, "addMember");
  assert.equal(view.slug, "demo");
  assert.equal(view.addMemberSelected, null);
  view.selectCandidate({ address: "t2", tab: "合成", space: "示例项目" }, cx);
  assert.equal(view.addMemberRole, "合成", "role defaults to the candidate tab name");
  view.view = "project";
  view.openRemoveMember(view.data.projects[0], { role: "Prep", machine: "local" }, cx);
  assert.equal(view.view, "removeMember");
  assert.equal(view.removeTarget.role, "Prep");
});
