import test from "node:test";
import assert from "node:assert/strict";

import {
  countSummary,
  eventMeta,
  formatAge,
  formatClock,
  formatDuration,
  formatStamp,
  groupInbox,
  headerNote,
  inboxGroup,
  inboxRowFilled,
  LAYOUT,
  isActionable,
  itemKey,
  kindMeta,
  memberMeta,
  normalizeRoute,
  optionLetter,
  projectDetailMeta,
  projectRowStatus,
  projectTone,
  recordLabel,
  stateTone,
  statusAge,
  summaryParts,
  uniqueDomId,
  verdictText,
  teamCounts,
  teamLineText,
  dayText,
  layoutMode,
  readableTheme,
  contrastRatio,
  ensureContrast,
} from "../mods/project-console/console-core.js";

test("project state maps to a theme tone", () => {
  assert.equal(stateTone("🔴"), "blocked");
  assert.equal(stateTone("🟡"), "blocked");
  assert.equal(stateTone("🟢"), "done");
  assert.equal(stateTone("⚪"), "dim");
});

test("inbox labels and actionability stay in one place", () => {
  assert.equal(kindMeta("decision").label, "等你决定");
  assert.equal(kindMeta("accept").label, "等你确认");
  assert.equal(kindMeta("handoff_blocked").label, "交接卡住");
  assert.equal(isActionable({ id: "D-1", kind: "decision" }), true);
  assert.equal(isActionable({ id: "D-1", kind: "accept" }), true);
  assert.equal(isActionable({ id: "D-1", kind: "deviation" }), true);
  assert.equal(isActionable({ id: null, kind: "exception" }), false);
  assert.equal(isActionable({ id: "H-1", kind: "overdue" }), false);
});

test("option letters use spreadsheet-style labels", () => {
  assert.deepEqual([0, 1, 25, 26, 27].map(optionLetter), ["A", "B", "Z", "AA", "AB"]);
});

test("durations are compact and non-negative", () => {
  assert.equal(formatDuration(0), "0s");
  assert.equal(formatDuration(59_000), "59s");
  assert.equal(formatDuration(60_000), "1m");
  assert.equal(formatDuration(2.4 * 3_600_000), "2.4h");
  assert.equal(formatDuration(72 * 3_600_000), "3.0d");
  assert.equal(formatAge("2026-12-26T02:00:00-08:00", Date.parse("2026-12-26T02:04:00-08:00")), "4m");
  assert.equal(statusAge({ status_ms: 1_000 }, 61_000), "1m");
  assert.equal(statusAge({ status_ms: null }, 61_000), "");
});

test("clock parsing keeps the account's local time", () => {
  const d = new Date(2026, 11, 26, 2, 3, 4);
  assert.equal(formatClock(d.toISOString()), "02:03");
  assert.equal(formatClock(d.getTime(), true), "02:03:04");
  assert.equal(formatClock("not a date"), "");
  assert.equal(formatStamp(d.getTime(), new Date(2026, 11, 26, 18, 0, 0).getTime()), "02:03");
  assert.equal(formatStamp(d.getTime(), new Date(2026, 11, 25, 18, 0, 0).getTime()), "12-26 02:03");
});

test("summary counts use the data mctl emits", () => {
  const s = countSummary(
    [{ state: "🟢" }, { state: "⚪" }, { state: "🟡" }, { state: "🔴" }],
    [{}, {}],
    [{}, {}, {}],
  );
  assert.deepEqual(s, {
    projects: 4, pending: 2, unassigned: 3,
    red: 1, yellow: 1, green: 1, other: 1,
    attention: 1, waiting: 1, calm: 2,
  });
});

