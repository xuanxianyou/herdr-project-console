// Project Console actions: mctl writes, form drafts and navigation after a mutation.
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

export const actionMethods = {
  resetNewProjectFields() {
    this.newProjectName = "";
    this.newProjectSlug = "";
    this.newProjectGoal = "";
    this.newProjectStage = "";
    this.newProjectStartedAt = todayDate();
    this.newProjectDueAt = "";
    this.projNameInput.set_value("");
    this.projSlugInput.set_value("");
    this.projGoalInput.set_value("");
    this.projStageInput.set_value("");
    this.projStartInput.set_value(this.newProjectStartedAt);
    this.projDueInput.set_value("");
  },

  openNewProject(cx) {
    this.view = "newProject";
    this.slug = null;
    this.detail = null;
    this.detailSlug = null;
    this.detailError = null;
    this.detailLoading = false;
    this.item = null;
    this.composer = null;
    this.recorded = null;
    this.copied = false;
    this.creatingProject = false;
    this.newProjectError = null;
    this.resetNewProjectFields();
    cx.notify();
  },

  cancelNewProject(cx) {
    this.go("overview", cx);
  },

  submitNewProject(cx) {
    if (this.creatingProject) return;
    const name = this.newProjectName.trim();
    const slug = this.newProjectSlug.trim();
    const goal = this.newProjectGoal.trim();
    const startedAt = this.newProjectStartedAt.trim();
    const dueAt = this.newProjectDueAt.trim();
    const args = ["proj", "new", "--name", name, "--json"];
    if (slug) args.push("--slug", slug);
    if (goal) args.push("--goal", goal);
    if (startedAt) args.push("--started-at", startedAt);
    if (dueAt) args.push("--due-at", dueAt);
    this.creatingProject = true;
    this.newProjectError = null;
    cx.notify();
    cx.spawn(async (acx) => {
      try {
        const r = await this.mctl(args);
        if (!r || r.code !== 0) {
          throw new Error(((r && (r.stderr || r.stdout)) || "mctl proj new failed").trim());
        }
        let parsed = null;
        try { parsed = JSON.parse(r.stdout); } catch { /* handled below */ }
        const newSlug = parsed && typeof parsed.slug === "string" ? parsed.slug : "";
        if (!newSlug) throw new Error(this.L("error.badData"));
        await this.refreshList();
        if (!this.data) this.data = { projects: [], inbox: [], unassigned: [] };
        if (!Array.isArray(this.data.projects)) this.data.projects = [];
        if (!this.data.projects.some((p) => p.slug === newSlug)) {
          this.data.projects.push({
            slug: newSlug, name, state: "⚪", label: "", summary: "", pending: 0, members: [], items: [],
          });
        }
        this.creatingProject = false;
        this.openProject(newSlug, acx);
      } catch (e) {
        this.creatingProject = false;
        this.newProjectError = errorText(e);
      }
      acx.notify();
    });
  },

  openEditProject(project, cx) {
    const p = project || (this.data?.projects || []).find((x) => x.slug === this.slug);
    if (!p?.slug) return;
    this.view = "editProject";
    this.slug = p.slug;
    this.editName = p.name || "";
    this.editGoal = this.locField(p, "goal") || "";
    this.editStartedAt = p.startedAt || "";
    this.editDueAt = p.dueAt || "";
    this.editNameInput.set_value(this.editName);
    this.editGoalInput.set_value(this.editGoal);
    this.editStartInput.set_value(this.editStartedAt);
    this.editDueInput.set_value(this.editDueAt);
    this.editingProject = false;
    this.editError = null;
    this.statusMenuOpen = false;
    this.stageDraft = null;
    this.taskDraft = null;
    cx.notify();
  },

  submitEditProject(cx) {
    if (this.editingProject || !this.slug) return;
    const slug = this.slug;
    const args = ["proj", "update", slug,
      "--name", this.editName.trim(), "--goal", this.editGoal.trim(),
      "--started-at", this.editStartedAt.trim(), "--due-at", this.editDueAt.trim()];
    this.editingProject = true;
    this.editError = null;
    cx.notify();
    cx.spawn(async (acx) => {
      try {
        const r = await this.mctl(args);
        if (!r || r.code !== 0) throw new Error(((r && (r.stderr || r.stdout)) || "mctl proj update failed").trim());
        this.editingProject = false;
        this.editError = null;
        await this.refreshList();
        this.view = "project";
        this.slug = slug;
        this.loadDetail(slug, acx);
      } catch (e) {
        this.editingProject = false;
        this.editError = errorText(e);
      }
      acx.notify();
    });
  },

  cancelEditProject(cx) {
    if (this.slug) this.openProject(this.slug, cx);
    else this.go("overview", cx);
  },

  openNewWaiting(cx) {
    if (!this.slug) return;
    this.view = "newWaiting";
    this.waitingKind = "decision";
    this.waitingSummaryText = "";
    this.waitingDetailText = "";
    this.waitingOptionsText = "";
    this.waitingSummaryInput.set_value("");
    this.waitingDetailInput.set_value("");
    this.waitingOptionsInput.set_value("");
    this.waitingError = null;
    this.waitingSaving = false;
    this.waitingAdded = false;
    this.statusMenuOpen = false;
    cx.notify();
  },

  cancelNewWaiting(cx) {
    if (this.slug) {
      this.view = "project";
      this.loadDetail(this.slug, cx);
      cx.notify();
    } else this.go("overview", cx);
  },

  submitWaiting(cx) {
    if (this.waitingSaving || !this.slug) return;
    const summary = this.waitingSummaryText.trim();
    if (!summary) {
      this.waitingError = this.L("v2.waiting.titleRequired");
      cx.notify();
      return;
    }
    const slug = this.slug;
    const args = ["ask", slug, summary, "--kind", this.waitingKind];
    const detail = this.waitingDetailText.trim();
    if (detail) args.push("--detail", detail);
    if (this.waitingKind === "decision") {
      const options = this.waitingOptionsText.split(/[\n,]/).map((x) => x.trim()).filter(Boolean);
      if (options.length > 0) args.push("--options", options.join(", "));
    }
    this.waitingSaving = true;
    this.waitingError = null;
    cx.notify();
    cx.spawn(async (acx) => {
      try {
        const r = await this.mctl(args);
        if (!r || r.code !== 0) throw new Error(((r && (r.stderr || r.stdout)) || "mctl ask failed").trim());
        this.waitingSaving = false;
        this.waitingError = null;
        this.waitingAdded = true;
        this.view = "project";
        this.projectTab = "overview";
        await this.refreshList();
        this.loadDetail(slug, acx);
      } catch (e) {
        this.waitingSaving = false;
        this.waitingError = errorText(e);
      }
      acx.notify();
    });
  },

  openStageForm(mode, stage, cx) {
    this.stageDraft = { mode: mode === "edit" ? "edit" : "new", id: stage?.id || null };
    this.stageNameText = stage?.name || "";
    this.stageSummaryText = stage?.summary || "";
    this.stageError = null;
    this.stageSaving = false;
    this.stageNameInput.set_value(this.stageNameText);
    this.stageSummaryInput.set_value(this.stageSummaryText);
    this.taskDraft = null;
    this.statusMenuOpen = false;
    cx.notify();
  },

  cancelStageForm(cx) {
    this.stageDraft = null;
    this.stageError = null;
    this.stageSaving = false;
    cx.notify();
  },

  submitStage(cx) {
    if (!this.stageDraft || this.stageSaving || !this.slug) return;
    const name = this.stageNameText.trim();
    if (!name) {
      this.stageError = this.L("v2.error.stageRequired");
      cx.notify();
      return;
    }
    const slug = this.slug;
    const wasEdit = this.stageDraft.mode === "edit";
    const args = this.stageDraft.mode === "edit"
      ? ["proj", "update-stage", slug, this.stageDraft.id, "--name", name, "--summary", this.stageSummaryText.trim()]
      : ["proj", "add-stage", slug, "--name", name, "--summary", this.stageSummaryText.trim()];
    this.stageSaving = true;
    this.stageError = null;
    cx.notify();
    cx.spawn(async (acx) => {
      try {
        const r = await this.mctl(args);
        if (!r || r.code !== 0) throw new Error(((r && (r.stderr || r.stdout)) || "mctl stage failed").trim());
        this.stageSaving = false;
        this.stageError = null;
        this.stageDraft = null;
        await this.refreshList();
        this.loadDetail(slug, acx);
      } catch (e) {
        this.stageSaving = false;
        this.stageError = errorText(e);
      }
      acx.notify();
    });
  },

  advanceStage(cx) {
    if (this.stageSaving || !this.slug) return;
    const slug = this.slug;
    this.stageSaving = true;
    this.stageError = null;
    cx.notify();
    cx.spawn(async (acx) => {
      try {
        const r = await this.mctl(["proj", "advance-stage", slug]);
        if (!r || r.code !== 0) throw new Error(((r && (r.stderr || r.stdout)) || "mctl advance-stage failed").trim());
        this.stageSaving = false;
        this.stageError = null;
        await this.refreshList();
        this.loadDetail(slug, acx);
      } catch (e) {
        this.stageSaving = false;
        this.stageError = errorText(e);
      }
      acx.notify();
    });
  },

  reopenStage(stageId, cx) {
    if (this.stageSaving || !this.slug || !stageId) return;
    const slug = this.slug;
    this.stageSaving = true;
    this.stageError = null;
    cx.notify();
    cx.spawn(async (acx) => {
      try {
        const r = await this.mctl(["proj", "reopen-stage", slug, stageId]);
        if (!r || r.code !== 0) throw new Error(((r && (r.stderr || r.stdout)) || "mctl reopen-stage failed").trim());
        this.stageSaving = false;
        this.stageError = null;
        await this.refreshList();
        this.loadDetail(slug, acx);
      } catch (e) {
        this.stageSaving = false;
        this.stageError = errorText(e);
      }
      acx.notify();
    });
  },

  openTaskForm(mode, task, stageId, cx) {
    const stages = this.detail?.pipeline || [];
    const fallback = stages.find((s) => s.state === "current") || stages.find((s) => s.state !== "done") || stages[0];
    this.taskDraft = { mode: mode === "edit" ? "edit" : "new", id: task?.id || null };
    this.taskTitleText = task?.title || "";
    this.taskStageId = task?.stageId || stageId || fallback?.id || "";
    this.taskRole = task?.role || "";
    this.taskError = null;
    this.taskSaving = false;
    this.taskTitleInput.set_value(this.taskTitleText);
    this.stageDraft = null;
    this.statusMenuOpen = false;
    cx.notify();
  },

  cancelTaskForm(cx) {
    this.taskDraft = null;
    this.taskError = null;
    this.taskSaving = false;
    cx.notify();
  },

  submitTask(cx) {
    if (!this.taskDraft || this.taskSaving || !this.slug) return;
    const title = this.taskTitleText.trim();
    if (!title) {
      this.taskError = this.L("v2.tasks.titleRequired");
      cx.notify();
      return;
    }
    if (!this.taskStageId) {
      this.taskError = this.L("v2.pipeline.noStages");
      cx.notify();
      return;
    }
    const slug = this.slug;
    const editing = this.taskDraft.mode === "edit";
    const args = editing
      ? ["proj", "update-task", slug, this.taskDraft.id, "--title", title, "--stage-id", this.taskStageId, "--role", this.taskRole || ""]
      : ["proj", "add-task", slug, "--stage-id", this.taskStageId, "--title", title, "--role", this.taskRole || ""];
    this.taskSaving = true;
    this.taskError = null;
    cx.notify();
    cx.spawn(async (acx) => {
      try {
        const r = await this.mctl(args);
        if (!r || r.code !== 0) throw new Error(((r && (r.stderr || r.stdout)) || "mctl task failed").trim());
        this.taskSaving = false;
        this.taskError = null;
        this.taskDraft = null;
        await this.refreshList();
        this.loadDetail(slug, acx);
      } catch (e) {
        this.taskSaving = false;
        this.taskError = errorText(e);
      }
      acx.notify();
    });
  },

  toggleTask(task, cx) {
    if (!task?.id || this.taskSaving || !this.slug) return;
    const slug = this.slug;
    const next = task.state === "done" ? "todo" : "done";
    this.taskSaving = true;
    this.taskError = null;
    cx.notify();
    cx.spawn(async (acx) => {
      try {
        const r = await this.mctl(["proj", "set-task-state", slug, task.id, "--state", next]);
        if (!r || r.code !== 0) throw new Error(((r && (r.stderr || r.stdout)) || "mctl set-task-state failed").trim());
        this.taskSaving = false;
        this.taskError = null;
        await this.refreshList();
        this.loadDetail(slug, acx);
      } catch (e) {
        this.taskSaving = false;
        this.taskError = errorText(e);
      }
      acx.notify();
    });
  },

  setLifecycle(value, cx) {
    if (!this.slug) return;
    const p = this.data?.projects?.find((x) => x.slug === this.slug);
    if (value === lifecycleOf(p)) {
      this.statusMenuOpen = false;
      cx.notify();
      return;
    }
    const slug = this.slug;
    this.statusMenuOpen = false;
    cx.notify();
    cx.spawn(async (acx) => {
      try {
        const r = await this.mctl(["proj", "update", slug, "--status", value]);
        if (!r || r.code !== 0) throw new Error(((r && (r.stderr || r.stdout)) || "mctl proj update failed").trim());
        await this.refreshList();
        this.loadDetail(slug, acx);
      } catch (e) {
        notify({ title: this.L("v2.notice.statusFailed"), body: errorText(e), level: "error" });
      }
      acx.notify();
    });
  },

  openReplaceMember(project, member, cx) {
    if (!project?.slug || !member?.role) return;
    this.view = "replaceMember";
    this.slug = project.slug;
    this.replaceTarget = {
      role: member.role, machine: member.machine || "local", space: member.space || "",
      tab: member.tab || "", address: member.address || "", agent: member.agent || "",
    };
    this.replaceCandidate = null;
    this.replacingMember = false;
    this.replaceError = null;
    this.item = null;
    this.composer = null;
    this.recorded = null;
    this.copied = false;
    cx.notify();
  },

  selectReplaceCandidate(u, cx) {
    if (!u || this.replacingMember) return;
    this.replaceCandidate = u;
    this.replaceError = null;
    cx.notify();
  },

  cancelReplaceMember(cx) {
    const slug = this.slug;
    this.replaceCandidate = null;
    this.replaceError = null;
    this.replacingMember = false;
    this.view = "project";
    this.projectTab = "agents";
    if (slug) this.loadDetail(slug, cx);
    cx.notify();
  },

  submitReplaceMember(cx) {
    const cand = this.replaceCandidate;
    const target = this.replaceTarget;
    if (this.replacingMember || !this.slug) return;
    if (!cand) {
      this.replaceError = this.L("v2.replace.pickFirst");
      cx.notify();
      return;
    }
    if (!target?.role) return;
    const slug = this.slug;
    this.replacingMember = true;
    this.replaceError = null;
    cx.notify();
    cx.spawn(async (acx) => {
      try {
        const r = await this.mctl(["proj", "replace-member", slug, "--role", target.role,
          "--machine", cand.machine || "local", "--space", cand.space || "", "--tab", cand.tab || ""]);
        if (!r || r.code !== 0) throw new Error(((r && (r.stderr || r.stdout)) || "mctl proj replace-member failed").trim());
        this.replacingMember = false;
        this.replaceError = null;
        this.replaceCandidate = null;
        this.replaceTarget = null;
        await this.refreshList();
        this.view = "project";
        this.projectTab = "agents";
        this.loadDetail(slug, acx);
      } catch (e) {
        this.replacingMember = false;
        this.replaceError = errorText(e);
      }
      acx.notify();
    });
  },

  replaceMemberBlocks(t, cx) {
    const p = this.data?.projects?.find((x) => x.slug === this.slug);
    const target = this.replaceTarget;
    if (!p || !target) return [];
    const candidates = Array.isArray(this.data.unassigned) ? this.data.unassigned : [];
    const blocks = [];
    blocks.push(this.backLink("pc-replace-back", this.L("compose.backProject"),
      (_e, ecx) => this.cancelReplaceMember(ecx), t));
    blocks.push(div().w_full().min_w(0).px(LAYOUT.rowX).text_size(40).font_weight(600).line_height("46px")
      .child(this.L("v2.replace.title", { role: target.role })));
    blocks.push(div().w_full().min_w(0).px(LAYOUT.rowX).pt(12).text_size(12).line_height("18px")
      .text_color(t.dim).child(this.L("v2.replace.choose")));
    if (candidates.length === 0) {
      blocks.push(v_flex().id("pc-replace-empty").w_full().px(LAYOUT.rowX).pt(8).gap(4)
        .child(div().text_size(14).font_medium().line_height("20px").text_color(t.dim).child(this.L("addMember.empty")))
        .child(div().text_size(12).line_height("18px").text_color(t.dim).child(this.L("addMember.emptyHint"))));
    } else {
      blocks.push(v_flex().id("pc-replace-candidates").w_full().gap(0).pt(4)
        .children(candidates.map((u) => this.replaceCandidateRow(t, u, cx))));
    }
    if (this.replaceError) {
      blocks.push(div().id("pc-replace-error").w_full().min_w(0).px(LAYOUT.rowX).text_size(12).line_height("18px")
        .text_color(t.blocked).child(this.replaceError));
    }
    blocks.push(h_flex().pl(LAYOUT.rowX).pt(16).gap(8).items_center().flex_wrap()
      .child(this.actionButton(t, "pc-replace-submit",
        this.replacingMember ? this.L("v2.replace.changing") : this.L("v2.replace.confirm"),
        (_e, ecx) => this.submitReplaceMember(ecx), { primary: true, disabled: this.replacingMember || !this.replaceCandidate }))
      .child(this.actionButton(t, "pc-replace-cancel", this.L("newProject.cancel"),
        (_e, ecx) => this.cancelReplaceMember(ecx))));
    return blocks;
  },

  replaceCandidateRow(t, u, cx) {
    const chosen = Boolean(this.replaceCandidate && this.replaceCandidate.address === u.address);
    const tone = toneColor(t, memberTone(u.status));
    const status = statusText(u.status, this.locale);
    const title = u.space && u.tab ? `${u.space} / ${u.tab}` : (u.where || u.address || this.L("unassigned.untitled"));
    return h_flex().id(uniqueDomId("pc-replace-candidate", `${u.address || u.tab || ""}`)).w_full().min_h(44).flex_none().rounded(9)
      .when(chosen, (el) => el.bg(t.selected))
      .when(!chosen, (el) => el.hover((s) => s.bg(t.hover)))
      .px(LAYOUT.rowX).py(8).gap(12).items_center().cursor_pointer()
      .on_click((_e, ecx) => this.selectReplaceCandidate(u, ecx))
      .child(v_flex().flex_1().min_w(0).gap(0)
        .child(div().w_full().min_w(0).text_size(16).font_weight(500).line_height("24px").text_color(t.foreground).truncate().child(title))
        .child(h_flex().w_full().min_w(0).gap(6).items_center()
          .child(mono(div().min_w(0).truncate().text_size(12).line_height("18px").text_color(t.dim).child(u.agent || "-")))
          .child(div().flex_none().text_size(12).line_height("18px").text_color(t.dim).child("·"))
          .child(mono(div().flex_none().text_size(12).line_height("18px").text_color(t.dim)
            .child(shortMachine(u.machine, this.locale))))
          .child(div().flex_none().text_size(12).line_height("18px").text_color(t.dim).child("·"))
          .child(div().flex_none().text_size(12).line_height("18px").text_color(tone).child(status))))
      .when(chosen, (el) => el.child(div().flex_none().text_size(15).text_color(t.foreground).child("✓")));
  },

  openAddMember(project, cx) {
    if (!project?.slug) return;
    this.view = "addMember";
    this.slug = project.slug;
    this.addMemberSelected = null;
    this.addMemberRole = "";
    this.addQuery = "";
    if (this.memberRoleInput) this.memberRoleInput.set_value("");
    if (this.addSearchInput) this.addSearchInput.set_value("");
    this.addingMember = false;
    this.addMemberError = null;
    this.item = null;
    this.composer = null;
    this.recorded = null;
    this.copied = false;
    cx.notify();
  },

  selectCandidate(u, cx) {
    if (!u || this.addingMember) return;
    const same = Boolean(this.addMemberSelected && this.addMemberSelected.address === u.address);
    this.addMemberSelected = u;
    if (!same) {
      const role = u.tab || u.space || "";
      this.addMemberRole = role;
      this.memberRoleInput.set_value(role);
      this.addMemberError = null;
    }
    cx.notify();
  },

  submitAddMember(cx) {
    if (this.addingMember) return;
    const cand = this.addMemberSelected;
    const role = this.addMemberRole.trim();
    if (!cand) {
      this.addMemberError = this.L("addMember.pickFirst");
      cx.notify();
      return;
    }
    if (!role) {
      this.addMemberError = this.L("addMember.needRole");
      cx.notify();
      return;
    }
    const slug = this.slug;
    if (!slug) return;
    const args = ["proj", "add-member", slug, "--role", role,
      "--machine", cand.machine || "local", "--space", cand.space || "", "--tab", cand.tab || ""];
    this.addingMember = true;
    this.addMemberError = null;
    cx.notify();
    cx.spawn(async (acx) => {
      try {
        const r = await this.mctl(args);
        if (!r || r.code !== 0) {
          throw new Error(((r && (r.stderr || r.stdout)) || "mctl proj add-member failed").trim());
        }
        this.addingMember = false;
        this.addMemberError = null;
        this.addMemberSelected = null;
        this.addMemberRole = "";
        this.memberRoleInput.set_value("");
        await this.refreshList();
        this.openProject(slug, acx, "agents");
      } catch (e) {
        this.addingMember = false;
        this.addMemberError = errorText(e);
      }
      acx.notify();
    });
  },

  openRemoveMember(project, m, cx) {
    if (!project?.slug || !m) return;
    this.view = "removeMember";
    this.slug = project.slug;
    this.removeTarget = {
      role: m.role || "", machine: m.machine || "local", space: m.space || "",
      tab: m.tab || "", address: m.address || "", agent: m.agent || "", status: m.status || "",
    };
    this.removing = false;
    this.removeError = null;
    this.item = null;
    this.composer = null;
    this.recorded = null;
    this.copied = false;
    cx.notify();
  },

  submitRemoveMember(cx) {
    if (this.removing) return;
    const target = this.removeTarget;
    if (!target || !this.slug) return;
    const role = String(target.role || "").trim();
    if (!role) return;
    const slug = this.slug;
    this.removing = true;
    this.removeError = null;
    cx.notify();
    cx.spawn(async (acx) => {
      try {
        const r = await this.mctl(["proj", "remove-member", slug, "--role", role]);
        if (!r || r.code !== 0) {
          throw new Error(((r && (r.stderr || r.stdout)) || "mctl proj remove-member failed").trim());
        }
        this.removing = false;
        this.removeError = null;
        this.removeTarget = null;
        await this.refreshList();
        this.openProject(slug, acx, "agents");
      } catch (e) {
        this.removing = false;
        this.removeError = errorText(e);
      }
      acx.notify();
    });
  },

  reviewCompose(cx) {
    const text = this.messageText.trim();
    if (!text) {
      this.composeError = this.L("error.emptyMessage");
      cx.notify();
      return;
    }
    if (text.length > 12000) {
      this.composeError = this.L("error.tooLong");
      cx.notify();
      return;
    }
    this.messageText = text;
    this.composeStep = "confirm";
    this.composeError = null;
    cx.notify();
  },

  sendCompose(cx) {
    const comp = this.composer;
    if (!comp || this.sending) return;
    const text = this.messageText.trim();
    if (!text) {
      this.composeError = this.L("error.emptyNotSent");
      this.composeStep = "edit";
      cx.notify();
      return;
    }
    this.sending = true;
    this.composeError = null;
    cx.notify();
    cx.spawn(async (acx) => {
      try {
        const r = await this.mctl(["send", `${comp.slug}/${comp.role}`, text], 30000);
        if (!r || r.code !== 0) {
          throw new Error(((r && (r.stderr || r.stdout)) || "mctl send failed").trim());
        }
        this.sending = false;
        this.composer = null;
        this.composeStep = "edit";
        this.composeError = null;
        this.messageText = "";
        this.messageInput.set_value("");
        this.view = "project";
        this.slug = comp.slug;
        this.loadDetail(comp.slug, acx);
        this.refreshSoon(acx, 200);
      } catch (e) {
        this.sending = false;
        this.composeError = errorText(e);
      }
      acx.notify();
    });
  },

  openTerminal(member, cx) {
    if (!member?.address) {
      notify({ title: this.L("v2.notice.terminalUnavailable"), body: this.L("notice.noTerminal"), level: "warning" });
      return;
    }
    const live = liveAgents().find((a) => a.address === member.address);
    let spaceId = live?.space;
    let tabId = live?.tab;
    if (!spaceId || !tabId) {
      const machine = localMachine(member.machine);
      const space = spaces().find((s) => (s.machine ?? null) === machine && s.name === member.space);
      spaceId = space?.id;
      tabId = space?.tabs?.find((tab) => tab.name === member.tab)?.id;
    }
    if (!spaceId || !tabId) {
      notify({ title: this.L("v2.notice.terminalUnavailable"),
        body: this.L("notice.terminalNotFound", { role: member.role || member.address }), level: "warning" });
      return;
    }
    run("space.select", { id: spaceId });
    run("tab.select", { id: tabId });
  },
};
