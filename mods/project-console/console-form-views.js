// Project Console form renderers: create/edit project, waiting items, members and messages.
// These methods are mixed into the ProjectConsole prototype in main.js.

import { View, div } from "gpui-kit";
import { v_flex, h_flex, Input, InputState, Textarea, TextareaState, Popover } from "gpui-base";
import {
  theme, exec, checking, window, props, run, spaces, agents as liveAgents,
  shared, setShared, settings, notify,
} from "herdr";
import {
  countSummary,
  dateDiffDays,
  dayText,
  eventId,
  eventMeta,
  formatAge,
  formatClock,
  formatStamp,
  groupInbox,
  headerNote,
  LAYOUT,
  inboxRowFilled,
  isActionable,
  itemKey,
  kindMeta,
  layoutMode,
  lifecycleOf,
  memberTone,
  normalizeRoute,
  optionLetter,
  pipelineInfo,
  projectDetailMetaParts,
  projectRowStatus,
  projectTimeline,
  projectTone,
  readableTheme,
  recordLabel,
  shortMachine,
  statusAge,
  statusText,
  summaryParts,
  taskInfo,
  teamLineText,
  todayDate,
  uniqueDomId,
  verdictText,
} from "./console-core.js";
import { detectLocale, parseAppleLanguages, t, tn } from "./i18n.js";

import { DEFAULT_MCTL, ROUTE_KEY, SIDEBAR_REQUEST_KEY, CURRENT_PROJECT_KEY, POLL_MS, DETAIL_TIMEOUT_MS, MONO, mono, toneColor, lifecycleTone, errorText, localMachine, tiForStage } from "./console-shared.js";