test("project health treats working, idle and done alike when nothing needs you", () => {
  assert.equal(projectTone({ state: "🔴", pending: 0 }), "blocked");
  assert.equal(projectTone({ state: "🟡", pending: 2 }), "blocked");
  assert.equal(projectTone({ state: "🟢", pending: 0 }), "neutral");
  assert.equal(projectTone({ state: "⚪", pending: 0 }), "neutral");
  assert.equal(projectTone({ state: "🟢", pending: 3 }), "blocked");
  const c = countSummary([
    { state: "🟢", pending: 0 }, { state: "⚪", pending: 0 }, { state: "⚪", pending: 0 },
    { state: "🔴", pending: 0 }, { state: "🟡", pending: 1 },
  ], [], []);
  assert.equal(c.attention, 1);
  assert.equal(c.waiting, 1);
  assert.equal(c.calm, 3);
});

test("inbox items split into do and review groups, keeping input order", () => {
  assert.equal(inboxGroup("decision"), "act");
  assert.equal(inboxGroup("accept"), "act");
  assert.equal(inboxGroup("deviation"), "act");
  assert.equal(inboxGroup("exception"), "review");
  assert.equal(inboxGroup("overdue"), "review");
  assert.equal(inboxGroup("handoff_blocked"), "review");
  const groups = groupInbox([
    { id: "E-1", kind: "exception" }, { id: "D-1", kind: "decision" },
    { id: "O-1", kind: "overdue" }, { id: "A-1", kind: "accept" },
    { id: "V-1", kind: "deviation" }, { id: "H-1", kind: "handoff_blocked" },
  ]);
  assert.deepEqual(groups.map((g) => [g.label, g.items.map((it) => it.id)]), [
    ["需要你决定", ["D-1", "A-1", "V-1"]],
    ["值得看一眼", ["E-1", "O-1", "H-1"]],
  ]);
  assert.deepEqual(groupInbox([]), []);
});

test("record button label follows the item kind", () => {
  assert.equal(recordLabel("decision"), "记录决定");
  assert.equal(recordLabel("accept"), "记录确认");
  assert.equal(recordLabel("deviation"), "记下处理");
  assert.equal(recordLabel("other"), "记录");
});

test("ledger events collapse to one readable line", () => {
  assert.equal(kindMeta("deviation").label, "有出入");
  assert.equal(kindMeta("overdue").label, "等太久");
  assert.equal(kindMeta("exception").label, "出问题");
  assert.deepEqual(eventMeta({
    type: "decision", kind: "decision", summary: "选镜像源", id: "D-1",
  }), { label: "等你决定", tone: "blocked", text: "选镜像源" });
  assert.deepEqual(eventMeta({
    type: "decision.resolve", choice: "A", note: "先试 A",
  }), { label: "已决定", tone: "done", text: "选择 A · 先试 A" });
  assert.deepEqual(eventMeta({
    type: "receipt", status: "blocked", note: "缺数据",
  }), { label: "确认", tone: "blocked", text: "卡住 · 缺数据" });
  assert.deepEqual(eventMeta({
    type: "receipt", status: "acked", note: "收到了",
  }), { label: "确认", tone: "done", text: "已收到 · 收到了" });
  assert.deepEqual(eventMeta({
    type: "receipt", status: "acked", note: "已收到",
  }), { label: "确认", tone: "done", text: "已收到" });
  assert.deepEqual(eventMeta({
    type: "handoff", from: "示例规划", to: "示例验证", summary: "镜像完成",
  }), { label: "转交", tone: "accent", text: "示例规划 → 示例验证 · 镜像完成" });
  assert.deepEqual(eventMeta({
    type: "brief", id: "T-1", summary: "先做小样本",
  }), { label: "任务", tone: "accent", text: "先做小样本" });
  assert.deepEqual(eventMeta({
    type: "report", summary: "做完了",
  }), { label: "回复", tone: "working", text: "做完了" });
});

test("ledger text is flattened but lost fields are not invented", () => {
  const meta = eventMeta({ type: "report", summary: "  完成\n并提交  " });
  assert.equal(meta.text, "完成 并提交");
  assert.deepEqual(eventMeta({ type: "mystery" }), { label: "mystery", tone: "dim", text: "" });
});

test("item keys are stable and distinct for id-less exceptions", () => {
  const one = { project: "示例项目", kind: "exception", id: null, summary: "A blocked" };
  const two = { ...one, summary: "B missing" };
  assert.equal(itemKey(one), itemKey({ ...one }));
  assert.notEqual(itemKey(one), itemKey(two));
});

