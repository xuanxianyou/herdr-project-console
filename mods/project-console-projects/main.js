// Mission Control's Projects section: the first of the three stacked sidebar
// sections (Projects → Spaces → Agents). It reads the real mctl project registry
// and opens Project Console on the chosen project. Spaces and Agents stay owned
// by their existing mods; this view never duplicates or re-implements them.
//
// Visual grammar (v3.7): the same sidebar components as paddock / mark-agents-unread
// — 11.5px dim heading (static, like Spaces/Agents), single-line 30px rows with
// an 11px fold chevron, an 18px folder icon (no resting tile background), 13px medium text and
// t.selected / t.hover. A project's Agents expand locally under its row (no
// cross-section filtering): 36px two-line member rows with role primary and
// "agent · machine/space" secondary dim, plus a status mark and terminal click.

import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import {
  theme, spaces, panes, agents as liveAgents, run, exec, props, window, shared, setShared, checking, layout,
} from "herdr";
import { detectLocale, parseAppleLanguages, t as i18nT, countLabel } from "./i18n.js";
import {
  lifecycleOf, agentCount, spaceCount, orderedProjects, memberRole, memberDetail, readableTheme,
} from "./core.js";

const DEFAULT_MCTL = "mctl";
const POLL_MS = 4000;
const SIDEBAR_REQUEST_KEY = "project-console.sidebarRequest";
const CURRENT_PROJECT_KEY = "project-console.currentProject";
const PROJECT_ICON = "mods/workspace-chrome/folder.svg";
const TERMINAL_ICON = "mods/workspace-chrome/terminal.svg";
const CHEVRON_DOWN = "mods/workspace-chrome/chevron-down.svg";
const CHEVRON_RIGHT = "mods/workspace-chrome/chevron-right.svg";
const OPEN_PROJECT_ICON = "mods/project-console-projects/open-project.svg";

const SIDEBAR_FOLD_KEY = "sidebar.sections.folded";
const SIDEBAR_WEIGHT_KEY = "sidebar.sections.weights";
function sidebarSectionFolded(id) {
  return Boolean((shared(SIDEBAR_FOLD_KEY) || {})[id]);
}
function toggleSidebarSection(id, cx) {
  const now = shared(SIDEBAR_FOLD_KEY) || {};
  const weights = { ...(shared(SIDEBAR_WEIGHT_KEY) || {}) };
  if (!now[id]) {
    const node = find(layout(), id);
    const w = node?.size?.weight;
    if (typeof w === "number" && Number.isFinite(w) && w > 0) weights[id] = w;
    run("layout.resize", { id, px: 36 });
  } else {
    run("layout.resize", { id, weight: weights[id] ?? (id === "spaces" ? 1.284 : 0.7) });
  }
  setShared(SIDEBAR_FOLD_KEY, { ...now, [id]: !now[id] });
  setShared(SIDEBAR_WEIGHT_KEY, weights);
  cx && cx.notify();
}

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The rail goes by its width, not a flag (the same rule the sibling sidebar mods use).
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

function errorText(error) {
  return String(error?.message ?? error ?? "unknown error").replace(/\s+/g, " ").trim().slice(0, 240);
}

function safeId(value) {
  return String(value ?? "").replace(/[^a-zA-Z0-9_-]/g, "-");
}

function lifecycleTone(t, life) {
  if (life === "active") return t?.done ?? t?.accent ?? t?.foreground;
  if (life === "paused") return t?.blocked ?? t?.dim;
  return t?.dim ?? t?.muted;
}

// Switch to the persistent Project Console tab when it exists; otherwise create
// the tab in the Herdr workspace (or the active Space as a fallback). This is the
// same opening behaviour as the old project-console-launcher row.
function showConsole() {
  const pane = panes().find((p) => p.mod === "project-console");
  if (pane) {
    const host = spaces().find((s) => (s.tabs || []).some((tab) => tab.id === pane.tab));
    if (host) run("space.select", { id: host.id });
    run("tab.select", { id: pane.tab });
    return;
  }
  const host = spaces().find((s) => s.active) || spaces().find((s) => !s.machine);
  if (host) run("tab.new", { name: "项目", mod: "project-console", space: host.id, focus: true });
}

