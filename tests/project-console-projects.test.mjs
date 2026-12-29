// The Projects sidebar section: pure ordering/counting helpers, i18n, and the
// rendered one-line rows with click links into the real Project Console tab.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as sidebarI18n from "../mods/project-console-projects/i18n.js";
import * as sidebarCore from "../mods/project-console-projects/core.js";
const { DICTS, countLabel, t } = sidebarI18n;
const { lifecycleOf, agentCount, spaceCount, orderedProjects, memberWhere, memberRole, memberDetail } = sidebarCore;

const source = readFileSync(new URL("../mods/project-console-projects/main.js", import.meta.url), "utf8");

function fixture(slug, name, lifecycle, members = []) {
  return { slug, name, lifecycle, members };
}

function agent(role, machine, space, extra = {}) {
  return { role, agent: "claude-code", machine, space, tab: role, address: extra.address ?? `${machine}/t-${role}`, status: "idle", ...extra };
}

test("projects sidebar: ordering, machine-scoped space count and agent count", () => {
  const mixed = [
    fixture("done", "Done", "done"),
    fixture("a2", "Alpha two", "active", [{ machine: "machine-a", space: "X" }]),
    fixture("paused", "Paused", "paused"),
    fixture("a1", "Alpha one", "active", [
      { machine: "machine-b", space: "示例项目" },
      { machine: "machine-c", space: "示例项目" },
      { machine: "machine-b", space: "示例项目" },
    ]),
  ];
  assert.deepEqual(orderedProjects(mixed).map((p) => p.slug), ["a2", "a1", "paused", "done"]);
  assert.equal(lifecycleOf(mixed[1]), "active");
  assert.equal(lifecycleOf({ lifecycle: "unknown" }), "active");
  assert.equal(agentCount(mixed[3]), 3);
  assert.equal(spaceCount(mixed[3]), 2, "same Space name on two machines is two Spaces");
  assert.equal(spaceCount(fixture("empty", "Empty", "active")), 0);
  assert.equal(countLabel("en", 1, "agent"), "1 agent");
  assert.equal(countLabel("en", 2, "agent"), "2 agents");
  assert.equal(countLabel("en", 2, "space"), "2 spaces");
  assert.equal(countLabel("zh", 2, "agent"), "2 个 Agent");
});

test("projects sidebar: zh and en dictionaries match and cover local agent expansion", () => {
  const zh = Object.keys(DICTS.zh).sort();
  const en = Object.keys(DICTS.en).sort();
  assert.deepEqual(zh, en);
  for (const key of zh) {
    assert.ok(String(DICTS.zh[key]).trim(), `zh ${key}`);
    assert.ok(String(DICTS.en[key]).trim(), `en ${key}`);
  }
  assert.equal(t("en", "projects.title"), "Projects");
  assert.equal(t("zh", "projects.title"), "项目");
  assert.equal(t("en", "lifecycle.paused"), "Paused");
  assert.equal(t("zh", "lifecycle.done"), "已完成");
  assert.ok(t("en", "projects.showAgents"));
  assert.ok(t("en", "projects.hideAgents"));
  assert.ok(t("zh", "projects.noMembers"));
  assert.ok(t("zh", "projects.openMember"));
});

test("projects sidebar: member helpers keep role and machine-scoped Space readable", () => {
  const m = agent("示例阶段", "machine-a", "Atlas");
  assert.equal(memberRole(m), "示例阶段");
  assert.equal(memberWhere(m), "machine-a/Atlas");
  assert.equal(memberDetail(m), "claude-code · machine-a/Atlas");
  assert.equal(memberWhere({ space: "Local" }), "Local");
  assert.equal(memberDetail({ role: "x" }), "");
});

