// Source-level guards for the visual refresh: spacing scale, type scale,
// button surfaces and no orphan i18n keys. Deliberately narrow: only checks the
// rules the design calls out, not formatting style.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DICTS } from "../mods/project-console/i18n.js";

const main = readFileSync(new URL("../mods/project-console/main.js", import.meta.url), "utf8");
const core = readFileSync(new URL("../mods/project-console/console-core.js", import.meta.url), "utf8");
const extra = ["console-shared.js", "console-actions.js", "console-project-views.js", "console-form-views.js"]
  .map((f) => readFileSync(new URL(`../mods/project-console/${f}`, import.meta.url), "utf8")).join("\n");
const ui = main + "\n" + extra;
const lines = ui.split("\n");

test("spacing follows the visual-refresh scale", () => {
  const allowed = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 16, 18, 20, 22, 24, 32, 48]); // fine HTML spacing steps; 48: page bottom
  const violations = [];
  for (const m of ui.matchAll(/\.(gap|pt|pb|pl|pr|px|py)\((\d+)\)/g)) {
    const [_, prop, n] = m;
    const v = Number(n);
    if (allowed.has(v)) continue;
    violations.push(`${prop}(${v})`);
  }
  assert.deepEqual(violations, [], `off-scale spacing found: ${violations.join(", ")}`);
  assert.equal(/\.px\(1\)/.test(ui), false, "no px(1) first-level blocks");
});

test("type scale covers body text, section, project and page display sizes", () => {
  const allowed = new Set([9, 9.5, 10, 10.5, 11, 11.5, 12, 12.5, 13, 13.5, 14, 15, 15.5, 16, 17, 18, 19, 22, 28, 30, 40, 48, 56]);
  for (const [i, line] of lines.entries()) {
    for (const m of line.matchAll(/text_size\(([0-9.]+)\)/g)) {
      const v = Number(m[1]);
      if (allowed.has(v)) continue;
      assert.fail(`line ${i + 1}: text_size(${m[1]}) is outside the type scale`);
    }
  }
});