function openProject(project) {
  if (!project?.slug) return;
  // Ask the console to show this project. A short timestamp makes a stale
  // shared request harmless; setShared also re-renders the console, where it
  // is taken in a task by one copy (see project-console/main.js render()).
  setShared(SIDEBAR_REQUEST_KEY, { slug: project.slug, at: Date.now() });
  setShared(CURRENT_PROJECT_KEY, project.slug);
  showConsole();
}

// A member row opens its live terminal; an offline member is peeked at by address.
function openMember(member) {
  const address = String(member?.address ?? "");
  if (!address) return;
  const live = (liveAgents() ?? []).find((a) => a.address === address);
  if (live?.pane) { run("pane.focus", { pane: live.pane }); return; }
  run("terminal.peek", { terminal: address });
}

function memberIcon(live, t) {
  const program = live?.program;
  if (program?.icon) {
    return program.tint
      ? svg(program.icon).size(14).flex_none().text_color(t.foreground)
      : image(program.icon).w(14).h(14).flex_none();
  }
  return svg(TERMINAL_ICON).size(13).flex_none().text_color(t.dim);
}

// The agents list's status mark, with the same 14px slot and 7px dot.
function memberStatusMark(t, status) {
  const slot = h_flex().w(14).flex_none().items_center().justify_center();
  if (status === "working") return slot.child(svg("mods/workspace-chrome/spinner.svg").size(12).text_color(t.working).spin(900));
  if (status === "idle") return slot.child(div().size(7).rounded(99).border(1.5).border_color(t.idle ?? t.dim));
  if (status === "done") return slot.child(div().size(7).rounded(99).bg(t.done));
  if (status === "blocked") return slot.child(div().size(7).rounded(99).bg(t.blocked));
  return slot;
}

export default class ProjectConsoleProjects extends View {
  init(_props, cx) {
    this.mctlPath = props()?.mctlPath || DEFAULT_MCTL;
    // The other sidebar sections use the same system / shared-locale overrides.
    const forced = props()?.locale;
    const sharedLoc = shared("ui.locale");
    const picked = forced === "zh" || forced === "en" ? forced
      : (sharedLoc === "zh" || sharedLoc === "en" ? sharedLoc : null);
    this.localeForced = Boolean(picked);
    this.locale = picked ?? (detectLocale() ?? "en");
    this.projects = [];
    this.loading = false;
    this.error = null;
    this.loadingProjects = false;
    this.opened = new Set(); // non-selected projects expanded locally
    this.folded = new Set(); // selected projects collapsed locally

    if (checking()) return;

    const platform = window()?.platform;
    if (!this.localeForced && (!platform || platform === "macos")) {
      cx.spawn(async (acx) => {
        try {
          const r = await exec("defaults", ["read", "-g", "AppleLanguages"], { timeout: 2000 });
          const loc = parseAppleLanguages(r?.stdout);
          if (loc && loc !== this.locale) { this.locale = loc; acx.notify(); }
        } catch { /* keep the synchronous locale */ }
      });
    }
    this.reload(cx);
    cx.timer.every(POLL_MS, (timerCx) => {
      if (window()?.visible === false) return;
      this.reload(timerCx);
    });
  }

  reload(cx) {
    if (this.loadingProjects) return;
    this.loadingProjects = true;
    if (!this.projects.length) this.loading = true;
    cx.spawn(async (acx) => {
      try {
        const r = await exec("/usr/bin/env", [
          `MCTL_LANG=${this.locale === "zh" ? "zh" : "en"}`,
          this.mctlPath, "proj", "ls", "--json",
        ], { timeout: 10000 });
        if (!r || r.code !== 0) {
          throw new Error(((r && (r.stderr || r.stdout)) || "mctl proj ls failed").trim());
        }
        const parsed = JSON.parse(r.stdout);
        if (!parsed || !Array.isArray(parsed.projects)) throw new Error("mctl proj ls returned no projects list");
        this.projects = parsed.projects;
        this.error = null;
      } catch (e) {
        this.error = errorText(e);
      }
      this.loading = false;
      this.loadingProjects = false;
      acx.notify();
    });
  }

