// Project Console workspace renderers: overview, pipeline, tasks, agents and activity.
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

export const projectViewMethods = {
  projectOverviewBlocks(t, d, cx) {
    const blocks = [this.overviewTimeline(t, d, cx), ...this.overviewPipeline(t, d, cx)];
    const items = Array.isArray(d.items) ? d.items : [];
    if (items.length > 0) {
      blocks.push(v_flex().id("pc-overview-waiting").w_full().min_w(0).gap(0).pt(32)
        .child(h_flex().w_full().min_w(0).px(LAYOUT.rowX).pb(11).gap(8).items_center().border_b_1().border_color(t.border)
          .child(this.sectionHeading(t, this.L("v2.overview.waitingTitle"), items.length))
          .child(div().flex_1())
          .child(this.textButton(t, "pc-overview-open-inbox", `${this.L("v2.overview.openInbox")} →`,
            (_e, ecx) => this.go("inbox", ecx))))
        .children(items.map((it, idx) => this.inboxRow(it, idx, t, cx, { inProject: true }))));
    }
    return blocks;
  },

  stageFormBlocks(t, cx) {
    const editing = this.stageDraft?.mode === "edit";
    const blocks = [];
    blocks.push(v_flex().id("pc-stage-form").w_full().min_w(0).px(LAYOUT.rowX).pt(16).gap(8)
      .child(mono(div().text_size(10.5).font_weight(500).line_height("15px").text_color(t.dim)
        .child(this.L(editing ? "v2.pipeline.eyebrow" : "v2.pipeline.newOrder"))))
      .child(div().text_size(18).font_weight(600).line_height("24px").text_color(t.foreground)
        .child(this.L(editing ? "v2.pipeline.edit" : "v2.pipeline.new")))
      .child(div().w_full().min_w(0).max_w(760).text_size(13).line_height("20px").text_color(t.dim)
        .child(this.L(editing ? "v2.pipeline.editHint" : "v2.pipeline.newHint")))
      .child(v_flex().w_full().gap(6)
        .child(this.fieldLabel(t, this.L("v2.pipeline.stageName")))
        .child(this.inputField(t, this.stageNameInput)))
      .child(v_flex().w_full().gap(6)
        .child(this.fieldLabel(t, this.L("v2.pipeline.summaryPrompt")))
        .child(this.inputField(t, this.stageSummaryInput))));
    if (this.stageError) {
      blocks.push(div().id("pc-stage-error").w_full().min_w(0).px(LAYOUT.rowX).text_size(12).line_height("18px").text_color(t.blocked).child(this.stageError));
    }
    blocks.push(h_flex().pl(LAYOUT.rowX).pt(8).gap(8).items_center()
      .child(this.actionButton(t, "pc-stage-save", this.L("v2.pipeline.save"), (_e, ecx) => this.submitStage(ecx),
        { primary: true, disabled: this.stageSaving }))
      .child(this.actionButton(t, "pc-stage-cancel", this.L("newProject.cancel"), (_e, ecx) => this.cancelStageForm(ecx))));
    return blocks;
  },

  pipelineBlocks(t, d, cx) {
    const info = pipelineInfo(d);
    const blocks = [];
    blocks.push(h_flex().w_full().min_w(0).px(LAYOUT.rowX).pt(32).gap(8).items_center().flex_wrap()
      .child(this.sectionHeading(t, this.L("v2.pipeline.title"), `${info.done}/${info.total}`))
      .child(div().flex_1())
      .child(this.actionButton(t, "pc-stage-add", `＋ ${this.L("v2.pipeline.add")}`, (_e, ecx) => this.openStageForm("new", null, ecx)))
      .when(Boolean(info.current), (el) => el.child(this.actionButton(t, "pc-stage-complete", this.L("v2.pipeline.complete"),
        (_e, ecx) => this.advanceStage(ecx), { primary: true, disabled: this.stageSaving }))));
    blocks.push(div().w_full().min_w(0).px(LAYOUT.rowX).pt(6).text_size(12.5).line_height("19px").text_color(t.dim)
      .child(this.L("v2.pipeline.guide")));
    if (this.stageError) blocks.push(div().id("pc-stage-error").w_full().min_w(0).px(LAYOUT.rowX).text_size(12).line_height("18px").text_color(t.blocked).child(this.stageError));
    if (this.stageDraft) blocks.push(...this.stageFormBlocks(t, cx));
    if (!info.stages.length) {
      blocks.push(div().px(LAYOUT.rowX).pt(24).text_size(12.5).line_height("19px").text_color(t.dim).child(this.L("v2.pipeline.noStages")));
      return blocks;
    }
    const allTasks = Array.isArray(d.tasks) ? d.tasks : [];
    info.stages.forEach((stage, idx) => {
      const tasks = allTasks.filter((x) => x.stageId === stage.id);
      const stageDone = tasks.filter((x) => x.state === "done").length;
      const isCurrent = stage.state === "current";
      const isDone = stage.state === "done";
      const stateLabel = isDone ? this.L("v2.lifecycle.done")
        : isCurrent ? this.L("v2.pipeline.current") : this.L("v2.pipeline.upcoming");
      const stateTone = isDone ? t.done : isCurrent ? t.accent : t.dim;
      const marker = h_flex().flex_none().size(20).rounded(99).border_1()
        .border_color(isDone ? t.done + "47" : isCurrent ? t.accent + "5c" : t.border)
        .when(isDone, (el) => el.bg(t.done + "1a"))
        .when(isCurrent, (el) => el.bg(t.accent + "1f"))
        .items_center().justify_center()
        .child(isDone
          ? div().text_size(10).line_height("14px").text_color(t.done).child("✓")
          : mono(div().text_size(9.5).line_height("14px").text_color(isCurrent ? t.accent : t.dim).child(String(idx + 1).padStart(2, "0"))));
      const actions = h_flex().flex_none().gap(0).items_center()
        .when(!isDone, (el) => el.child(this.textButton(t, uniqueDomId("pc-stage-addtask", stage.id), this.L("v2.tasks.add"),
          (_e, ecx) => this.openTaskForm("new", null, stage.id, ecx))))
        .child(this.textButton(t, uniqueDomId("pc-stage-edit", stage.id), this.L("v2.pipeline.editAction"),
          (_e, ecx) => this.openStageForm("edit", stage, ecx)))
        .when(!isCurrent, (el) => el.child(this.textButton(t, uniqueDomId("pc-stage-reopen", stage.id),
          this.L(isDone ? "v2.pipeline.reopen" : "v2.pipeline.makeCurrent"),
          (_e, ecx) => this.reopenStage(stage.id, ecx))));
      const summary = this.locField(stage, "summary") || this.L("v2.pipeline.noDescription");
      const titleRow = h_flex().w_full().min_w(0).gap(9).items_center().flex_wrap()
        .child(div().min_w(0).truncate().text_size(15.5).font_weight(580).line_height("22px").text_color(t.foreground)
          .child(this.locField(stage, "name")))
        .child(mono(div().flex_none().text_size(10).font_medium().line_height("14px").text_color(stateTone).child(stateLabel.toUpperCase())))
        .child(div().flex_1())
        .child(actions);
      const ownerLine = stage.role
        ? h_flex().gap(8).items_center().pt(8)
          .child(mono(div().text_size(10).line_height("14px").text_color(t.dim).child(this.L("v2.pipeline.owner"))))
          .child(div().text_size(11.5).line_height("17px").text_color(t.dim).child(stage.role))
        : null;
      const taskLine = tasks.length > 0
        ? h_flex().gap(4).items_center().pt(8)
          .child(div().text_size(11.5).line_height("17px").text_color(t.dim).child(this.L("v2.tasks.title")))
          .child(mono(div().text_size(11.5).line_height("17px").text_color(t.dim).child(`${stageDone}/${tasks.length}`)))
        : null;
      const copy = v_flex().flex_1().min_w(0).gap(0)
        .child(titleRow)
        .child(div().w_full().min_w(0).pt(6).text_size(12.5).line_height("19px").text_color(t.dim).child(summary))
        .when(Boolean(ownerLine), (el) => el.child(ownerLine))
        .when(Boolean(taskLine), (el) => el.child(taskLine));
      const row = h_flex().id(uniqueDomId("pc-stage", stage.id)).w_full().min_w(0).px(LAYOUT.rowX).py(16).gap(16).items_start()
        .border_b_1().border_color(t.border)
        .when(isCurrent, (el) => el.rounded(10).bg(t.accent + "12"))
        .child(marker)
        .child(copy);
      blocks.push(row);
    });
    if (info.allDone) {
      blocks.push(h_flex().id("pc-stage-complete-block").w_full().min_w(0).px(LAYOUT.rowX).pt(18).gap(16).items_center()
        .child(div().text_size(14).font_weight(560).line_height("20px").text_color(t.foreground).child(this.L("v2.pipeline.allDone")))
        .child(div().flex_1())
        .when(lifecycleOf(d) !== "done", (el) => el.child(this.actionButton(t, "pc-stage-markdone",
          this.L("v2.pipeline.markDone"), (_e, ecx) => this.setLifecycle("done", ecx), { secondary: true, h: 32, px: 12 }))));
    }
    return blocks;
  },

  taskTitle(task) {
    return this.locField(task, "title");
  },

  taskFormBlocks(t, cx) {
    const editing = this.taskDraft?.mode === "edit";
    const stages = this.detail?.pipeline || [];
    const members = this.detail?.members || [];
    const blocks = [];
    const chip = (id, label, selected, onClick) => h_flex().id(id).h(28).flex_none().rounded(6).px(8).items_center().cursor_pointer()
      .when(selected, (el) => el.bg(t.selected).text_color(t.foreground))
      .when(!selected, (el) => el.text_color(t.dim).hover((s) => s.text_color(t.foreground).bg(t.hover)))
      .on_click((_e, ecx) => onClick(ecx)).child(label);
    blocks.push(v_flex().id("pc-task-form").w_full().min_w(0).px(LAYOUT.rowX).pt(16).gap(8)
      .child(mono(div().text_size(10.5).font_weight(500).line_height("15px").text_color(t.dim)
        .child(String(this.detail?.name || this.L("v2.tasks.title")).toUpperCase())))
      .child(div().text_size(18).font_weight(600).line_height("24px").text_color(t.foreground)
        .child(this.L(editing ? "v2.tasks.edit" : "v2.tasks.new")))
      .child(v_flex().w_full().gap(6)
        .child(this.fieldLabel(t, this.L("v2.tasks.titleLabel")))
        .child(this.inputField(t, this.taskTitleInput)))
      .child(v_flex().w_full().gap(6)
        .child(this.fieldLabel(t, this.L("v2.tasks.stageLabel")))
        .child(h_flex().w_full().gap(8).items_center().flex_wrap().children(stages.map((stage) =>
          chip(uniqueDomId("pc-task-stage", stage.id), this.locField(stage, "name"), this.taskStageId === stage.id, (ecx) => {
            this.taskStageId = stage.id; ecx.notify();
          })))))
      .child(v_flex().w_full().gap(6)
        .child(this.fieldLabel(t, this.L("v2.tasks.roleLabel")))
        .child(h_flex().w_full().gap(8).items_center().flex_wrap()
          .child(chip("pc-task-role-none", this.L("v2.tasks.noRole"), !this.taskRole, (ecx) => { this.taskRole = ""; ecx.notify(); }))
          .children(members.map((m) => chip(uniqueDomId("pc-task-role", m.role), m.role || "", this.taskRole === m.role, (ecx) => {
            this.taskRole = m.role || ""; ecx.notify();
          }))))));
    if (this.taskError) blocks.push(div().id("pc-task-error").w_full().min_w(0).px(LAYOUT.rowX).text_size(12).line_height("18px").text_color(t.blocked).child(this.taskError));
    blocks.push(h_flex().pl(LAYOUT.rowX).pt(8).gap(8).items_center()
      .child(this.actionButton(t, "pc-task-save", this.L("v2.tasks.save"), (_e, ecx) => this.submitTask(ecx),
        { primary: true, disabled: this.taskSaving }))
      .child(this.actionButton(t, "pc-task-cancel", this.L("newProject.cancel"), (_e, ecx) => this.cancelTaskForm(ecx))));
    return blocks;
  },

  tasksBlocks(t, d, cx) {
    const stages = Array.isArray(d.pipeline) ? d.pipeline : [];
    const tasks = Array.isArray(d.tasks) ? d.tasks : [];
    const ti = taskInfo(d);
    const blocks = [];
    blocks.push(h_flex().w_full().min_w(0).px(LAYOUT.rowX).pt(32).gap(8).items_center()
      .child(this.sectionHeading(t, this.L("v2.tasks.title"), `${ti.done}/${ti.total}`))
      .child(div().flex_1())
      .child(this.actionButton(t, "pc-task-add", `＋ ${this.L("v2.tasks.add")}`, (_e, ecx) => this.openTaskForm("new", null, null, ecx),
        { secondary: true, h: 32, px: 12 })));
    blocks.push(div().w_full().min_w(0).px(LAYOUT.rowX).pt(6).text_size(12.5).line_height("19px").text_color(t.dim)
      .child(this.L("v2.tasks.subtitle")));
    if (this.taskError) blocks.push(div().id("pc-task-error").w_full().min_w(0).px(LAYOUT.rowX).text_size(12).line_height("18px").text_color(t.blocked).child(this.taskError));
    if (this.taskDraft) blocks.push(...this.taskFormBlocks(t, cx));
    if (tasks.length === 0) {
      blocks.push(div().px(LAYOUT.rowX).pt(14).text_size(12.5).line_height("19px").text_color(t.dim).child(this.L("v2.tasks.empty")));
      return blocks;
    }
    stages.forEach((stage) => {
      const group = tasks.filter((x) => x.stageId === stage.id);
      if (!group.length) return;
      const done = group.filter((x) => x.state === "done").length;
      const stateLabel = stage.state === "done" ? this.L("v2.lifecycle.done")
        : stage.state === "current" ? this.L("v2.pipeline.current") : this.L("v2.pipeline.upcoming");
      const stateTone = stage.state === "done" ? t.done : stage.state === "current" ? t.accent : t.dim;
      const locked = stage.state === "done";
      blocks.push(v_flex().id(uniqueDomId("pc-task-group", stage.id)).w_full().min_w(0).pt(24).gap(0)
        .child(h_flex().w_full().min_w(0).px(LAYOUT.rowX).pb(9).gap(16).items_center().border_b_1().border_color(t.border)
          .child(h_flex().gap(9).items_center().flex_1().min_w(0)
            .child(div().min_w(0).truncate().text_size(15.5).font_weight(580).line_height("22px").text_color(t.foreground)
              .child(this.locField(stage, "name")))
            .child(this.sectionCount(t, `${done}/${group.length}`)))
          .child(mono(div().flex_none().text_size(10).font_medium().line_height("14px").text_color(stateTone).child(stateLabel.toUpperCase()))))
        .child(v_flex().w_full().gap(0).children(group.map((task) => {
          const doneTask = task.state === "done";
          const toggle = h_flex().id(uniqueDomId("pc-task-toggle", task.id)).flex_none().size(18).rounded(5).justify_center().items_center()
            .border_1().border_color(doneTask ? t.done + "4d" : t.border)
            .when(doneTask, (el) => el.bg(t.done + "1a"))
            .when(locked, (el) => el.opacity(0.72))
            .when(!locked, (el) => el.cursor_pointer().on_click((_e, ecx) => { ecx.stop_propagation(); this.toggleTask(task, ecx); }))
            .when(doneTask, (el) => el.child(div().text_size(11).line_height("16px").text_color(t.done).child("✓")));
          return h_flex().id(uniqueDomId("pc-task", task.id)).w_full().min_h(44).px(LAYOUT.rowX).py(11).gap(12).items_center()
            .border_b_1().border_color(t.border)
            .child(toggle)
            .child(div().flex_1().min_w(0).text_size(13).line_height("19px").text_color(doneTask ? t.dim : t.foreground)
              .when(doneTask, (el) => el.line_through()).child(this.taskTitle(task)))
            .child(div().flex_none().text_size(11.5).line_height("17px").text_color(t.dim).child(task.role || this.L("v2.tasks.noRole")))
            .child(this.textButton(t, uniqueDomId("pc-task-edit", task.id), this.L("v2.tasks.edit"),
              (_e, ecx) => this.openTaskForm("edit", task, task.stageId, ecx)));
        }))));
    });
    return blocks;
  },

  projectAgentsBlocks(t, d, cx) {
    const blocks = [];
    const members = Array.isArray(d.members) ? d.members : [];
    blocks.push(h_flex().w_full().min_w(0).px(LAYOUT.rowX).pt(32).gap(16).items_start()
      .child(v_flex().flex_1().min_w(0).gap(6)
        .child(this.sectionHeading(t, this.L("v2.tab.agents"), members.length))
        .child(div().w_full().min_w(0).max_w(690).text_size(12.5).line_height("19px").text_color(t.dim)
          .child(this.L("v2.agents.subtitle"))))
      .child(this.actionButton(t, "pc-add-role", this.L("detail.addRole"), (_e, ecx) => this.openAddMember(d, ecx),
        { secondary: true, h: 32, px: 12 })));
    if (!members.length) {
      blocks.push(h_flex().id("pc-agents-empty").w_full().min_w(0).px(LAYOUT.rowX).pt(14).pb(14).gap(24).items_center()
        .border_b_1().border_color(t.border)
        .child(div().flex_1().min_w(0).text_size(14).font_medium().line_height("20px").text_color(t.foreground)
          .child(this.L("v2.agents.emptyTitle")))
        .child(this.actionButton(t, "pc-add-role-empty", this.L("detail.addRole"), (_e, ecx) => this.openAddMember(d, ecx),
          { secondary: true, h: 32, px: 12 })));
    } else {
      const mode = this.viewportMode();
      if (mode === "wide" || mode === "medium") {
        const c = mode === "medium"
          ? { role: 120, agent: 150, status: 82, actions: 240, gap: 13 }
          : { role: 144, agent: 184, status: 92, actions: 260, gap: 18 };
        const head = (w, key) => mono(div().when(w > 0, (el) => el.w(w).flex_none())
          .when(w === 0, (el) => el.flex_1().min_w(0))
          .text_size(10.5).font_weight(500).line_height("15px").text_color(t.dim).whitespace_nowrap().child(this.L(key).toUpperCase()));
        blocks.push(h_flex().id("pc-agent-head").w_full().min_w(0).px(LAYOUT.rowX).pt(16).pb(9).gap(c.gap).items_center()
          .child(head(c.role, "v2.agents.colRole"))
          .child(head(c.agent, "v2.agents.colAgent"))
          .child(head(0, "v2.agents.colTask"))
          .child(head(c.status, "v2.agents.colStatus"))
          .child(h_flex().w(c.actions).flex_none()));
        blocks.push(v_flex().id("pc-members").w_full().gap(0)
          .children(members.map((m, idx) => this.memberTableRow(t, d, m, idx, cx, c))));
      } else {
        blocks.push(v_flex().id("pc-members").w_full().min_w(0).pt(12).gap(0)
          .children(members.map((m, idx) => this.memberCompactRow(t, d, m, idx, cx))));
      }
    }
    return blocks;
  },

  projectActivityBlocks(t, d, cx) {
    const ledger = Array.isArray(d.ledger) ? d.ledger : null;
    const blocks = [];
    blocks.push(h_flex().w_full().min_w(0).px(LAYOUT.rowX).pt(32).gap(8).items_center()
      .child(this.sectionHeading(t, this.L("v2.activity.title"), ledger ? ledger.length : null)));
    blocks.push(div().w_full().min_w(0).px(LAYOUT.rowX).pt(6).text_size(12.5).line_height("19px").text_color(t.dim)
      .child(this.L("v2.activity.subtitle")));
    if (!ledger && this.detailLoading) {
      blocks.push(div().px(LAYOUT.rowX).text_size(12).line_height("18px").text_color(t.dim).child(this.L("detail.loading")));
    } else if (!ledger || !ledger.length) {
      blocks.push(v_flex().id("pc-ledger-empty").w_full().gap(4).pt(14).px(LAYOUT.rowX)
        .child(div().text_size(12.5).line_height("19px").text_color(t.dim).child(this.L("v2.activity.empty")))
        .child(div().text_size(11.5).line_height("17px").text_color(t.dim).child(this.L("v2.activity.emptyHint"))));
    } else {
      blocks.push(v_flex().id("pc-ledger").w_full().gap(0).pt(6)
        .children(ledger.slice().reverse().map((ev, idx) => this.ledgerRow(ev, idx, t))));
    }
    return blocks;
  },

  projectBlocks(t, cx) {
    const p = this.data.projects?.find((x) => x.slug === this.slug);
    if (!p) return [];
    const d = this.detail && this.detail.slug === this.slug ? this.detail : null;
    const blocks = [];
    blocks.push(this.backLink("pc-project-back", this.L("nav.projects"), (_e, ecx) => this.go("overview", ecx), t));
    blocks.push(...this.projectHeaderBlocks(t, p, d, cx));
    if (!d) {
      if (this.detailError) {
        blocks.push(v_flex().id("pc-detail-error").w_full().px(LAYOUT.rowX).py(8).gap(8)
          .child(div().w_full().min_w(0).text_size(12).line_height("18px").text_color(t.blocked).child(this.L("detail.loadError", { error: this.detailError })))
          .child(this.actionButton(t, "pc-detail-retry", this.L("common.retry"), (_e, ecx) => this.loadDetail(this.slug, ecx))));
      } else {
        blocks.push(div().px(LAYOUT.rowX).text_size(12).line_height("18px").text_color(t.dim).child(this.L("detail.loading")));
      }
      return blocks;
    }
    blocks.push(this.projectTabBar(t, d, cx));
    if (this.projectTab === "pipeline") blocks.push(...this.pipelineBlocks(t, d, cx));
    else if (this.projectTab === "tasks") blocks.push(...this.tasksBlocks(t, d, cx));
    else if (this.projectTab === "agents") blocks.push(...this.projectAgentsBlocks(t, d, cx));
    else if (this.projectTab === "activity") blocks.push(...this.projectActivityBlocks(t, d, cx));
    else blocks.push(...this.projectOverviewBlocks(t, d, cx));
    return blocks;
  },
};