test("font_family only appears in the mono helper; uppercase is limited to display eyebrows", () => {
  assert.equal((ui.match(/font_family\(/g) || []).length, 1, "one font_family call (mono helper)");
  assert.equal((ui.match(/const mono = \(el\) => el\.font_family\(MONO\);/g) || []).length, 1);
  assert.ok(ui.includes('const MONO = "JetBrains Mono"'));
  assert.equal((core.match(/font_family\(/g) || []).length, 0);
  assert.equal(/letter_spacing|text_transform/.test(ui), false, "no synthetic tracking");
  assert.ok((ui.match(/toUpperCase\(\)/g) || []).length >= 4, "display eyebrows, field labels and column heads are uppercased");
});

test("tab counts are mono 12/18 with gap 6; only >0 waiting count is weight 500", () => {
  const start = main.indexOf("const navButton");
  const end = main.indexOf("const note = headerNote", start);
  assert.ok(start > 0 && end > start);
  const fn = main.slice(start, end);
  assert.ok(fn.includes(".gap(6)"), "label + count gap 6");
  assert.ok(fn.includes("mono(div().text_size(12)"), "tab count uses mono 12");
  assert.ok(fn.includes("waitingCount"), "waiting count is the only emphasized count");
  assert.ok(fn.includes("const countTone = waitingCount ? t.blocked : t.dim;"), "counts stay dim unless waiting > 0");
});

test("buttons are primary (solid) or ghost (no border), and options use raised letters without borders", () => {
  const start = main.indexOf("  actionButton(");
  const end = main.indexOf("\n  errorBanner(", start);
  assert.ok(start > 0 && end > start);
  const fn = main.slice(start, end);
  assert.ok(fn.includes("secondary"), "secondary accent-soft button variant exists");
  assert.ok(fn.includes("t.solid"), "primary uses solid");
  assert.ok(fn.includes(".bg(t.accent + \"1d\")"), "secondary uses the accent-soft surface");
  assert.ok(fn.includes("t.hover") && fn.includes("t.foreground"), "ghost hovers to hover+foreground");
  const optStart = main.indexOf("  optionRow(");
  const optEnd = main.indexOf("\n  recordedBlock(", optStart);
  const opt = main.slice(optStart, optEnd);
  assert.equal(opt.includes("border_1"), false, "option rows have no border");
  assert.ok(opt.includes("t.selected"), "selected option uses selected surface");
});

test("no orphan static i18n keys (en and zh match; dynamic kind/group/event/status keys kept)", () => {
  const src = ui + core;
  const dynamic = ["kind.", "group.", "event.", "status.", "v2.lifecycle."];
  const keysEn = Object.keys(DICTS.en).sort();
  assert.deepEqual(Object.keys(DICTS.zh).sort(), keysEn);
  const orphans = keysEn.filter((k) => !dynamic.some((p) => k.startsWith(p))
    && !src.includes(`"${k}"`) && !src.includes("`" + k + "`"));
  assert.deepEqual(orphans, [], `unused i18n keys: ${orphans.join(", ")}`);
});

test("all pages share one 1120 column, centered (pc-scroll cross axis and pc-header justify_center)", () => {
  assert.equal(/indexWidth|680/.test(main), false, "no per-view width switch left in main.js");
  assert.ok(core.includes("pageWidth: 1120"), "LAYOUT.pageWidth is 1120");
  const scrollAt = main.indexOf('id("pc-scroll")');
  assert.ok(scrollAt > 0, "pc-scroll exists");
  const scrollSnippet = main.slice(scrollAt, scrollAt + 260);
  assert.match(scrollSnippet, /items_center\(\)|justify_center\(\)/, "pc-scroll centers the 1120 column on the cross axis");
  assert.ok(scrollSnippet.includes("this.page(t, blocks)"), "every view renders the same page width (no per-view switch)");
  const headerAt = main.indexOf('id("pc-header")');
  assert.ok(headerAt > 0, "pc-header exists");
  const headerSnippet = main.slice(headerAt, headerAt + 200);
  assert.match(headerSnippet, /justify_center\(\)/, "pc-header centers the 1120 column");
  assert.ok(headerSnippet.includes("max_w(LAYOUT.pageWidth)"), "header uses the single 1120 token");
  assert.ok(main.includes("max_w(width)"), "page keeps max_w(width)");
  assert.ok(!main.includes("id(\"pc-header\").w_full().flex_none()\n"), "header has no bare un-centered root");
});

test("v3.7 hub: no topbar label/divider, no visible Projects hero, no PORTFOLIO eyebrow, no footer link, compact header present", () => {
  const headerStart = main.indexOf("  header(t, cx) {");
  const headerEnd = main.indexOf("\n  content(t, cx) {", headerStart);
  assert.ok(headerStart > 0 && headerEnd > headerStart);
  const headerSrc = main.slice(headerStart, headerEnd);
  assert.ok(headerSrc.includes("Mission Control"), "brand stays");
  assert.equal(headerSrc.includes('this.L("v2.console")'), false, "Project Console topbar label is gone");
  assert.equal(headerSrc.includes("w(1).h(14)"), false, "the separator after Mission Control is gone");

  const hubStart = main.indexOf("  overviewBlocks(t, cx) {");
  const hubEnd = main.indexOf("  projectRow(p, idx, t, cx, hc) {", hubStart);
  assert.ok(hubStart > 0 && hubEnd > hubStart);
  const hubSrc = main.slice(hubStart, hubEnd);
  assert.ok(hubSrc.includes('id("pc-hub-head")'), "compact hub header exists");
  assert.equal(hubSrc.includes("v2.hub.portfolio"), false, "PORTFOLIO eyebrow is removed");
  assert.equal(hubSrc.includes("PORTFOLIO"), false, "no PORTFOLIO label in the hub");
  assert.ok(/text_size\(28\)/.test(hubSrc), "quiet/waiting line carries the hero hierarchy");
  assert.equal(/text_size\(56\)/.test(hubSrc), false, "the visible Projects H1 is gone");
  assert.equal(hubSrc.includes("unassigned-link"), false, "outside-projects footer link is gone");
  assert.equal(hubSrc.includes("overview.unassignedLink"), false, "outside-projects copy is unused");
  assert.equal(Object.keys(DICTS.en).includes("overview.unassignedLink"), false);
  assert.equal(Object.keys(DICTS.zh).includes("overview.unassignedLink"), false);
  assert.equal(Object.keys(DICTS.en).includes("v2.console"), false);
  assert.equal(Object.keys(DICTS.zh).includes("v2.console"), false);
});

test("v3.4 brightness: one secondary token (dim) for goal, stage, timeline and team; primary stays foreground", () => {
  const arrowAt = main.indexOf("const arrowCol");
  assert.ok(arrowAt > 0);
  const arrowSrc = main.slice(arrowAt, arrowAt + 320);
  assert.ok(arrowSrc.includes("text_size(14)"), "arrow uses the 14px hint size, not 18px");
  assert.ok(arrowSrc.includes("opacity(0.45)"), "arrow sits at 45% opacity until hover");
  const rowStart = main.indexOf("  projectRow(p, idx, t, cx, hc) {");
  const rowEnd = main.indexOf("  inboxBlocks(t, cx) {", rowStart);
  const rowSrc = main.slice(rowStart, rowEnd);
  const goalAt = main.indexOf('this.locField(p, "goal")', rowStart);
  assert.ok(rowStart > 0 && goalAt > rowStart);
  assert.ok(main.slice(goalAt - 180, goalAt + 60).includes("text_color(t.dim)"), "goal is dim, same as timeline/team");
  const stageAt = main.indexOf('this.locField(info.current, "name")', rowStart);
  assert.ok(stageAt > rowStart && stageAt < rowEnd);
  assert.ok(main.slice(stageAt - 220, stageAt).includes("text_color(t.dim)"), "pipeline current stage is dim too");
  assert.ok(rowSrc.includes("teamLineText(p, this.locale)"), "Team shows status composition, not mctl summary");
  assert.ok(rowSrc.includes("timelineParts(p)"), "Timeline carries elapsed + remaining detail");
  assert.ok(rowSrc.includes("text_color(t.dim)"), "timeline/team use the same dim token");
  assert.ok(rowSrc.includes("text_color(t.foreground).child(p.name)"), "project name remains primary");
  assert.equal(/\bt\.muted\b/.test(main), false, "no mixed muted/dim secondary token remains in main.js");
});

test("v35 status menu: anchored Popover dropdown, fixed width, not a page-wide block", () => {
  assert.ok(main.includes('import { v_flex, h_flex, Input, InputState, Textarea, TextareaState, Popover } from "gpui-base";'), "Popover comes from gpui-base");
  assert.ok(main.includes('Popover.new("pc-lifecycle-popover").anchor("top_right")'), "status Popover anchored top-right");
  assert.ok(main.includes(".trigger(this.lifecycleButton(t, life))"), "Popover trigger is the status button");
  assert.ok(main.includes(".content(this.lifecycleMenu(t, d, cx))"), "Popover content is the status menu");
  const headerStart = main.indexOf("  projectHeaderBlocks(t, p, d, cx) {");
  const headerEnd = main.indexOf("  projectTabBar(t, d, cx) {", headerStart);
  assert.ok(headerStart > 0 && headerEnd > headerStart);
  assert.equal(main.slice(headerStart, headerEnd).includes("blocks.push(this.lifecycleMenu"), false, "menu is not pushed after the header as a full-width block");
  const menuStart = main.indexOf("  lifecycleMenu(t, d, cx) {");
  const menuEnd = main.indexOf("  lifecycleControl(t, d, cx) {", menuStart);
  const menuSrc = main.slice(menuStart, menuEnd);
  assert.ok(menuSrc.includes(".id(\"pc-lifecycle-menu\").w(244)"), "fixed 244px dropdown surface");
  assert.equal(menuSrc.slice(0, menuSrc.indexOf(".child(")).includes("w_full"), false, "menu root never takes full width");
  assert.ok(menuSrc.includes("rounded(12)") && menuSrc.includes("shadow_lg()"), "popover surface style");
  assert.equal(main.includes('lifecycleButton(t, life, cx)'), false, "trigger no longer toggles a full-width block itself");
});

test("v36 transient banners: no flow noticeBanner / pc-notice; success notices removed, toast for non-form failures", () => {
  assert.equal(main.includes("noticeBanner"), false, "no notice banner renderer");
  assert.equal(main.includes("this.notice"), false, "no transient notice state assignments");
  assert.equal(main.includes('id("pc-notice")'), false, "no full-width pc-notice block");
  assert.equal(main.includes("v2.notice.updated"), false);
  assert.equal(main.includes("v2.notice.stageAdded"), false);
  assert.equal(main.includes("v2.notice.projectUpdated"), false);
  assert.equal(main.includes("v2.tasks.completed"), false);
  assert.equal(main.includes("v2.replace.saved"), false);
  assert.equal(main.includes("notice.sent"), false);
  assert.ok(ui.includes('notify({ title: this.L("v2.notice.statusFailed")'), "status failure uses out-of-flow toast notify");
  assert.ok(ui.includes('notify({ title: this.L("v2.notice.terminalUnavailable")'), "terminal failure uses out-of-flow toast notify");
  assert.ok(main.includes("errorBanner(t, cx)"), "persistent read-error banner stays for mctl load failures");
  const contentStart = main.indexOf("  content(t, cx) {");
  const contentEnd = main.indexOf("  dateShort(value) {", contentStart);
  const contentSrc = main.slice(contentStart, contentEnd);
  assert.ok(contentSrc.includes("this.errorBanner(t, cx)"), "only persistent errorBanner can render before view blocks");
  assert.equal(contentSrc.includes("notice"), false, "content() has no notice path");
});

test("v38 theme colours: semantic tokens + readableTheme; no ANSI palette dependence or hardcoded hex", () => {
  assert.ok(main.includes("const t = readableTheme(theme());"), "project-console render adapts theme tokens for contrast");
  assert.equal(main.includes("t.ansi3"), false, "warning/paused/overdue use semantic blocked token, not ANSI palette");
  assert.equal(main.includes('"#8a8e96"'), false, "no hardcoded fallback colour in main.js");
  const side = readFileSync(new URL("../mods/project-console-projects/main.js", import.meta.url), "utf8");
  assert.ok(side.includes("const t = readableTheme(theme());"), "Projects sidebar adapts theme tokens too");
  assert.equal(side.includes("t.ansi3"), false, "sidebar warning token is semantic");
  assert.ok(side.includes("svg(PROJECT_ICON).size(12).text_color(t.muted)"), "sidebar folder tile icon uses muted like paddock");
  assert.equal(side.includes(".bg(t.tile || t.raised)"), false, "sidebar folder icon has no resting tile plate");
  assert.ok(side.includes("svg(expanded ? CHEVRON_DOWN : CHEVRON_RIGHT).size(11).flex_none().text_color(t.dim)"), "fold chevron uses dim like paddock");
  for (const f of ["main.js", "console-core.js"]) {
    const src = readFileSync(new URL(`../mods/project-console/${f}`, import.meta.url), "utf8");
    assert.equal(/t\.ansi[0-9]+/.test(src), false, `${f}: no ANSI colour tokens (theme palettes vary)`);
  }
});
