// The migrated project-console: lifecycle-filtered hub, project tabs and the
// write actions behind Pipeline, Tasks, waiting items and details.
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
    anchor(v) { n.anchorValue = v; return p; },
    open(v) { n.openValue = v; return p; },
    overlay_closable(v) { n.overlayClosableValue = v; return p; },
    on_open_change(fn) { n.onOpenChange = fn; return p; },
    trigger(el) { n.triggerEl = el; return p; },
    content(el) { n.contentEl = el; return p; },
    w(v) { n.wValue = v; return p; },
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

function findAll(blocks, predicate) {
  return blocks.flatMap((block) => findById(block, predicate));
}

function loadConsole() {
  const make = () => node();
  class View {}
  const inputState = () => ({ on() {}, value() { return ""; }, set_value() {}, set_rows() {} });
  class InputState { static new() { return inputState(); } }
  class TextareaState { static new() { return inputState(); } }
  const theme = new Proxy({}, { get: (_t, p) => (p === "then" ? undefined : "#808080") });
  const sharedState = {};
  const notifications = [];
  const mocks = {
    View, div: make, v_flex: make, h_flex: make, Popover: { new: (id) => make().id(`popover:${id}`) },
    Input: { new: () => make() }, InputState, Textarea: { new: () => make() }, TextareaState,
    theme: () => theme, exec: async () => ({ code: 0, stdout: "", stderr: "" }),
    shared: (key) => sharedState[key] ?? null,
    setShared: (key, value) => { sharedState[key] = value; return null; }, checking: () => true,
    window: () => ({ visible: true, platform: "macos" }), props: () => ({ locale: "en" }),
    run() {}, spaces: () => [], liveAgents: () => [],
    notify: (n) => { notifications.push(n); return "toast"; },
    ...core, ...i18n, ...sharedUi,
  };
  const names = importNames(source);
  Object.assign(mocks, loadUiMethods(names, mocks));
  const code = source.replace(/^import\s+[\s\S]*?\s+from\s+["'][^"']+["'];?[ \t]*$/gm, "")
    .replace(/^import\s+["'][^"']+["'];?[ \t]*$/gm, "")
    .replace(/export\s+default\s+class\s+ProjectConsole/, "class ProjectConsole")
    .replace(/^export\s+/gm, "");
  const ProjectConsole = new Function(...names, `${code}\nreturn ProjectConsole;`)(...names.map((n) => mocks[n]));
  return { ProjectConsole, theme, sharedState, notifications };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function fixture() {
  return {
    slug: "demo", name: "Demo", goal: "Prove the flow", state: "🟢", label: "",
    lifecycle: "active", startedAt: "2026-12-01", dueAt: "2026-12-20", endedAt: "",
    pending: 1, summary: "Idle 1", items: [], ledger: [],
    pipeline: [
      { id: "s1", name: "Build", summary: "Build it", state: "done", role: "Dev" },
      { id: "s2", name: "Run", summary: "Run it", state: "current", role: "" },
      { id: "s3", name: "Land", summary: "Land it", state: "pending", role: "" },
    ],
    tasks: [
      { id: "task-1", stageId: "s1", title: "First", role: "Dev", state: "done" },
      { id: "task-2", stageId: "s2", title: "Second", role: "", state: "todo" },
    ],
    members: [{ role: "Dev", machine: "local", space: "S", tab: "T", address: "t1", agent: "claude-code", status: "idle" }],
  };
}

function makeView() {
  const { ProjectConsole, theme } = loadConsole();
  const view = new ProjectConsole();
  const cx = {
    notifyCount: 0,
    notify() { this.notifyCount++; },
    spawn(fn) { return Promise.resolve(fn(cx)); },
    sleep: async () => {},
    timer: { every() {}, after() {} },
  };
  view.init({}, cx);
  return { view, cx, theme };
}

test("hub filters projects by lifecycle and keeps the project-first columns", () => {
  const { view, theme, cx } = makeView();
  const demo = fixture();
  view.data = { projects: [demo, { ...demo, slug: "done", name: "Done one", lifecycle: "done", pending: 0 }], inbox: [], unassigned: [] };
  const blocks = view.overviewBlocks(theme, cx);
  const ids = [];
  for (const b of blocks) findById(b, (id) => { ids.push(id); return true; });
  assert.ok(ids.includes("pc-hub-head"));
  assert.ok(ids.includes("pc-filter-all"));
  assert.ok(ids.includes("pc-filter-done"));
  assert.ok(ids.some((id) => id.startsWith("pc-project-")));
  assert.equal(ids.filter((id) => id.startsWith("pc-project-") && id !== "pc-project-columns").length, 2);
  assert.equal(ids.includes("pc-project-columns"), true);
  const paused = view.overviewBlocks(theme, cx);
  view.lifecycleFilter = "paused";
  const pausedBlocks = view.overviewBlocks(theme, cx);
  assert.ok(findAll(pausedBlocks, (id) => id === "pc-filter-empty").length === 1);
  assert.equal(findAll(pausedBlocks, (id) => id.startsWith("pc-project-")).length, 0);
  assert.ok(paused.length > 0);
});

test("project workspace exposes tabs and the stages, tasks and details of the selected tab", () => {
  const { view, theme, cx } = makeView();
  const demo = fixture();
  view.data = { projects: [demo], inbox: [], unassigned: [] };
  view.view = "project"; view.slug = "demo"; view.detail = { ...demo, ledger: [{ type: "note", text: "Hello" }] }; view.detailSlug = "demo";
  let blocks = view.projectBlocks(theme, cx);
  assert.ok(findAll(blocks, (id) => id === "pc-ptab-overview").length === 1);
  assert.ok(findAll(blocks, (id) => id === "pc-overview-timeline").length === 1);
  assert.ok(findAll(blocks, (id) => id === "pc-overview-rail").length === 1);
  const tabs = findAll(blocks, (id) => id === "pc-ptab-tasks");
  assert.equal(typeof tabs[0].onClick, "function");
  tabs[0].onClick({}, cx);
  assert.equal(view.projectTab, "tasks");
  blocks = view.projectBlocks(theme, cx);
  assert.ok(findAll(blocks, (id) => id.startsWith("pc-task-" ) && id !== "pc-task-add").length >= 2);
  assert.ok(findAll(blocks, (id) => id === "pc-task-add").length === 1);
  view.projectTab = "pipeline";
  blocks = view.projectBlocks(theme, cx);
  assert.ok(findAll(blocks, (id) => id === "pc-stage-complete").length === 1);
  assert.ok(findAll(blocks, (id) => id === "pc-stage-add").length === 1);
  view.projectTab = "agents";
  blocks = view.projectBlocks(theme, cx);
  assert.ok(findAll(blocks, (id) => id === "pc-add-role").length === 1);
  view.projectTab = "activity";
  blocks = view.projectBlocks(theme, cx);
  assert.ok(findAll(blocks, (id) => id === "pc-ledger").length === 1);
});

test("write actions call mctl with the migrated arguments and reload the detail", async () => {
  const { view, cx, theme } = makeView();
  const demo = fixture();
  view.data = { projects: [demo], inbox: [], unassigned: [] };
  view.view = "project"; view.slug = "demo"; view.detail = demo; view.detailSlug = "demo";
  const calls = [];
  view.loadDetail = (slug) => { view.loadedDetail = slug; };
  view.mctl = async (args) => {
    calls.push(args);
    if (args[0] === "proj" && args[1] === "ls") return { code: 0, stdout: JSON.stringify({ projects: [demo], inbox: [], unassigned: [] }) };
    return { code: 0, stdout: "{}" };
  };
  view.openStageForm("new", null, cx);
  view.stageNameText = "Ship";
  view.stageSummaryText = "Ship the thing";
  view.submitStage(cx);
  await tick(); await tick();
  assert.deepEqual(calls[0], ["proj", "add-stage", "demo", "--name", "Ship", "--summary", "Ship the thing"]);
  assert.equal(view.stageDraft, null);
  assert.equal(view.loadedDetail, "demo");

  view.openTaskForm("new", null, "s2", cx);
  view.taskTitleText = "Check the result";
  view.submitTask(cx);
  await tick(); await tick();
  assert.deepEqual(calls.find((c) => c[1] === "add-task"), ["proj", "add-task", "demo", "--stage-id", "s2", "--title", "Check the result", "--role", ""]);
  assert.equal(view.taskDraft, null);

  view.openNewWaiting(cx);
  view.waitingSummaryText = "Choose a path";
  view.waitingDetailText = "A decision is needed.";
  view.waitingOptionsText = "A\nB";
  view.submitWaiting(cx);
  await tick(); await tick();
  assert.deepEqual(calls.find((c) => c[0] === "ask"), ["ask", "demo", "Choose a path", "--kind", "decision", "--detail", "A decision is needed.", "--options", "A, B"]);
  assert.equal(view.view, "project");
  assert.equal(view.waitingAdded, true);

  view.openEditProject(demo, cx);
  view.editName = "Renamed";
  view.editGoal = "New goal";
  view.editStartedAt = "2026-12-02";
  view.editDueAt = "2026-12-22";
  view.submitEditProject(cx);
  await tick(); await tick();
  assert.deepEqual(calls.find((c) => c[1] === "update"), ["proj", "update", "demo", "--name", "Renamed", "--goal", "New goal", "--started-at", "2026-12-02", "--due-at", "2026-12-22"]);
  assert.equal(view.view, "project");
});

test("pipeline, task and timeline helpers drive the new overview values", () => {
  const project = {
    lifecycle: "active", startedAt: "2026-12-01", dueAt: "2026-12-20", endedAt: "",
    pipeline: [
      { id: "s1", state: "done" }, { id: "s2", state: "current" }, { id: "s3", state: "pending" },
    ],
    tasks: [{ state: "done" }, { state: "todo" }, { state: "todo" }],
  };
  assert.deepEqual(core.pipelineInfo(project), {
    stages: project.pipeline, current: project.pipeline[1], next: project.pipeline[2],
    done: 1, total: 3, allDone: false,
  });
  assert.deepEqual(core.taskInfo(project), { tasks: project.tasks, done: 1, total: 3, open: 2 });
  const tl = core.projectTimeline(project, "2026-12-10");
  assert.equal(tl.elapsedDays, 9);
  assert.equal(tl.remainingDays, 10);
  assert.equal(tl.plannedDays, 19);
  assert.equal(tl.overdueDays, 0);
  assert.equal(tl.progress, 9 / 19);
  assert.equal(tl.durationDays, null);
  const late = core.projectTimeline({ ...project, endedAt: "2026-12-25", lifecycle: "done" }, "2026-12-10");
  assert.equal(late.durationDays, 24);
  assert.equal(late.completedOnTime, false);
  assert.equal(late.dueAt, "2026-12-20");
  assert.equal(core.lifecycleOf({}), "active");
  assert.equal(core.lifecycleOf({ lifecycle: "paused" }), "paused");
  assert.equal(core.validDateString("2026-02-30"), false);
  assert.equal(core.validDateString("2026-02-28"), true);
  assert.equal(core.todayDate(new Date(2026, 0, 3)), "2026-01-03");
});


test("project routes can deep-link a workspace tab and reject unknown tabs", () => {
  assert.deepEqual(core.normalizeRoute({ view: "project", slug: "demo", tab: "tasks" }),
    { view: "project", slug: "demo", tab: "tasks" });
  assert.deepEqual(core.normalizeRoute({ view: "project", slug: "demo", tab: "wat" }),
    { view: "project", slug: "demo" });
  assert.deepEqual(core.normalizeRoute({ view: "project", tab: "tasks" }), { view: "overview" });
});

test("change agent replaces the role's terminal and pool search/filter stays local", async () => {
  const { view, cx, theme } = makeView();
  const demo = fixture();
  const cand = { address: "t9", agent: "codex", status: "idle", machine: "local", space: "S", tab: "Fresh" };
  view.data = { projects: [demo], inbox: [], unassigned: [cand] };
  view.view = "project"; view.slug = "demo"; view.detail = demo; view.detailSlug = "demo"; view.projectTab = "agents";
  const agentsBlocks = view.projectBlocks(theme, cx);
  assert.ok(findAll(agentsBlocks, (id) => id.includes("-change")).length === 1);
  view.openReplaceMember(demo, demo.members[0], cx);
  assert.equal(view.view, "replaceMember");
  assert.equal(view.replaceTarget.role, "Dev");
  const rb = view.replaceMemberBlocks(theme, cx);
  assert.ok(findAll(rb, (id) => id.startsWith("pc-replace-candidate-")).length === 1);
  view.selectReplaceCandidate(cand, cx);
  const calls = [];
  view.loadDetail = (slug) => { view.loadedDetail = slug; };
  view.mctl = async (args) => {
    calls.push(args);
    if (args[0] === "proj" && args[1] === "ls") return { code: 0, stdout: JSON.stringify({ projects: [demo], inbox: [], unassigned: [] }) };
    return { code: 0, stdout: "{}" };
  };
  view.submitReplaceMember(cx);
  await tick(); await tick();
  const call = calls.find((c) => c[1] === "replace-member");
  assert.deepEqual(call, ["proj", "replace-member", "demo", "--role", "Dev", "--machine", "local", "--space", "S", "--tab", "Fresh"]);
  assert.equal(view.view, "project");
  assert.equal(view.projectTab, "agents");

  view.data.unassigned = [cand, { ...cand, address: "t10", agent: "claude-code", status: "done", tab: "Old" }];
  view.poolQuery = "fresh"; view.poolFilter = "all";
  let pool = view.unassignedBlocks(theme, cx);
  assert.ok(findAll(pool, (id) => id === "pc-pool-filter-done").length === 1);
  assert.equal(findAll(pool, (id) => id.startsWith("pc-un-") && !id.startsWith("pc-un-empty")).length, 1);
  view.poolQuery = "nothing"; pool = view.unassignedBlocks(theme, cx);
  assert.ok(findAll(pool, (id) => id === "pc-pool-empty").length === 1);
});


test("v35 status menu: anchored Popover below the status button, fixed width, not a full-width block", () => {
  const { view, theme, cx } = makeView();
  const demo = fixture();
  view.data = { projects: [demo], inbox: [], unassigned: [] };
  view.view = "project"; view.slug = "demo"; view.detail = demo; view.detailSlug = "demo";
  view.statusMenuOpen = true;
  const blocks = view.projectBlocks(theme, cx);
  const pop = findAll(blocks, (id) => id === "popover:pc-lifecycle-popover")[0];
  assert.ok(pop, "the status Popover is rendered in project blocks");
  assert.equal(pop.anchorValue, "top_right", "anchored to the trigger's right edge");
  assert.equal(pop.openValue, true);
  assert.equal(pop.overlayClosableValue, true);
  assert.equal(pop.triggerEl?.elId, "pc-lifecycle-button");
  assert.equal(pop.contentEl?.elId, "pc-lifecycle-menu");
  assert.equal(pop.contentEl?.wValue, 244, "dropdown has the fixed HTML width");
  assert.ok(findAll(blocks, (id) => id === "pc-lifecycle-menu").length === 0, "menu is not pushed as a page flow block");
  const option = findAll(pop.contentEl, (id) => id === "pc-lifecycle-paused")[0];
  assert.ok(option, "status options live inside the popover content");
  assert.equal(typeof pop.onOpenChange, "function", "open state is controlled and closes on outside press / Escape");
});

test("sidebar request: one fresh shared request opens that project once and clears itself", async () => {
  const { ProjectConsole, theme, sharedState } = loadConsole();
  const view = new ProjectConsole();
  const cx = {
    notifyCount: 0,
    notify() { this.notifyCount++; },
    spawn(fn) { return Promise.resolve(fn(cx)); },
    sleep: async () => {},
    timer: { every() {}, after() {} },
  };
  view.init({}, cx);
  const demo = fixture();
  view.data = { projects: [demo, { ...demo, slug: "other", name: "Other" }], inbox: [], unassigned: [] };
  sharedState["project-console.sidebarRequest"] = { slug: "demo", at: Date.now() };
  view.render(cx);
  await tick();
  await tick();
  assert.equal(view.view, "project");
  assert.equal(view.slug, "demo");
  assert.equal(sharedState["project-console.sidebarRequest"], null, "consumed once");
  assert.equal(sharedState["project-console.currentProject"], "demo");

  // A request older than the short guard is discarded, not replayed.
  sharedState["project-console.sidebarRequest"] = { slug: "other", at: Date.now() - 60000 };
  view.view = "overview"; view.slug = null; view.projectTab = "overview";
  view.render(cx);
  await tick();
  await tick();
  assert.equal(view.view, "overview");
  assert.equal(sharedState["project-console.sidebarRequest"], null, "stale request cleared");
});

test("v36 transient banners removed: success is silent, failures use out-of-flow toast notify", async () => {
  const { ProjectConsole, theme, notifications } = loadConsole();
  const view = new ProjectConsole();
  const cx = {
    notifyCount: 0, notify() { this.notifyCount++; },
    spawn(fn) { return Promise.resolve(fn(cx)); }, sleep: async () => {},
    timer: { every() {}, after() {} }, stop_propagation() {},
  };
  view.init({}, cx);
  const demo = fixture();
  view.data = { projects: [demo], inbox: [], unassigned: [] };
  view.view = "project"; view.slug = "demo"; view.detail = demo; view.detailSlug = "demo";
  let blocks = view.projectBlocks(theme, cx);
  assert.equal(findAll(blocks, (id) => id === "pc-notice").length, 0, "no flow banner in project render");
  assert.equal("notice" in view, false, "no transient notice state exists");

  const calls = [];
  view.mctl = async (...args) => { calls.push(args); return { code: 0, stdout: "{}" }; };
  view.refreshList = async () => {};
  view.loadDetail = () => {};
  view.setLifecycle("paused", cx);
  await tick(); await tick();
  assert.ok(calls.some((c) => Array.isArray(c[0]) && c[0][1] === "update" && c[0][c[0].length - 1] === "paused"), "status still writes through mctl");
  assert.equal("notice" in view, false);
  const content = view.content(theme, cx);
  assert.equal(findById(content, (id) => id === "pc-notice").length, 0, "content() never renders pc-notice");
  assert.equal(findById(content, (id) => id === "pc-notice-close").length, 0);
  assert.equal(notifications.length, 0, "success shows no toast either");

  view.mctl = async () => ({ code: 1, stdout: "", stderr: "status write boom" });
  view.setLifecycle("paused", cx);
  await tick(); await tick();
  assert.equal(notifications.length, 1, "non-form failure still gives feedback");
  assert.equal(notifications[0].level, "error");
  assert.match(notifications[0].body, /status write boom/);
  assert.equal(findById(view.content(theme, cx), (id) => id === "pc-notice").length, 0, "failure uses toast, not layout shift");

  view.openTerminal({ role: "Dev" }, cx);
  assert.equal(notifications.length, 2);
  assert.equal(notifications[1].level, "warning");
});

test("project navigation paints immediately from the list summary and reuses cached detail", () => {
  const { view, cx } = makeView();
  const summary = { ...fixture(), ledger: undefined };
  view.data = { projects: [summary], inbox: [], unassigned: [] };
  let detailLoads = 0;
  view.loadDetail = (slug) => { detailLoads++; view.loadedDetail = slug; };

  view.openProject("demo", cx);
  assert.equal(view.view, "project");
  assert.equal(detailLoads, 1, "detail refresh still runs in the background");
  assert.equal(view.detail?.slug, "demo", "list summary is used before the detail request resolves");
  assert.equal(view.detailSlug, "demo");

  const cached = { ...fixture(), ledger: [{ id: "cached" }] };
  view.detailCache.set("demo", cached);
  view.go("overview", cx);
  view.openProject("demo", cx);
  assert.equal(view.detail, cached, "returning to a project reuses the last fetched detail");
  assert.equal(detailLoads, 2, "a refresh is still requested");
});