function node() {
  const n = { elId: null, kids: [], onClick: null, tip: null };
  let p;
  const impl = {
    id(v) { n.elId = v; return p; },
    child(c) {
      if (c === undefined || c === null) throw new Error("child(value) expects an element or string");
      n.kids.push(c); return p;
    },
    children(list) {
      for (const c of list ?? []) {
        if (c === undefined || c === null) throw new Error("children(value) expects an element or string");
        n.kids.push(c);
      }
      return p;
    },
    when(cond, fn) { if (cond) fn(p); return p; },
    on_click(fn) { n.onClick = fn; return p; },
    tooltip(v) { n.tip = v; return p; },
    bg(v) { n.bgColor = v; return p; },
    opacity(v) { n.opacity = v; return p; },
    text_size(v) { n.textSize = v; return p; },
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

function importNames(text) {
  const names = [];
  for (const m of text.matchAll(/^import\s+([\s\S]*?)\s+from\s+["'][^"']+["'];?/gm)) {
    const spec = m[1].trim();
    const def = /^(\w+)/.exec(spec);
    if (def) names.push(def[1]);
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

function textOf(n) {
  if (typeof n === "string") return n;
  if (!n || typeof n !== "object") return "";
  return (n.kids ?? []).map(textOf).join("");
}

function loadMod(propsLocale = "en", opts = {}) {
  class View {}
  const sharedState = { ...(opts.shared ?? {}) };
  const runCalls = [];
  let panesNow = opts.panes ?? [{ mod: "project-console", tab: "t-project" }];
  let spacesNow = opts.spaces ?? [{ id: "s-workspace", name: "Workspace", active: true, tabs: [{ id: "t-project" }] }];
  let layoutState = opts.layout ?? { id: "root", children: [{ id: "sidebar", size: { px: 285 } }] };
  let liveAgentsNow = opts.liveAgents ?? [];
  const execImpl = opts.exec ?? (async () => ({ code: 0, stdout: '{"projects":[]}', stderr: "" }));
  const cx = {
    notify() {}, spawn(fn) { return Promise.resolve(fn(cx)); }, sleep: async () => {},
    timer: { every() {}, after() {} }, stop_propagation() {},
  };
  const mocks = {
    View, div: node, v_flex: node, h_flex: node, svg: node, image: node,
    theme: () => new Proxy({}, { get: (_t, p) => (p === "then" ? undefined : "#808080") }),
    spaces: () => spacesNow, panes: () => panesNow, liveAgents: () => liveAgentsNow,
    run: (...args) => { runCalls.push(args); },
    exec: execImpl,
    props: () => ({ locale: propsLocale }), window: () => ({ visible: true, platform: "macos" }),
    shared: (key) => sharedState[key] ?? null,
    setShared: (key, value) => { sharedState[key] = value; return null; },
    checking: () => true, layout: () => layoutState,
    ...sidebarI18n, ...sidebarCore, i18nT: sidebarI18n.t,
  };
  const names = importNames(source);
  const code = source.replace(/^import\s+[\s\S]*?\s+from\s+["'][^"']+["'];?[ \t]*$/gm, "")
    .replace(/^import\s+["'][^"']+["'];?[ \t]*$/gm, "")
    .replace(/export\s+default\s+class\s+ProjectConsoleProjects/, "class ProjectConsoleProjects")
    .replace(/^export\s+/gm, "");
  const ProjectConsoleProjects = new Function(...names, `${code}\nreturn ProjectConsoleProjects;`)(...names.map((n) => mocks[n]));
  const view = new ProjectConsoleProjects();
  view.locale = propsLocale === "zh" ? "zh" : "en";
  view.init({}, cx);
  return {
    view, cx, sharedState, runCalls,
    setPanes: (v) => { panesNow = v; },
    setSpaces: (v) => { spacesNow = v; },
    setLayout: (v) => { layoutState = v; },
    setLiveAgents: (v) => { liveAgentsNow = v; },
  };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test("projects sidebar: renders ordered native rows, counts and expands the selected project's agents", () => {
  const { view, cx, sharedState, runCalls } = loadMod("en", {
    shared: { "project-console.currentProject": "active" },
  });
  view.projects = [
    fixture("done", "Done", "done", [agent("准备", "machine-a", "S")]),
    fixture("active", "Active one", "active", [
      agent("示例阶段", "machine-b", "S", { address: "machine-b/t6" }),
      agent("验证", "machine-b", "S", { address: "machine-b/t7", agent: "codex" }),
    ]),
    fixture("paused", "Paused", "paused"),
  ];
  const tree = view.render(cx);
  assert.equal(textOf(findById(tree, (id) => id === "pc-side-projects-title")[0]), "Projects");
  const rows = findById(tree, (id) => id.startsWith("pc-side-project-"));
  assert.deepEqual(rows.map((n) => n.elId), ["pc-side-project-active", "pc-side-project-paused", "pc-side-project-done"]);
  assert.deepEqual(findById(tree, (id) => id.startsWith("pc-side-fold-")).map((n) => n.elId),
    ["pc-side-fold-active", "pc-side-fold-paused", "pc-side-fold-done"], "every project row has a fold chevron");
  assert.equal(findById(tree, (id) => id.startsWith("pc-side-tile-")).length, 3, "folder tiles are fold targets too");
  const activeRow = rows[0];
  assert.match(textOf(activeRow), /Active one/);
  assert.match(textOf(activeRow), /Active · 2 agents · 1 space/);
  assert.equal(activeRow.tip, "Active · 2 agents · 1 space");
  assert.equal(activeRow.bgColor, "#808080", "selected project uses the native selected surface");
  assert.match(textOf(rows[1]), /Paused · 0 agents · 0 spaces/);
  assert.notEqual(rows[1].bgColor, "#808080");
  assert.match(textOf(rows[2]), /Done · 1 agent · 1 space/);

  const members = findById(tree, (id) => id.startsWith("pc-side-member-"));
  assert.deepEqual(members.map((n) => n.elId), ["pc-side-member-machine-b-t6", "pc-side-member-machine-b-t7"],
    "only the selected (active) project starts expanded");
  assert.match(textOf(members[0]), /示例阶段/);
  assert.match(textOf(members[0]), /claude-code · machine-b\/S/);
  assert.match(textOf(members[1]), /验证/);
  assert.match(textOf(members[1]), /codex · machine-b\/S/);
  assert.equal(members[0].tip, "示例阶段 · claude-code · machine-b/S · Open terminal");
  assert.equal(findById(tree, (id) => id === "pc-side-members-empty").length, 0);

  activeRow.onClick({}, cx);
  assert.equal(sharedState["project-console.currentProject"], "active");
  assert.equal(sharedState["project-console.sidebarRequest"].slug, "active");
  assert.equal(sharedState["project-console.sidebarRequest"].at > 0, true);
  assert.deepEqual(runCalls, [["space.select", { id: "s-workspace" }], ["tab.select", { id: "t-project" }]]);
});

test("projects sidebar: heading is an accordion toggle; row click creates a missing console tab", () => {
  const { view, cx, sharedState, runCalls, setPanes } = loadMod("en");
  view.projects = [fixture("a", "A", "active", [])];
  let tree = view.render(cx);
  const toggle = findById(tree, (id) => id === "pc-side-projects-toggle")[0];
  assert.equal(typeof toggle.onClick, "function", "section header has an accordion toggle");
  assert.equal(runCalls.length, 0, "rendering does not resize anything");
  toggle.onClick({}, cx);
  assert.deepEqual(runCalls.at(-1), ["layout.resize", { id: "projects", px: 36 }]);
  assert.equal(sharedState["sidebar.sections.folded"].projects, true);
  toggle.onClick({}, cx);
  assert.deepEqual(runCalls.at(-1), ["layout.resize", { id: "projects", weight: 0.7 }]);
  assert.equal(sharedState["sidebar.sections.folded"].projects, false);

  setPanes([]);
  tree = view.render(cx);
  findById(tree, (id) => id === "pc-side-project-a")[0].onClick({}, cx);
  assert.deepEqual(runCalls.at(-1), ["tab.new", { name: "项目", mod: "project-console", space: "s-workspace", focus: true }]);
  assert.equal(sharedState["project-console.sidebarRequest"].slug, "a");
});

test("projects sidebar: fold chevron/tile expand any project locally, member click opens its terminal", () => {
  const { view, cx, sharedState, runCalls, setLiveAgents } = loadMod("en", {
    liveAgents: [{ address: "machine-a/t1", pane: "pane-abc", status: "working", program: { icon: "icons/claude.svg", tint: true } }],
  });
  view.projects = [
    fixture("active", "Active one", "active", [agent("Dev", "machine-a", "S", { address: "machine-a/t1" })]),
    fixture("other", "Other one", "paused", [agent("QA", "machine-a", "S", { address: "machine-a/t2", agent: "codex" })]),
    fixture("empty", "Empty", "done", []),
  ];
  // nothing selected: all collapsed by default, every project can be opened independently
  let tree = view.render(cx);
  assert.equal(findById(tree, (id) => id.startsWith("pc-side-member-")).length, 0);
  findById(tree, (id) => id === "pc-side-fold-other")[0].onClick({}, cx);
  assert.equal(view.opened.has("other"), true);
  assert.equal(sharedState["project-console.sidebarRequest"], undefined, "fold does not open the console");
  tree = view.render(cx);
  const otherMembers = findById(tree, (id) => id.startsWith("pc-side-member-"));
  assert.equal(otherMembers.length, 1);
  assert.match(textOf(otherMembers[0]), /QA/);
  assert.match(textOf(otherMembers[0]), /codex · machine-a\/S/);

  // folder tile toggles too; empty project shows the empty state
  findById(tree, (id) => id === "pc-side-tile-empty")[0].onClick({}, cx);
  tree = view.render(cx);
  assert.equal(textOf(findById(tree, (id) => id === "pc-side-members-empty")[0]), "No agents in this project.");

  // member click on an offline member peeks at its terminal
  const offlineOther = findById(tree, (id) => id === "pc-side-member-machine-a-t2")[0];
  offlineOther.onClick({}, cx);
  assert.deepEqual(runCalls.at(-1), ["terminal.peek", { terminal: "machine-a/t2" }]);

  // selected project expands by default, fold collapses it, row click re-expands + opens Console
  sharedState["project-console.currentProject"] = "active";
  tree = view.render(cx);
  const liveMember = findById(tree, (id) => id === "pc-side-member-machine-a-t1")[0];
  assert.ok(liveMember, "selected project is open");
  liveMember.onClick({}, cx);
  assert.deepEqual(runCalls.at(-1), ["pane.focus", { pane: "pane-abc" }], "live member focuses its pane");
  findById(tree, (id) => id === "pc-side-fold-active")[0].onClick({}, cx);
  tree = view.render(cx);
  assert.equal(findById(tree, (id) => id === "pc-side-member-machine-a-t1").length, 0, "fold closes only the active project");
  assert.equal(findById(tree, (id) => id === "pc-side-member-machine-a-t2").length, 1, "other expansion stays independent");
  assert.equal(findById(tree, (id) => id === "pc-side-members-empty").length, 1, "empty expansion stays independent");
  findById(tree, (id) => id === "pc-side-project-active")[0].onClick({}, cx);
  assert.equal(view.folded.has("active"), false);
  tree = view.render(cx);
  assert.equal(findById(tree, (id) => id === "pc-side-member-machine-a-t1").length, 1);
  // offline selected member falls back to terminal.peek
  setLiveAgents([]);
  tree = view.render(cx);
  findById(tree, (id) => id === "pc-side-member-machine-a-t1")[0].onClick({}, cx);
  assert.deepEqual(runCalls.at(-1), ["terminal.peek", { terminal: "machine-a/t1" }]);
});

test("projects sidebar source: static heading, local fold affordances, no server write", () => {
  const headStart = source.indexOf('id("pc-side-projects-head")');
  const headEnd = source.indexOf("const notes", headStart);
  const headSrc = source.slice(headStart, headEnd);
  assert.ok(headSrc.includes('id("pc-side-projects-toggle")'), "heading has an accordion toggle");
  assert.ok(headSrc.includes('toggleSidebarSection("projects", cx)'), "toggle controls section collapse");
  assert.ok(source.includes("sidebar.sections.folded") && source.includes("layout.resize"), "collapse state and size live in sidebar shared state + layout");
  assert.ok(source.includes("pc-side-fold-") && source.includes("pc-side-tile-"), "chevron and folder tile are fold affordances");
  assert.ok(source.includes("this.opened") && source.includes("this.folded"), "local expand state for selected and non-selected rows");
  assert.ok(source.includes("openMember(member)") && source.includes("pane.focus") && source.includes("terminal.peek"));
  assert.equal(source.includes("// openProject") || source.includes("setShared(SIDEBAR_REQUEST_KEY"), true);
  assert.ok(headSrc.includes('id("pc-side-projects-open")'), "heading has an Open Project button");
  assert.ok(headSrc.includes("showConsole()"), "heading button opens the Project Console tab");
  assert.ok(source.includes("open-project.svg"), "heading button uses the folder-open icon");
});

test("projects sidebar: header Open Project button selects the existing console tab", () => {
  const { view, cx, runCalls } = loadMod("en");
  const tree = view.render(cx);
  const button = findById(tree, (id) => id === "pc-side-projects-open")[0];
  assert.ok(button, "open button is rendered");
  assert.equal(textOf(button), "", "the header button is icon-only");
  assert.equal(button.tip, "Open Project Console");
  button.onClick({}, cx);
  assert.deepEqual(runCalls.slice(-2), [
    ["space.select", { id: "s-workspace" }],
    ["tab.select", { id: "t-project" }],
  ], "open button selects the existing Project Console tab");
  const zh = loadMod("zh");
  const zhButton = findById(zh.view.render(zh.cx), (id) => id === "pc-side-projects-open")[0];
  assert.equal(zhButton.tip, "打开项目控制台");
});

test("projects sidebar: header Open Project button creates a console tab when absent", () => {
  const { view, cx, runCalls } = loadMod("en", { panes: [] });
  const button = findById(view.render(cx), (id) => id === "pc-side-projects-open")[0];
  button.onClick({}, cx);
  assert.deepEqual(runCalls.at(-1), ["tab.new", {
    name: "项目", mod: "project-console", space: "s-workspace", focus: true,
  }]);
});

test("projects sidebar: reload parses mctl proj ls --json and surfaces failures", async () => {
  const ok = loadMod("en", {
    exec: async () => ({ code: 0, stdout: JSON.stringify({ projects: [fixture("a", "A", "active")] }), stderr: "" }),
  });
  await ok.view.reload(ok.cx);
  await tick();
  assert.equal(ok.view.projects.length, 1);
  assert.equal(ok.view.projects[0].name, "A");
  assert.equal(ok.view.error, null);
  assert.equal(ok.view.loading, false);
  assert.equal(ok.view.loadingProjects, false);

  const fail = loadMod("en", {
    exec: async () => ({ code: 1, stdout: "", stderr: "mctl exploded" }),
  });
  await fail.view.reload(fail.cx);
  await tick();
  assert.equal(fail.view.projects.length, 0);
  assert.match(fail.view.error, /mctl exploded/);

  const malformed = loadMod("en", {
    exec: async () => ({ code: 0, stdout: "not json", stderr: "" }),
  });
  await malformed.view.reload(malformed.cx);
  await tick();
  assert.ok(malformed.view.error);
});

test("projects sidebar: Chinese labels, counts, empty state and compact rail", () => {
  const { view, cx, setLayout } = loadMod("zh");
  view.projects = [];
  let tree = view.render(cx);
  assert.equal(textOf(findById(tree, (id) => id === "pc-side-projects-title")[0]), "项目");
  assert.match(textOf(tree), /还没有项目/);
  view.projects = [fixture("active", "进行中项目", "active", [
    { machine: "machine-a", space: "Atlas" },
    { machine: "machine-c", space: "Atlas" },
  ])];
  tree = view.render(cx);
  const row = findById(tree, (id) => id === "pc-side-project-active")[0];
  assert.match(textOf(row), /进行中 · 2 个 Agent · 2 个 Space/);
  setLayout({ id: "root", children: [{ id: "sidebar", size: { px: 44 } }] });
  const compact = view.render(cx);
  assert.equal(findById(compact, (id) => id === "pc-side-projects-compact").length, 1);
  assert.equal(textOf(compact), "1");
  setLayout({ id: "root", children: [{ id: "sidebar", size: { px: 285 } }] });
  tree = view.render(cx);
  assert.equal(textOf(findById(tree, (id) => id === "pc-side-projects-title")[0]), "项目");
});

test("projects sidebar: readableTheme keeps muted text legible on raised surfaces", () => {
  const ghost = { background: "#101c2a", foreground: "#e9def3", raised: "#26303d", selected: "#3c4e6c", dim: "#7d848b", muted: "#959aa0", blocked: "#eb4d45", done: "#baffd5", working: "#7ca8ff", accent: "#7ca8ff", idle: "#959aa0" };
  const t = sidebarCore.readableTheme(ghost);
  assert.ok(sidebarCore.contrastRatio(t.muted, t.raised) >= 4.5, "muted text on raised surface meets AA");
  const close = sidebarCore.readableTheme({ ...ghost, raised: "#4a4f69", muted: "#7d848b" });
  assert.ok(sidebarCore.contrastRatio(close.muted, close.raised) >= 4.5, "muted text is lifted when the raised surface is close");
  assert.equal(sidebarCore.readableTheme({ background: "#808080" }).background, "#808080");
});