test("hash ids are deterministic and not the raw title", () => {
  const a = uniqueDomId("x", "a/b");
  assert.equal(a, uniqueDomId("x", "a/b"));
  assert.match(a, /^x-[a-z0-9]+$/);
});

test("member metadata respects local aliases", () => {
  assert.equal(memberMeta({
    agent: "claude-code", machine: "Mission Control", space: "Workspace", tab: "项目",
  }), "claude-code · 本机 · Workspace / 项目");
  assert.equal(memberMeta({ machine: "machine-b", space: "glyph", tab: "示例验证" }), "machine-b · glyph / 示例验证");
});

test("saved routes cannot smuggle in a half-built project view", () => {
  assert.deepEqual(normalizeRoute({ view: "project", slug: "glyph" }), { view: "project", slug: "glyph" });
  assert.deepEqual(normalizeRoute({ view: "project" }), { view: "overview" });
  assert.deepEqual(normalizeRoute(null), { view: "overview" });
  assert.deepEqual(normalizeRoute({ view: "wat" }), { view: "overview" });
});

test("a recorded verdict includes its project, decision, and context", () => {
  assert.equal(
    verdictText({ kind: "decision", project: "示例项目", id: "D-1", summary: "选源" }, "A", "先做小样本"),
    "等你决定 · 示例项目 · D-1\n选源\n决定：A\n补充：先做小样本",
  );
});

test("one warning color: every waiting kind and waiting project uses blocked", () => {
  for (const kind of ["decision", "accept", "deviation", "overdue", "handoff_blocked", "exception"]) {
    assert.equal(kindMeta(kind, "zh").tone, "blocked", kind);
    assert.equal(kindMeta(kind, "en").tone, "blocked", kind);
  }
  assert.equal(projectTone({ state: "🟡", pending: 1 }), "blocked");
  assert.equal(projectTone({ state: "🟢", pending: 2 }), "blocked");
  assert.equal(projectTone({ state: "🟢", pending: 0 }), "neutral");
});

test("project row state is returned as ordered {word, count} groups (numbers become data)", () => {
  assert.deepEqual(projectRowStatus({ state: "🟢", pending: 0 }, "zh"), []);
  assert.deepEqual(projectRowStatus({ state: "🟡", pending: 2, label: "等你" }, "zh"), [{ word: "等你", count: 2 }]);
  assert.deepEqual(projectRowStatus({ state: "🟡", pending: 2, label: "Waiting on you" }, "en"), [{ word: "waiting on you", count: 2 }]);
  assert.deepEqual(projectRowStatus({ state: "🔴", pending: 6 }, "zh"), [{ word: "卡住", count: null }, { word: "等你", count: 6 }]);
  assert.deepEqual(projectRowStatus({ state: "🔴", pending: 6 }, "en"), [{ word: "Stuck", count: null }, { word: "waiting on you", count: 6 }]);
  assert.deepEqual(projectRowStatus({ state: "🔴", pending: 0 }, "zh"), [{ word: "卡住", count: null }]);
  assert.deepEqual(projectRowStatus(null, "en"), []);
});

test("summary text splits into word + numeric count groups", () => {
  assert.deepEqual(summaryParts("空闲 2 · 完成 2"), [{ word: "空闲", count: 2 }, { word: "完成", count: 2 }]);
  assert.deepEqual(summaryParts("Idle 2 · Done 2"), [{ word: "Idle", count: 2 }, { word: "Done", count: 2 }]);
  assert.deepEqual(summaryParts("完成 1"), [{ word: "完成", count: 1 }]);
  assert.deepEqual(summaryParts("还没有角色"), [{ word: "还没有角色", count: null }]);
  assert.deepEqual(summaryParts("Working 1 (Data prep)"), [{ word: "Working", count: 1, suffix: "(Data prep)" }]);
  assert.deepEqual(summaryParts(""), []);
  assert.deepEqual(summaryParts(null), []);
});