  L(key, vars) {
    return i18nT(this.locale, key, vars);
  }

  isExpanded(slug, active) {
    return active ? !this.folded.has(slug) : this.opened.has(slug);
  }

  toggleExpanded(slug, active, cx) {
    if (active) {
      if (this.folded.has(slug)) this.folded.delete(slug);
      else this.folded.add(slug);
    } else if (this.opened.has(slug)) {
      this.opened.delete(slug);
    } else {
      this.opened.add(slug);
    }
    cx.notify();
  }

  // One member under an expanded project: role primary on top, "agent ·
  // machine/space" secondary dim below, program/terminal icon and status mark.
  // Clicking opens that member's terminal.
  memberRow(project, member, index, t, liveByAddress) {
    const address = String(member?.address ?? "");
    const idPart = safeId(address || `${project?.slug || "project"}-${index}`);
    const role = memberRole(member) || String(member?.agent ?? "").trim() || "—";
    const detail = memberDetail(member);
    const live = address ? liveByAddress.get(address) : null;
    const status = live?.status ?? member?.status ?? null;
    const tip = [role, detail].filter(Boolean).join(" \u00b7 ")
      + (address ? ` \u00b7 ${this.L("projects.openMember")}` : "");
    return v_flex()
      .id(`pc-side-member-${idPart}`)
      .h(36).flex_none().justify_center().pl(28).pr(8).gap(1).rounded(7)
      .tooltip(tip)
      .when(Boolean(address), (el) => el.cursor_pointer().hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { cx.stop_propagation(); openMember(member); }))
      .child(h_flex().w_full().min_w(0).gap(7).items_center()
        .child(memberIcon(live, t))
        .child(div().flex_1().min_w(0).truncate().text_size(13).line_height("18px")
          .text_color(t.foreground).child(role))
        .child(memberStatusMark(t, status)))
      .when(Boolean(detail), (el) => el.child(h_flex().w_full().min_w(0).pl(21)
        .child(div().w_full().min_w(0).truncate().text_size(11.5).line_height("16px")
          .text_color(t.dim).child(detail))));
  }

  emptyMembersRow(t) {
    return h_flex().id("pc-side-members-empty").h(26).flex_none().pl(28).pr(8).items_center()
      .child(div().text_size(11.5).text_color(t.dim).child(this.L("projects.noMembers")));
  }

  // One clean 30px row: fold chevron (and the clickable folder icon) toggle this
  // project's local Agents; the row itself still opens Project Console.
  projectRow(project, active, expanded, t, liveByAddress) {
    const slug = String(project?.slug ?? "");
    const sid = safeId(slug);
    const life = lifecycleOf(project);
    const name = String(project?.name ?? project?.slug ?? "");
    const agentsText = countLabel(this.locale, agentCount(project), "agent");
    const spacesText = countLabel(this.locale, spaceCount(project), "space");
    const summary = `${this.L(`lifecycle.${life}`)} \u00b7 ${agentsText} \u00b7 ${spacesText}`;
    const foldTip = expanded ? this.L("projects.hideAgents") : this.L("projects.showAgents");
    const toggle = (cx) => { cx.stop_propagation(); this.toggleExpanded(slug, active, cx); };
    const row = h_flex()
      .id(`pc-side-project-${sid}`)
      .h(30).flex_none().px(8).gap(5).items_center().rounded(7).cursor_pointer()
      .when(active, (el) => el.bg(t.selected))
      .when(!active, (el) => el.hover((s) => s.bg(t.hover)))
      .tooltip(summary)
      .on_click((_e, cx) => {
        cx.stop_propagation();
        this.folded.delete(slug);
        openProject(project);
      })
      .child(h_flex().id(`pc-side-fold-${sid}`).flex_none().rounded(3).cursor_pointer()
        .hover((s) => s.bg(t.hover)).tooltip(foldTip)
        .on_click((_e, cx) => toggle(cx))
        .child(svg(expanded ? CHEVRON_DOWN : CHEVRON_RIGHT).size(11).flex_none().text_color(t.dim)))
      .child(h_flex().id(`pc-side-tile-${sid}`).size(18).flex_none().rounded(5)
        .items_center().justify_center().cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(foldTip)
        .on_click((_e, cx) => toggle(cx))
        .child(svg(PROJECT_ICON).size(12).text_color(t.muted)))
      .child(div().flex_1().min_w(0).truncate().font_medium().text_color(t.foreground).child(name))
      .child(h_flex().flex_none().gap(4).items_center()
        .child(div().flex_none().size(7).rounded(99).bg(lifecycleTone(t, life)))
        .child(div().flex_none().text_size(10).line_height("15px").text_color(t.dim).child(summary)));

    const children = [row];
    if (expanded) {
      const members = Array.isArray(project?.members) ? project.members : [];
      if (members.length) {
        members.forEach((member, index) => children.push(this.memberRow(project, member, index, t, liveByAddress)));
      } else {
        children.push(this.emptyMembersRow(t));
      }
    }
    return children;
  }

  render(cx) {
    const t = readableTheme(theme());
    const projects = orderedProjects(this.projects);
    const folded = sidebarSectionFolded("projects");
    if (narrow()) {
      return h_flex().id("pc-side-projects-compact").size_full().items_center().justify_center()
        .tooltip(`${this.L("projects.title")} · ${this.L("projects.tip")}`)
        .child(div().text_size(12).line_height("18px").text_color(t.dim).child(String(projects.length)));
    }

    // Static section label with a compact open-project button into Project Console.
    const heading = h_flex().id("pc-side-projects-head").h(36).flex_none().mx(8).px(8)
      .items_center().justify_between().text_size(11.5).font_medium().text_color(t.dim)
      .child(h_flex().id("pc-side-projects-toggle").gap(6).items_center().cursor_pointer()
        .on_click((_e, cx) => toggleSidebarSection("projects", cx))
        .child(svg(folded ? CHEVRON_RIGHT : CHEVRON_DOWN).size(11).flex_none().text_color(t.dim))
        .child(div().id("pc-side-projects-title").child(this.L("projects.title")))
        .when(projects.length > 0, (el) => el.child(div().text_color(t.dim).opacity(0.8).child(String(projects.length)))))
      .child(div().id("pc-side-projects-open").size(24).flex_none().flex().items_center().justify_center()
        .rounded(6).cursor_pointer().text_color(t.dim)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(this.L("projects.tip"))
        .on_click((_e, cx) => { cx.stop_propagation(); showConsole(); })
        .child(svg(OPEN_PROJECT_ICON).size(14).flex_none()));

    const notes = !projects.length
      ? div().px(16).text_size(12).line_height("18px").text_color(t.dim)
        .when(this.loading, (el) => el.child(this.L("projects.loading")))
        .when(!this.loading && this.error, (el) => el.child(this.L("projects.error")).tooltip(this.error))
        .when(!this.loading && !this.error, (el) => el.child(this.L("projects.empty")))
      : null;

    const current = shared(CURRENT_PROJECT_KEY);
    const liveByAddress = new Map((liveAgents() ?? []).map((a) => [a.address, a]));

    return v_flex().id("pc-side-projects").size_full().min_h(0).text_size(13)
      .child(heading)
      .child(v_flex().id("pc-side-projects-list").flex_1().min_h(0).px(8).overflow_y_scrollbar().mode("hover")
        .when(Boolean(notes), (el) => el.child(notes))
        .children(projects.flatMap((project) => {
          const active = current === project.slug;
          return this.projectRow(project, active, this.isExpanded(project.slug, active), t, liveByAddress);
        })));
  }
}