export const formViewMethods = {
  newProjectBlocks(t, cx) {
    const blocks = [];
    blocks.push(this.backLink("pc-new-back", this.L("nav.projects"), (_e, ecx) => this.go("overview", ecx), t));
    blocks.push(div().w_full().min_w(0).px(LAYOUT.rowX).text_size(40).font_weight(600).line_height("46px")
      .child(this.L("newProject.title")));
    blocks.push(div().w_full().min_w(0).max_w(760).px(LAYOUT.rowX).pt(8).text_size(13).line_height("20px").text_color(t.dim)
      .child(this.L("v2.new.lede")));
    blocks.push(v_flex().w_full().max_w(760).min_w(0).px(LAYOUT.rowX).pt(16).gap(16)
      .child(v_flex().w_full().gap(4)
        .child(this.fieldLabel(t, this.L("newProject.name")))
        .child(this.inputField(t, this.projNameInput)))
      .child(v_flex().w_full().gap(4)
        .child(this.fieldLabel(t, this.L("newProject.slug")))
        .child(this.inputField(t, this.projSlugInput))
        .child(div().text_size(12).line_height("18px").text_color(t.dim).child(this.L("newProject.slugHint"))))
      .child(v_flex().w_full().gap(4)
        .child(this.fieldLabel(t, this.L("newProject.goal")))
        .child(this.inputField(t, this.projGoalInput)))
      .child(h_flex().w_full().gap(16).items_start()
        .child(v_flex().flex_1().gap(4)
          .child(this.fieldLabel(t, this.L("v2.new.startLabel")))
          .child(this.inputField(t, this.projStartInput)))
        .child(v_flex().flex_1().gap(4)
          .child(this.fieldLabel(t, this.L("v2.new.dueLabel")))
          .child(this.inputField(t, this.projDueInput))))
      .child(div().text_size(12).line_height("18px").text_color(t.dim).child(this.L("v2.new.dateHint"))));
    if (this.newProjectError) {
      blocks.push(div().id("pc-new-error").w_full().min_w(0).px(LAYOUT.rowX).text_size(12).line_height("18px")
        .text_color(t.blocked).child(this.newProjectError));
    }
    blocks.push(h_flex().pl(LAYOUT.rowX).pt(16).gap(8).items_center().flex_wrap()
      .child(this.actionButton(t, "pc-new-create",
        this.creatingProject ? this.L("newProject.creating") : this.L("newProject.create"),
        (_e, ecx) => this.submitNewProject(ecx), { primary: true, disabled: this.creatingProject }))
      .child(this.actionButton(t, "pc-new-cancel", this.L("newProject.cancel"),
        (_e, ecx) => this.cancelNewProject(ecx))));
    return blocks;
  },

  editProjectBlocks(t, cx) {
    const blocks = [];
    const slug = this.slug;
    blocks.push(this.backLink("pc-edit-back", this.L("compose.backProject"),
      (_e, ecx) => { if (slug) this.openProject(slug, ecx); else this.go("overview", ecx); }, t));
    blocks.push(div().w_full().min_w(0).px(LAYOUT.rowX).text_size(40).font_weight(600).line_height("46px")
      .child(this.L("v2.edit.title")));
    blocks.push(v_flex().w_full().max_w(760).min_w(0).px(LAYOUT.rowX).pt(16).gap(16)
      .child(v_flex().w_full().gap(4)
        .child(this.fieldLabel(t, this.L("newProject.name")))
        .child(this.inputField(t, this.editNameInput)))
      .child(v_flex().w_full().gap(4)
        .child(this.fieldLabel(t, this.L("newProject.goal")))
        .child(this.inputField(t, this.editGoalInput)))
      .child(h_flex().w_full().gap(16).items_start()
        .child(v_flex().flex_1().gap(4)
          .child(this.fieldLabel(t, this.L("v2.timeline.start")))
          .child(this.inputField(t, this.editStartInput)))
        .child(v_flex().flex_1().gap(4)
          .child(this.fieldLabel(t, this.L("v2.timeline.plannedEnd")))
          .child(this.inputField(t, this.editDueInput))))
      .child(div().text_size(12).line_height("18px").text_color(t.dim).child(this.L("v2.edit.slugNote"))));
    if (this.editError) {
      blocks.push(div().id("pc-edit-error").w_full().min_w(0).px(LAYOUT.rowX).text_size(12).line_height("18px")
        .text_color(t.blocked).child(this.editError));
    }
    blocks.push(h_flex().pl(LAYOUT.rowX).pt(16).gap(8).items_center().flex_wrap()
      .child(this.actionButton(t, "pc-edit-save", this.L("v2.edit.save"),
        (_e, ecx) => this.submitEditProject(ecx), { primary: true, disabled: this.editingProject }))
      .child(this.actionButton(t, "pc-edit-cancel", this.L("newProject.cancel"),
        (_e, ecx) => this.cancelEditProject(ecx))));
    return blocks;
  },

  newWaitingBlocks(t, cx) {
    const blocks = [];
    const slug = this.slug;
    blocks.push(this.backLink("pc-waiting-back", this.L("compose.backProject"),
      (_e, ecx) => { if (slug) this.openProject(slug, ecx); else this.go("overview", ecx); }, t));
    blocks.push(div().w_full().min_w(0).px(LAYOUT.rowX).text_size(40).font_weight(600).line_height("46px")
      .child(this.L("v2.waiting.title")));
    const kindButton = (key, label) => h_flex().id(`pc-waiting-kind-${key}`).h(28).flex_none().rounded(6).px(8).items_center().cursor_pointer()
      .when(this.waitingKind === key, (el) => el.bg(t.selected).text_color(t.foreground))
      .when(this.waitingKind !== key, (el) => el.text_color(t.dim).hover((s) => s.text_color(t.foreground).bg(t.hover)))
      .on_click((_e, ecx) => { this.waitingKind = key; ecx.notify(); })
      .child(label);
    blocks.push(v_flex().w_full().max_w(760).min_w(0).px(LAYOUT.rowX).pt(16).gap(16)
      .child(v_flex().w_full().gap(4)
        .child(this.fieldLabel(t, this.L("v2.waiting.kindLabel")))
        .child(h_flex().gap(8).items_center()
          .child(kindButton("decision", this.L("v2.waiting.decision")))
          .child(kindButton("exception", this.L("v2.waiting.problem")))))
      .child(v_flex().w_full().gap(4)
        .child(this.fieldLabel(t, this.L("v2.waiting.titleLabel")))
        .child(this.inputField(t, this.waitingSummaryInput)))
      .child(v_flex().w_full().gap(4)
        .child(this.fieldLabel(t, `${this.L("v2.waiting.detailLabel")} (${this.L("v2.waiting.optional")})`))
        .child(this.inputField(t, this.waitingDetailInput)))
      .when(this.waitingKind === "decision", (el) => el.child(v_flex().w_full().gap(4)
        .child(this.fieldLabel(t, `${this.L("v2.waiting.optionsLabel")} (${this.L("v2.waiting.optional")})`))
        .child(this.inputField(t, this.waitingOptionsInput))
        .child(div().text_size(12).line_height("18px").text_color(t.dim).child(this.L("v2.waiting.optionsHint"))))));
    if (this.waitingError) {
      blocks.push(div().id("pc-waiting-error").w_full().min_w(0).px(LAYOUT.rowX).text_size(12).line_height("18px")
        .text_color(t.blocked).child(this.waitingError));
    }
    blocks.push(h_flex().pl(LAYOUT.rowX).pt(16).gap(8).items_center()
      .child(this.actionButton(t, "pc-waiting-submit", this.L("v2.waiting.submit"),
        (_e, ecx) => this.submitWaiting(ecx), { primary: true, disabled: this.waitingSaving }))
      .child(this.actionButton(t, "pc-waiting-cancel", this.L("v2.waiting.cancel"),
        (_e, ecx) => this.cancelNewWaiting(ecx))));
    return blocks;
  },

  addMemberBlocks(t, cx) {
    const p = this.data?.projects?.find((x) => x.slug === this.slug);
    if (!p) return [];
    const allCandidates = Array.isArray(this.data.unassigned) ? this.data.unassigned : [];
    const query = this.addQuery.trim().toLowerCase();
    const candidates = query
      ? allCandidates.filter((u) => [u.space, u.tab, u.agent, u.address, u.machine, u.where].join(" ").toLowerCase().includes(query))
      : allCandidates;
    const blocks = [];
    blocks.push(this.backLink("pc-add-back", this.L("compose.backProject"),
      (_e, ecx) => this.openProject(this.slug, ecx, "agents"), t));
    blocks.push(div().w_full().min_w(0).px(LAYOUT.rowX).text_size(40).font_weight(600).line_height("46px")
      .child(this.L("addMember.title", { project: p.name })));
    blocks.push(div().w_full().min_w(0).px(LAYOUT.rowX).pt(12).text_size(12).line_height("18px")
      .text_color(t.dim).child(this.L("addMember.choose")));
    if (allCandidates.length > 0) {
      blocks.push(h_flex().w_full().min_w(0).px(LAYOUT.rowX).pt(12).child(this.inputField(t, this.addSearchInput)));
    }
    if (allCandidates.length === 0) {
      blocks.push(v_flex().id("pc-add-empty").w_full().px(LAYOUT.rowX).pt(8).gap(4)
        .child(div().text_size(14).font_medium().line_height("20px").text_color(t.dim).child(this.L("addMember.empty")))
        .child(div().text_size(12).line_height("18px").text_color(t.dim).child(this.L("addMember.emptyHint"))));
    } else if (candidates.length === 0) {
      blocks.push(v_flex().id("pc-add-empty").w_full().px(LAYOUT.rowX).pt(16).gap(8)
        .child(div().text_size(14).line_height("20px").text_color(t.dim).child(this.L("v2.pool.noMatches")))
        .child(this.actionButton(t, "pc-add-search-clear", this.L("v2.pool.clear"), (_e, ecx) => {
          this.addQuery = ""; this.addSearchInput.set_value(""); ecx.notify();
        })));
    } else {
      blocks.push(v_flex().id("pc-add-candidates").w_full().gap(0).pt(4)
        .children(candidates.map((u) => this.candidateRow(t, u, cx))));
    }
    blocks.push(v_flex().w_full().min_w(0).px(LAYOUT.rowX).pt(16).gap(4)
      .child(this.fieldLabel(t, this.L("addMember.roleLabel")))
      .child(this.inputField(t, this.memberRoleInput))
      .child(div().text_size(12).line_height("18px").text_color(t.dim).child(this.L("addMember.roleHint"))));
    if (this.addMemberError) {
      blocks.push(div().id("pc-add-error").w_full().min_w(0).px(LAYOUT.rowX).text_size(12).line_height("18px")
        .text_color(t.blocked).child(this.addMemberError));
    }
    const canAdd = Boolean(this.addMemberSelected) && Boolean(this.addMemberRole.trim()) && !this.addingMember;
    blocks.push(h_flex().pl(LAYOUT.rowX).pt(16).gap(8).items_center().flex_wrap()
      .child(this.actionButton(t, "pc-add-submit",
        this.addingMember ? this.L("addMember.adding") : this.L("addMember.add"),
        (_e, ecx) => this.submitAddMember(ecx), { primary: true, disabled: !canAdd }))
      .child(this.actionButton(t, "pc-add-cancel", this.L("newProject.cancel"),
        (_e, ecx) => this.openProject(this.slug, ecx))));
    return blocks;
  },

  candidateRow(t, u, cx) {
    const chosen = Boolean(this.addMemberSelected && this.addMemberSelected.address === u.address);
    const tone = toneColor(t, memberTone(u.status));
    const status = statusText(u.status, this.locale);
    const title = u.space && u.tab ? `${u.space} / ${u.tab}` : (u.where || u.address || this.L("unassigned.untitled"));
    return h_flex().id(uniqueDomId("pc-candidate", `${u.address || u.tab || ""}`)).w_full().min_h(44).flex_none().rounded(9)
      .when(chosen, (el) => el.bg(t.selected))
      .when(!chosen, (el) => el.hover((s) => s.bg(t.hover)))
      .px(LAYOUT.rowX).py(8).gap(12).items_center().cursor_pointer()
      .on_click((_e, ecx) => this.selectCandidate(u, ecx))
      .child(v_flex().flex_1().min_w(0).gap(0)
        .child(div().w_full().min_w(0).text_size(14).line_height("20px").text_color(t.foreground).truncate().child(title))
        .child(h_flex().w_full().min_w(0).gap(6).items_center()
          .child(mono(div().min_w(0).truncate().text_size(12).line_height("18px").text_color(t.dim).child(u.agent || "-")))
          .child(div().flex_none().text_size(12).line_height("18px").text_color(t.dim).child("·"))
          .child(mono(div().flex_none().text_size(12).line_height("18px").text_color(t.dim)
            .child(shortMachine(u.machine, this.locale))))
          .child(div().flex_none().text_size(12).line_height("18px").text_color(t.dim).child("·"))
          .child(div().flex_none().text_size(12).line_height("18px").text_color(tone).child(status))))
      .when(chosen, (el) => el.child(div().flex_none().text_size(15).text_color(t.foreground).child("✓")));
  },

  removeMemberBlocks(t, cx) {
    const p = this.data?.projects?.find((x) => x.slug === this.slug);
    const target = this.removeTarget;
    if (!p || !target) return [];
    const blocks = [];
    blocks.push(this.backLink("pc-remove-back", this.L("compose.backProject"),
      (_e, ecx) => this.openProject(this.slug, ecx), t));
    blocks.push(div().w_full().min_w(0).px(LAYOUT.rowX).text_size(40).font_weight(600).line_height("46px")
      .child(this.L("removeMember.title")));
    blocks.push(h_flex().w_full().min_w(0).px(LAYOUT.rowX).gap(6).items_center()
      .child(div().text_size(14).line_height("20px").text_color(t.dim).child(p.name))
      .child(div().text_size(12).line_height("18px").text_color(t.dim).child("·"))
      .child(div().text_size(14).line_height("20px").text_color(t.foreground).font_medium().child(target.role || "?")));
    blocks.push(div().w_full().min_w(0).px(LAYOUT.rowX).pt(16).text_size(14).line_height("20px")
      .text_color(t.dim).child(this.L("removeMember.warning")));
    if (this.removeError) {
      blocks.push(div().id("pc-remove-error").w_full().min_w(0).px(LAYOUT.rowX).pt(8).text_size(12).line_height("18px")
        .text_color(t.blocked).child(this.removeError));
    }
    blocks.push(h_flex().pl(LAYOUT.rowX).pt(16).gap(8).items_center().flex_wrap()
      .child(this.actionButton(t, "pc-remove-confirm",
        this.removing ? this.L("removeMember.removing") : this.L("removeMember.confirm"),
        (_e, ecx) => this.submitRemoveMember(ecx), { danger: true, disabled: this.removing }))
      .child(this.actionButton(t, "pc-remove-cancel", this.L("newProject.cancel"),
        (_e, ecx) => this.openProject(this.slug, ecx))));
    return blocks;
  },

  memberTableRow(t, project, m, idx, cx, c) {
    const tone = toneColor(t, memberTone(m.status));
    const status = statusText(m.status, this.locale);
    const baseId = uniqueDomId("pc-member", `${project.slug}:${m.role}:${idx}`);
    const hasTerminal = Boolean(m.address);
    const tip = this.L("detail.memberTip", {
      machine: m.machine || this.L("machine.local"),
      space: m.space || "?",
      tab: m.tab || "?",
      address: m.address || this.L("detail.noTerminal"),
    });
    return h_flex().id(baseId).w_full().min_h(63).flex_none().px(LAYOUT.rowX).py(14).gap(c.gap).items_center()
      .border_b_1().border_color(t.border)
      .when(hasTerminal, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover))
        .on_click((_e, ecx) => this.openTerminal(m, ecx)))
      .when(!hasTerminal, (el) => el.opacity(0.68))
      .tooltip(tip)
      .child(div().w(c.role).flex_none().min_w(0).truncate().text_size(13.5).font_medium().line_height("20px")
        .text_color(t.foreground).child(m.role || "?"))
      .child(v_flex().w(c.agent).flex_none().min_w(0).gap(2)
        .child(mono(div().w_full().min_w(0).truncate().text_size(12).line_height("17px").text_color(t.dim).child(m.agent || "-")))
        .child(mono(div().w_full().min_w(0).truncate().text_size(11).line_height("15px").text_color(t.dim)
          .child(m.machine || this.L("machine.local")))))
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).line_height("18px").text_color(t.dim)
        .child(m.title || this.L("v2.agents.noCurrentTask")))
      .child(h_flex().w(c.status).flex_none().gap(7).items_center()
        .child(div().flex_none().size(6).rounded(99).bg(tone))
        .child(div().min_w(0).truncate().text_size(12).line_height("18px").text_color(tone).child(status)))
      .child(h_flex().w(c.actions).flex_none().justify_end().gap(0).items_center()
        .when(hasTerminal, (el) => el.child(this.textButton(t, `${baseId}-message`, this.L("detail.message"),
          (_e, ecx) => this.openComposer(m, project, ecx))))
        .when(hasTerminal, (el) => el.child(this.textButton(t, `${baseId}-open`, this.L("detail.terminal"),
          (_e, ecx) => this.openTerminal(m, ecx))))
        .child(this.textButton(t, `${baseId}-change`, this.L("v2.agents.change"),
          (_e, ecx) => this.openReplaceMember(project, m, ecx)))
        .child(this.textButton(t, `${baseId}-remove`, this.L("detail.remove"),
          (_e, ecx) => this.openRemoveMember(project, m, ecx))));
  },

  memberCompactRow(t, project, m, idx, cx) {
    const tone = toneColor(t, memberTone(m.status));
    const age = statusAge(m, Date.now());
    const status = statusText(m.status, this.locale);
    const baseId = uniqueDomId("pc-member", `${project.slug}:${m.role}:${idx}`);
    const hasTerminal = Boolean(m.address);
    const second = m.reason ? `⚠ ${m.reason}` : (m.title || `${m.space || ""} / ${m.tab || ""}`);
    const tip = this.L("detail.memberTip", {
      machine: m.machine || this.L("machine.local"),
      space: m.space || "?",
      tab: m.tab || "?",
      address: m.address || this.L("detail.noTerminal"),
    });
    return h_flex().id(baseId).w_full().min_h(56).flex_none().px(LAYOUT.rowX).py(10).gap(12).items_center()
      .border_b_1().border_color(t.border)
      .when(hasTerminal, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover))
        .on_click((_e, ecx) => this.openTerminal(m, ecx)))
      .when(!hasTerminal, (el) => el.opacity(0.68))
      .tooltip(tip)
      .child(v_flex().flex_1().min_w(0).gap(0)
        .child(h_flex().gap(6).items_center().min_w(0).w_full()
          .child(div().min_w(0).truncate().text_size(14).font_medium().line_height("20px").text_color(t.foreground).child(m.role || "?"))
          .when(Boolean(m.agent), (el) => el.child(mono(div().min_w(0).truncate().text_size(12).line_height("18px")
            .text_color(t.dim).child(m.agent))))
          .when(Boolean(m.agent), (el) => el.child(div().flex_none().text_size(12).line_height("18px").text_color(t.dim).child("·")))
          .child(mono(div().flex_none().text_size(12).line_height("18px").text_color(t.dim)
            .child(m.machine || this.L("machine.local")))))
        .child(div().w_full().min_w(0).text_size(12).line_height("18px").text_color(m.reason && m.status !== "working" ? t.blocked : t.dim)
          .truncate().child(second || this.L("detail.untitled"))))
      .child(h_flex().flex_none().gap(4).items_center()
        .child(div().flex_none().text_size(14).line_height("20px").text_color(tone).child(status))
        .when(Boolean(age), (el) => el.child(mono(div().flex_none().text_size(12).line_height("18px")
          .text_color(t.dim).child(age)))))
      .child(h_flex().flex_none().gap(0).items_center()
        .when(hasTerminal, (el) => el.child(this.textButton(t, `${baseId}-message`, this.L("detail.message"),
          (_e, ecx) => this.openComposer(m, project, ecx))))
        .when(hasTerminal, (el) => el.child(this.textButton(t, `${baseId}-open`, this.L("detail.terminal"),
          (_e, ecx) => this.openTerminal(m, ecx))))
        .child(this.textButton(t, `${baseId}-change`, this.L("v2.agents.change"),
          (_e, ecx) => this.openReplaceMember(project, m, ecx)))
        .child(this.textButton(t, `${baseId}-remove`, this.L("detail.remove"),
          (_e, ecx) => this.openRemoveMember(project, m, ecx))));
  },

  textButton(t, id, label, onClick) {
    return h_flex().id(id).h(26).px(6).flex_none().rounded(6).items_center().cursor_pointer()
      .text_size(12.5).text_color(t.dim)
      .hover((s) => s.text_color(t.foreground).bg(t.hover))
      .on_mouse_down("left", (_e, ecx) => ecx.stop_propagation())
      .on_click((e, ecx) => { ecx.stop_propagation(); if (onClick) onClick(e, ecx); })
      .child(label);
  },

  ledgerRow(ev, idx, t) {
    const meta = eventMeta(ev, this.locale);
    const id = eventId(ev);
    return h_flex().id(uniqueDomId("pc-ledger-row", `${ev?.id || ""}:${ev?.ts || ""}:${idx}`))
      .w_full().min_h(44).flex_none().gap(12).items_start().px(LAYOUT.rowX).py(11)
      .border_b_1().border_color(t.border)
      .child(mono(div().w(72).flex_none().pt(1).text_size(10.5).line_height("16px").text_color(t.dim).child(formatStamp(ev?.ts))))
      .child(div().flex_none().size(5).rounded(99).bg(t.dim).mt(6))
      .child(mono(div().w(56).flex_none().pt(1).text_size(10).font_medium().line_height("15px").text_color(t.dim).child(meta.label)))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().w_full().min_w(0).text_size(12.5).line_height("19px").text_color(t.foreground).child(meta.text || this.L("detail.noDescription")))
        .when(Boolean(id), (el) => el.child(mono(div().min_w(0).truncate().text_size(11).line_height("16px").text_color(t.dim).child(id)))));
  },
  composeBlocks(t, cx) {
    const comp = this.composer;
    if (!comp) return [];
    const blocks = [];
    const stTone = comp.status === "blocked" || comp.status === "error" ? t.blocked : t.dim;
    const backLabel = this.composeStep === "confirm" ? this.L("compose.backEdit") : this.L("compose.backProject");
    blocks.push(h_flex().id("pc-compose-back").px(LAYOUT.rowX).gap(4).items_center().cursor_pointer()
      .hover((s) => s.opacity(0.8)).on_click((_e, ecx) => {
        if (this.composeStep === "confirm") {
          this.composeStep = "edit";
          this.composeError = null;
          ecx.notify();
        } else {
          this.cancelCompose(ecx);
        }
      })
      .child(div().text_size(12).line_height("18px").text_color(t.dim).child("←"))
      .child(div().text_size(12).line_height("18px").text_color(t.dim).child(backLabel)));

    blocks.push(div().w_full().min_w(0).px(LAYOUT.rowX).text_size(40).font_weight(600).line_height("46px")
      .child(this.L("compose.title", { project: comp.project, role: comp.role })));
    blocks.push(h_flex().gap(6).items_center().w_full().min_w(0).px(LAYOUT.rowX).tooltip(comp.address)
      .child(mono(div().min_w(0).truncate().text_size(12).line_height("18px").text_color(t.dim)
        .child(comp.agent || "agent")))
      .child(div().flex_none().text_size(12).line_height("18px").text_color(t.dim).child("·"))
      .child(div().min_w(0).truncate().text_size(12).line_height("18px").text_color(stTone)
        .child(statusText(comp.status, this.locale))));

    if (comp.status === "blocked" || comp.status === "error") {
      const word = this.L(comp.status === "error" ? "status.errorLower" : "status.blockedLower");
      blocks.push(h_flex().w_full().rounded(6).bg(t.raised).px(12).py(8).gap(8).items_center()
        .child(div().w(2).h(20).flex_none().rounded(1).bg(t.blocked))
        .child(div().flex_1().min_w(0).text_size(14).line_height("20px").text_color(t.blocked)
          .child(this.L("compose.blocked", { status: word }))));
    }

    if (this.composeStep !== "confirm") {
      blocks.push(div().w_full().min_w(0).px(LAYOUT.rowX).pt(8).text_size(14).line_height("20px").text_color(t.dim)
        .child(this.L("compose.info")));
      blocks.push(h_flex().w_full().pt(4).items_center().child(
        Textarea.new(this.messageInput).w_full().min_w(0).h(160).rounded(9).border_1().border_color(t.border)
          .bg(t.raised).p(10).text_size(14).line_height("20px").text_color(t.foreground)));
      if (this.composeError) {
        blocks.push(div().w_full().min_w(0).px(LAYOUT.rowX).text_size(12).line_height("18px").text_color(t.blocked).child(this.composeError));
      }
      blocks.push(h_flex().pl(LAYOUT.rowX).pt(4).gap(4).items_center()
        .child(this.actionButton(t, "pc-compose-review", this.L("compose.review"),
          (_e, ecx) => this.reviewCompose(ecx), { primary: true }))
        .child(this.actionButton(t, "pc-compose-cancel", this.L("compose.cancel"),
          (_e, ecx) => this.cancelCompose(ecx))));
    } else {
      blocks.push(v_flex().id("pc-compose-confirm").w_full().rounded(LAYOUT.cardRadius).bg(t.surface)
        .px(LAYOUT.cardPadX).py(12).gap(8)
        .child(div().w_full().min_w(0).text_size(12).line_height("18px").text_color(t.dim).tooltip(comp.address)
          .child(this.L("compose.confirmTitle", { project: comp.project, role: comp.role })))
        .child(this.multilineText(this.messageText.trim(), t))
        .when(Boolean(this.composeError), (el) => el.child(div().w_full().min_w(0).text_size(12).line_height("18px").text_color(t.blocked)
          .child(this.L("compose.sendFailed", { error: this.composeError })))));
      blocks.push(h_flex().pl(LAYOUT.rowX).pt(4).gap(4).items_center()
        .child(this.actionButton(t, "pc-compose-send", this.sending ? this.L("compose.sending") : this.L("compose.send"),
          (_e, ecx) => this.sendCompose(ecx), { primary: true, disabled: this.sending })));
    }

    return blocks;
  },
};