test("one-page layout numbers and which inbox rows are filled", () => {
  assert.equal(LAYOUT.pageWidth, 1120);
  assert.equal(LAYOUT.outerX, 0);
  assert.equal(LAYOUT.pageMarginX, 28);
  assert.equal(LAYOUT.rowX, 14);
  assert.equal(LAYOUT.headerH, 56);
  assert.equal(LAYOUT.projectRowHeight, 84);
  assert.equal("indexWidth" in LAYOUT, false, "one width source only (pageWidth)");
  assert.equal(LAYOUT.projectRowRadius, 8);
  assert.equal(LAYOUT.projectRowPadX, 12);
  assert.equal(LAYOUT.projectGap, 0);
  assert.equal(LAYOUT.cardRadius, 10);
  assert.equal(LAYOUT.cardPadX, 16);
  assert.equal(LAYOUT.cardPadY, 12);
  assert.equal(LAYOUT.cardGap, 10);
  assert.equal(LAYOUT.cardReviewPadY, 12);
  assert.equal(LAYOUT.sectionGap, 32);
  assert.equal(LAYOUT.blockGap, 12);
  assert.equal(inboxRowFilled("decision"), true);
  assert.equal(inboxRowFilled("accept"), true);
  assert.equal(inboxRowFilled("deviation"), true);
  assert.equal(inboxRowFilled("exception"), false);
  assert.equal(inboxRowFilled("overdue"), false);
  assert.equal(inboxRowFilled("handoff_blocked"), false);
});

test("header time stays hidden while fresh; stale data or a failed refresh brings it back", () => {
  const d = new Date(2026, 11, 27, 6, 30, 0);
  const now = d.getTime();
  const fresh = { time: new Date(now - 10_000).toISOString() };
  const stale = { time: new Date(now - 120_000).toISOString() };
  assert.deepEqual(headerNote(fresh, null, now, "zh"), { text: "", tone: "" });
  assert.deepEqual(headerNote(fresh, null, now, "en"), { text: "", tone: "" });
  assert.deepEqual(headerNote(stale, null, now, "zh"), { text: "上次更新 06:28", tone: "muted" });
  assert.deepEqual(headerNote(stale, null, now, "en"), { text: "Last updated 06:28", tone: "muted" });
  assert.deepEqual(headerNote(fresh, "boom", now, "zh"), { text: "上次更新 06:29", tone: "blocked" });
  assert.deepEqual(headerNote(fresh, "boom", now, "en"), { text: "Last updated 06:29", tone: "blocked" });
  assert.deepEqual(headerNote(null, "boom", now, "en"), { text: "", tone: "blocked" });
});

test("detail meta line joins goal and stage and omits empty parts", () => {
  assert.equal(projectDetailMeta({ goal: "Ship it", stage: "Data prep" }, "en"), "Goal: Ship it · Stage: Data prep");
  assert.equal(projectDetailMeta({ goal: "做出来", stage: "示例阶段" }, "zh"), "目标：做出来 · 阶段：示例阶段");
  assert.equal(projectDetailMeta({ goal: "Only goal", stage: "" }, "en"), "Goal: Only goal");
  assert.equal(projectDetailMeta({ goal: "", stage: "Only stage" }, "zh"), "阶段：Only stage");
  assert.equal(projectDetailMeta({ goal: "", stage: "" }, "en"), "");
  assert.equal(projectDetailMeta(null, "zh"), "");
});

test("v33 hub helpers: team status composition, day phrases and responsive modes", () => {
  const p = { members: [{ status: "idle" }, { status: "done" }, { status: "idle" }, { status: "done" }] };
  assert.deepEqual(teamCounts(p), { working: 0, blocked: 0, idle: 2, done: 2, other: 0 });
  assert.equal(teamLineText(p, "en"), "2 idle · 2 done");
  assert.equal(teamLineText(p, "zh"), "2 个空闲 · 2 个已完成");
  assert.equal(teamLineText({ members: [{ status: "working" }, { status: "blocked" }, { status: "unknown" }] }, "en"),
    "1 working · 1 blocked · 1 other");
  assert.equal(teamLineText({ members: [] }, "en"), "");
  assert.equal(dayText(1, "v2.timeline.left", "en"), "1 day left");
  assert.equal(dayText(11, "v2.timeline.left", "en"), "11 days left");
  assert.equal(dayText(10, "v2.timeline.elapsed", "en"), "10 days elapsed");
  assert.equal(dayText(16, "v2.timeline.total", "en"), "16 days total");
  assert.equal(dayText(1, "v2.timeline.left", "zh"), "还剩 1 天");
  assert.equal(layoutMode(1400), "wide");
  assert.equal(layoutMode(1040), "wide");
  assert.equal(layoutMode(1039), "medium");
  assert.equal(layoutMode(900), "medium");
  assert.equal(layoutMode(859), "compact");
  assert.equal(layoutMode(700), "compact");
  assert.equal(layoutMode(679), "narrow");
});

test("v38 theme adaptation: readableTheme keeps secondary/status tokens AA on light and alternate dark themes, no-op on default", () => {
  const frappe = {
    background: "#1e1e2e", foreground: "#e0e6f8", dim: "#838ba7", muted: "#b5bfe2",
    blocked: "#ef9f76", done: "#a6d189", working: "#8caaee", accent: "#8caaee", idle: "#838ba7",
    raised: "#3b3f54", selected: "#4a4f69",
  };
  const fr = readableTheme(frappe);
  for (const k of ["foreground", "dim", "blocked", "done", "working", "accent", "idle"]) {
    assert.equal(fr[k], frappe[k], `default catppuccin-frappe-sidebar ${k} unchanged`);
  }
  assert.ok(contrastRatio(fr.muted, fr.raised) >= 4.5, "muted text meets AA on a raised surface");
  const nord = { ...frappe, background: "#2e3440", foreground: "#e5e9f0", dim: "#7b88a1", blocked: "#d08770", done: "#a3be8c", accent: "#88c0d0", working: "#88c0d0", idle: "#7b88a1" };
  const n = readableTheme(nord);
  assert.ok(contrastRatio(n.dim, nord.background) >= 4.5, "nord dim meets AA");
  assert.ok(contrastRatio(n.blocked, nord.background) >= 4.5, "nord blocked meets AA");
  assert.equal(n.foreground, nord.foreground, "primary text untouched");
  const dawn = { ...frappe, background: "#faf4ed", foreground: "#575279", dim: "#9893a5", muted: "#797593", blocked: "#ea9d34", done: "#56949f", accent: "#286983", working: "#286983", idle: "#9893a5" };
  const d = readableTheme(dawn);
  for (const key of ["dim", "blocked", "done", "accent", "working", "idle"]) {
    assert.ok(contrastRatio(d[key], dawn.background) >= 4.5, `rose-pine-dawn ${key} meets AA (${d[key]})`);
  }
  assert.equal(d.background, dawn.background);
  assert.equal(d.foreground, dawn.foreground);
  // raised-tile icons: muted must stay legible on t.raised (folder tile)
  const ghost = { background: "#101c2a", foreground: "#e9def3", raised: "#26303d", selected: "#3c4e6c", dim: "#7d848b", muted: "#959aa0", blocked: "#eb4d45", done: "#baffd5", working: "#7ca8ff", accent: "#7ca8ff", idle: "#959aa0" };
  const g = readableTheme(ghost);
  const lowRaised = { ...ghost, raised: "#4a4f69", muted: "#7d848b" };
  const lr = readableTheme(lowRaised);
  assert.ok(contrastRatio(lr.muted, lr.raised) >= 4.5, "muted is lifted when the raised surface is close");
  assert.equal(readableTheme(null), null);
  assert.equal(readableTheme({ background: "#808080" }).background, "#808080", "non-hex test mocks pass through");
  assert.ok(contrastRatio(g.muted, g.raised) >= 4.5, "ghost muted text readable on its raised surface");
  assert.equal(ensureContrast("not-a-color", "#ffffff", "#000000"), "not-a-color");
});
