// Mission Control's project console: a full Space view for "human → projects → agents".
//
// L0 项目: what needs you first, then the project list.
// L1 项目详情: goal, stage, pending cards, roles, current work and recent ledger.
// L2: a click on a role opens its real Herdr terminal. A direct message is a
// second, explicitly confirmed action; it never pretends to be a managed brief.
//
// Data stays in mctl (the same source as the command line). This mod is the
// reading and decision surface, not another state store.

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

import { actionMethods } from "./console-actions.js";
import { projectViewMethods } from "./console-project-views.js";
import { formViewMethods } from "./console-form-views.js";
import { DEFAULT_MCTL, ROUTE_KEY, SIDEBAR_REQUEST_KEY, CURRENT_PROJECT_KEY, POLL_MS, DETAIL_TIMEOUT_MS, MONO, mono, toneColor, lifecycleTone, errorText, localMachine, tiForStage } from "./console-shared.js";

export default class ProjectConsole extends View {
  init(_props, cx) {
    const passedRoute = props()?.route;
    const initial = passedRoute ? normalizeRoute(passedRoute) : this.loadRoute();
    this.view = initial.view;
    this.slug = initial.slug ?? null;
    if (initial.view === "project" && initial.slug) setShared(CURRENT_PROJECT_KEY, initial.slug);
    this.env = props()?.env ?? null;
    this.mctlPath = props()?.mctlPath || DEFAULT_MCTL;
    this.openItemHint = props()?.openItem ?? null;
    this.openComposeHint = props()?.openCompose ?? null;
    // Optional dev/QA deep-link prefill (props.note / choice with openItem;
    // props.message / composeStep with openCompose; newProject* / openAddMember /
    // removeRole). No production data path.
    const q = props() || {};
    this.qaNote = typeof q.note === "string" ? q.note : "";
    this.qaChoice = typeof q.choice === "string" ? q.choice : "";
    this.qaMessage = typeof q.message === "string" ? q.message : "";
    this.qaComposeStep = q.composeStep === "confirm" ? "confirm" : null;
    this.qaRecorded = q.recorded && typeof q.recorded === "object" ? q.recorded : null;
    this.qaBusy = Boolean(q.busy);
    this.qaNewSubmit = Boolean(q.newProjectSubmit);
    this.qaNewSubmitted = false;
    this.qaAddMemberHint = typeof q.openAddMember === "string" ? q.openAddMember : null;
    this.qaMemberAddress = typeof q.memberAddress === "string" ? q.memberAddress : null;
    this.qaMemberRole = typeof q.memberRole === "string" ? q.memberRole : "";
    this.qaMemberSubmit = Boolean(q.memberSubmit);
    this.qaRemoveRole = typeof q.removeRole === "string" ? q.removeRole : null;
    this.qaRemoveSubmit = Boolean(q.removeSubmit);

    // Project CRUD forms (state lives on the view; no new store or data source).
    this.newProjectName = typeof q.newProjectName === "string" ? q.newProjectName : "";
    this.newProjectSlug = typeof q.newProjectSlug === "string" ? q.newProjectSlug : "";
    this.newProjectGoal = typeof q.newProjectGoal === "string" ? q.newProjectGoal : "";
    this.newProjectStage = typeof q.newProjectStage === "string" ? q.newProjectStage : "";
    this.newProjectStartedAt = typeof q.newProjectStartedAt === "string" ? q.newProjectStartedAt : todayDate();
    this.newProjectDueAt = typeof q.newProjectDueAt === "string" ? q.newProjectDueAt : "";
    this.creatingProject = false;
    this.newProjectError = null;
    this.lifecycleFilter = "all";
    this.viewportWidth = 1440;
    this.projectTab = initial.tab || "overview";
    // Hidden QA overrides (screenshots only): open the status dropdown, or run one
    // lifecycle write against an isolated MCTL_ROOT to capture the post-action page.
    this.statusMenuOpen = q.statusMenuOpen === true;
    this.qaLifecycle = ["active", "paused", "done"].includes(q.qaSetLifecycle) ? q.qaSetLifecycle : null;
    this.stageDraft = null;
    this.taskDraft = null;
    this.waitingKind = "decision";
    this.waitingError = null;
    this.waitingSaving = false;
    this.waitingAdded = false;
    this.editName = "";
    this.editGoal = "";
    this.editStartedAt = "";
    this.editDueAt = "";
    this.editingProject = false;
    this.editError = null;
    this.stageError = null;
    this.stageSaving = false;
    this.taskError = null;
    this.taskSaving = false;
    this.stageNameText = "";
    this.stageSummaryText = "";
    this.taskTitleText = "";
    this.taskStageId = "";
    this.taskRole = "";
    this.waitingSummaryText = "";
    this.waitingDetailText = "";
    this.waitingOptionsText = "";
    this.addMemberSelected = null;
    this.addMemberRole = "";
    this.addingMember = false;
    this.addMemberError = null;
    this.addQuery = "";
    this.replaceTarget = null;
    this.replaceCandidate = null;
    this.replacingMember = false;
    this.replaceError = null;
    this.poolQuery = "";
    this.poolFilter = "all";
    this.removeTarget = null;
    this.removing = false;
    this.removeError = null;

    // Follow the system language: English by default (like Herdr itself), Chinese
    // only when the first preferred system language is zh. props.locale is an
    // invisible QA override ("en" / "zh").
    const forcedLocale = q.locale;
    this.localeForced = forcedLocale === "zh" || forcedLocale === "en";
    this.setLocale(this.localeForced ? forcedLocale : (detectLocale() ?? "en"));

    this.data = null;
    this.error = null;
    this.loading = false;
    this.busy = false;

    this.detail = null;
    this.detailSlug = null;
    this.detailError = null;
    this.detailLoading = false;
    this.detailSeq = 0;
    this.detailCache = new Map();

    this.item = null;
    this.itemKey = "";
    this.itemFrom = "inbox";
    this.returnSlug = null;
    this.itemPresent = true;
    this.pendingChoice = null;
    this.recording = false;
    this.recorded = null;
    this.recordError = null;
    this.noteText = "";

    this.composer = null;
    this.composeStep = "edit";
    this.composeError = null;
    this.sending = false;
    this.messageText = "";

    this.copied = false;

    if (!checking()) {
      this.reload(cx);
      cx.timer.every(POLL_MS, (timerCx) => {
        if (window()?.visible === false) return;
        this.reload(timerCx);
      });
      // macOS: read the first preferred language once (defaults read -g AppleLanguages).
      const platform = window()?.platform;
      if (!this.localeForced && (!platform || platform === "macos")) {
        cx.spawn(async (acx) => {
          try {
            const r = await exec("defaults", ["read", "-g", "AppleLanguages"], { timeout: 2000 });
            const loc = parseAppleLanguages(r?.stdout);
            if (loc && loc !== this.locale) {
              this.setLocale(loc);
              this.reload(acx);
              acx.notify();
            }
          } catch { /* keep the synchronous locale */ }
        });
      }
    }
  }

  setLocale(locale) {
    this.locale = locale === "zh" ? "zh" : "en";
    this.noteInput = InputState.new({ placeholder: t(this.locale, "placeholders.note") });
    this.noteInput.on("change", (_e, ecx) => {
      this.noteText = this.noteInput.value();
      ecx.notify();
    });
    this.messageInput = TextareaState.new({ placeholder: t(this.locale, "placeholders.message") });
    this.messageInput.set_rows(6);
    this.messageInput.on("change", (_e, ecx) => {
      this.messageText = this.messageInput.value();
      ecx.notify();
    });
    this.projNameInput = InputState.new({ placeholder: t(this.locale, "placeholders.newProjectName"), value: this.newProjectName || "" });
    this.projNameInput.on("change", (_e, ecx) => { this.newProjectName = this.projNameInput.value(); ecx.notify(); });
    this.projNameInput.on("submit", (_e, ecx) => this.submitNewProject(ecx));
    this.projSlugInput = InputState.new({ placeholder: t(this.locale, "placeholders.newProjectSlug"), value: this.newProjectSlug || "" });
    this.projSlugInput.on("change", (_e, ecx) => { this.newProjectSlug = this.projSlugInput.value(); ecx.notify(); });
    this.projSlugInput.on("submit", (_e, ecx) => this.submitNewProject(ecx));
    this.projGoalInput = InputState.new({ placeholder: t(this.locale, "placeholders.newProjectGoal"), value: this.newProjectGoal || "" });
    this.projGoalInput.on("change", (_e, ecx) => { this.newProjectGoal = this.projGoalInput.value(); ecx.notify(); });
    this.projGoalInput.on("submit", (_e, ecx) => this.submitNewProject(ecx));
    this.projStageInput = InputState.new({ placeholder: t(this.locale, "placeholders.newProjectStage"), value: this.newProjectStage || "" });
    this.projStageInput.on("change", (_e, ecx) => { this.newProjectStage = this.projStageInput.value(); ecx.notify(); });
    this.projStageInput.on("submit", (_e, ecx) => this.submitNewProject(ecx));
    this.projStartInput = InputState.new({ placeholder: "YYYY-MM-DD", value: this.newProjectStartedAt || "" });
    this.projStartInput.on("change", (_e, ecx) => { this.newProjectStartedAt = this.projStartInput.value(); ecx.notify(); });
    this.projStartInput.on("submit", (_e, ecx) => this.submitNewProject(ecx));
    this.projDueInput = InputState.new({ placeholder: "YYYY-MM-DD", value: this.newProjectDueAt || "" });
    this.projDueInput.on("change", (_e, ecx) => { this.newProjectDueAt = this.projDueInput.value(); ecx.notify(); });
    this.projDueInput.on("submit", (_e, ecx) => this.submitNewProject(ecx));
    this.editNameInput = InputState.new({ placeholder: t(this.locale, "placeholders.newProjectName"), value: this.editName || "" });
    this.editNameInput.on("change", (_e, ecx) => { this.editName = this.editNameInput.value(); ecx.notify(); });
    this.editNameInput.on("submit", (_e, ecx) => this.submitEditProject(ecx));
    this.editGoalInput = InputState.new({ placeholder: t(this.locale, "placeholders.newProjectGoal"), value: this.editGoal || "" });
    this.editGoalInput.on("change", (_e, ecx) => { this.editGoal = this.editGoalInput.value(); ecx.notify(); });
    this.editGoalInput.on("submit", (_e, ecx) => this.submitEditProject(ecx));
    this.editStartInput = InputState.new({ placeholder: "YYYY-MM-DD", value: this.editStartedAt || "" });
    this.editStartInput.on("change", (_e, ecx) => { this.editStartedAt = this.editStartInput.value(); ecx.notify(); });
    this.editStartInput.on("submit", (_e, ecx) => this.submitEditProject(ecx));
    this.editDueInput = InputState.new({ placeholder: "YYYY-MM-DD", value: this.editDueAt || "" });
    this.editDueInput.on("change", (_e, ecx) => { this.editDueAt = this.editDueInput.value(); ecx.notify(); });
    this.editDueInput.on("submit", (_e, ecx) => this.submitEditProject(ecx));
    this.stageNameInput = InputState.new({ placeholder: t(this.locale, "v2.pipeline.stageName"), value: this.stageNameText || "" });
    this.stageNameInput.on("change", (_e, ecx) => { this.stageNameText = this.stageNameInput.value(); ecx.notify(); });
    this.stageNameInput.on("submit", (_e, ecx) => this.submitStage(ecx));
    this.stageSummaryInput = InputState.new({ placeholder: t(this.locale, "v2.pipeline.summaryPlaceholder"), value: this.stageSummaryText || "" });
    this.stageSummaryInput.on("change", (_e, ecx) => { this.stageSummaryText = this.stageSummaryInput.value(); ecx.notify(); });
    this.stageSummaryInput.on("submit", (_e, ecx) => this.submitStage(ecx));
    this.taskTitleInput = InputState.new({ placeholder: t(this.locale, "v2.tasks.titleLabel"), value: this.taskTitleText || "" });
    this.taskTitleInput.on("change", (_e, ecx) => { this.taskTitleText = this.taskTitleInput.value(); ecx.notify(); });
    this.taskTitleInput.on("submit", (_e, ecx) => this.submitTask(ecx));
    this.waitingSummaryInput = InputState.new({ placeholder: t(this.locale, "v2.waiting.titlePlaceholder"), value: this.waitingSummaryText || "" });
    this.waitingSummaryInput.on("change", (_e, ecx) => { this.waitingSummaryText = this.waitingSummaryInput.value(); ecx.notify(); });
    this.waitingSummaryInput.on("submit", (_e, ecx) => this.submitWaiting(ecx));
    this.waitingDetailInput = InputState.new({ placeholder: t(this.locale, "v2.waiting.detailPlaceholder"), value: this.waitingDetailText || "" });
    this.waitingDetailInput.on("change", (_e, ecx) => { this.waitingDetailText = this.waitingDetailInput.value(); ecx.notify(); });
    this.waitingDetailInput.on("submit", (_e, ecx) => this.submitWaiting(ecx));
    this.waitingOptionsInput = InputState.new({ placeholder: t(this.locale, "v2.waiting.optionsPlaceholder"), value: this.waitingOptionsText || "" });
    this.waitingOptionsInput.on("change", (_e, ecx) => { this.waitingOptionsText = this.waitingOptionsInput.value(); ecx.notify(); });
    this.waitingOptionsInput.on("submit", (_e, ecx) => this.submitWaiting(ecx));
    this.poolSearchInput = InputState.new({ placeholder: t(this.locale, "v2.pool.searchPlaceholder"), value: this.poolQuery || "" });
    this.poolSearchInput.on("change", (_e, ecx) => { this.poolQuery = this.poolSearchInput.value(); ecx.notify(); });
    this.addSearchInput = InputState.new({ placeholder: t(this.locale, "v2.pool.searchPlaceholder"), value: this.addQuery || "" });
    this.addSearchInput.on("change", (_e, ecx) => { this.addQuery = this.addSearchInput.value(); ecx.notify(); });
    this.memberRoleInput = InputState.new({ placeholder: t(this.locale, "placeholders.memberRole"), value: this.addMemberRole || "" });
    this.memberRoleInput.on("change", (_e, ecx) => { this.addMemberRole = this.memberRoleInput.value(); ecx.notify(); });
    this.memberRoleInput.on("submit", (_e, ecx) => this.submitAddMember(ecx));
  }

  L(key, vars) {
    return t(this.locale, key, vars);
  }

  // Data numbers/names use the monospace face; human prose stays in Geist.
  summaryNodes(t, text) {
    const nodes = [];
    summaryParts(text).forEach((p, i) => {
      if (i) nodes.push(div().text_size(12).line_height("18px").text_color(t.dim).child("·"));
      const group = h_flex().min_w(0).gap(4).items_center()
        .child(div().flex_none().text_size(14).line_height("20px").text_color(t.dim).child(p.word));
      if (p.count != null) {
        group.child(mono(div().flex_none().text_size(12).line_height("18px").text_color(t.dim).child(String(p.count))));
      }
      if (p.suffix) group.child(div().min_w(0).truncate().text_size(12).line_height("18px").text_color(t.dim).child(p.suffix));
      nodes.push(group);
    });
    return nodes;
  }

  statusNodes(t, parts) {
    const nodes = [];
    parts.forEach((g, i) => {
      if (i) nodes.push(div().text_size(12).line_height("18px").text_color(t.dim).child("·"));
      const word = div().text_size(14).font_medium().line_height("20px").text_color(t.blocked).child(g.word);
      const num = g.count != null
        ? mono(div().text_size(12).line_height("18px").text_color(t.blocked).child(String(g.count)))
        : null;
      const group = h_flex().flex_none().gap(4).items_center();
      if (num && this.locale === "en") group.child(num).child(word);
      else {
        group.child(word);
        if (num) group.child(num);
      }
      nodes.push(group);
    });
    return nodes;
  }

  loadRoute() {
    try {
      return normalizeRoute(JSON.parse(localStorage.getItem(ROUTE_KEY) || "null"));
    } catch {
      return { view: "overview" };
    }
  }

  saveRoute() {
    let route;
    if (this.view === "project" && this.slug) route = { view: "project", slug: this.slug, tab: this.projectTab };
    else if (["overview", "inbox", "unassigned"].includes(this.view)) route = { view: this.view };
    if (!route) return;
    try { localStorage.setItem(ROUTE_KEY, JSON.stringify(route)); } catch { /* storage unavailable */ }
  }

  mctl(args, timeout = DETAIL_TIMEOUT_MS) {
    // mctl keeps its CLI/data semantics; MCTL_LANG only picks the language of its
    // display labels and summaries (user project names and content stay as written).
    const prefix = [`MCTL_LANG=${this.locale === "zh" ? "zh" : "en"}`];
    if (this.env && typeof this.env === "object") {
      for (const [key, value] of Object.entries(this.env)) {
        if (value != null) prefix.push(`${key}=${String(value)}`);
      }
    }
    if (prefix.length > 0) {
      return exec("/usr/bin/env", [...prefix, this.mctlPath, ...args], { timeout });
    }
    return exec(this.mctlPath, args, { timeout });
  }

  reload(cx, manual = false) {
    if (this.loading) return;
    this.loading = true;
    if (manual) this.busy = true;
    cx.spawn(async (acx) => {
      try {
        const r = await this.mctl(["proj", "ls", "--json"]);
        if (!r || r.code !== 0) {
          throw new Error(((r && (r.stderr || r.stdout)) || "mctl proj ls failed").trim());
        }
        const parsed = JSON.parse(r.stdout);
        if (!parsed || !Array.isArray(parsed.projects)) throw new Error(this.L("error.badData"));
        this.data = parsed;
        this.error = null;

        if ((this.view === "project" || this.view === "addMember" || this.view === "removeMember") && this.slug
          && !parsed.projects.some((p) => p.slug === this.slug)) {
          this.view = "overview";
          this.slug = null;
          this.detail = null;
          this.detailError = null;
          this.detailLoading = false;
          this.addMemberSelected = null;
          this.removeTarget = null;
          this.saveRoute();
        }
        if (this.view === "addMember" && this.addMemberSelected) {
          const stillThere = (parsed.unassigned || []).some((u) => u.address === this.addMemberSelected.address);
          if (!stillThere) this.addMemberSelected = null;
        }
        if (this.view === "item" && this.item && !this.recorded) {
          this.itemPresent = (parsed.inbox || []).some((it) => itemKey(it) === this.itemKey);
        }
        if (this.openItemHint) {
          const wanted = String(this.openItemHint);
          const found = (parsed.inbox || []).find((it) => String(it.id || "") === wanted || itemKey(it) === wanted);
          if (found) {
            this.openItemHint = null;
            this.openItem(found, acx);
            if (this.qaChoice && (found.options || []).includes(this.qaChoice)) this.pendingChoice = this.qaChoice;
            if (this.qaNote) {
              this.noteText = this.qaNote;
              this.noteInput.set_value(this.qaNote);
            }
            if (this.qaRecorded) {
              this.recorded = { choice: String(this.qaRecorded.choice ?? ""), note: String(this.qaRecorded.note ?? ""), at: Date.now() };
            }
            acx.notify();
          }
        }
        if (this.openComposeHint && this.view !== "item") {
          const wanted = String(this.openComposeHint);
          const cut = wanted.indexOf("/");
          const slug = cut >= 0 ? wanted.slice(0, cut) : "";
          const role = cut >= 0 ? wanted.slice(cut + 1) : "";
          const project = parsed.projects.find((p) => p.slug === slug);
          const member = (project?.members || []).find((m) => m.role === role);
          if (project && member?.address) {
            this.openComposeHint = null;
            this.openComposer(member, project, acx);
            if (this.qaMessage.trim()) {
              this.messageText = this.qaMessage;
              this.messageInput.set_value(this.qaMessage);
              if (this.qaComposeStep === "confirm") this.composeStep = "confirm";
            }
            acx.notify();
          }
        }
        if (this.qaAddMemberHint && this.view !== "addMember") {
          const wanted = this.qaAddMemberHint;
          const project = parsed.projects.find((p) => p.slug === wanted);
          if (project) {
            this.qaAddMemberHint = null;
            this.openAddMember(project, acx);
            if (this.qaMemberAddress) {
              const candidate = (parsed.unassigned || []).find((u) => u.address === this.qaMemberAddress);
              if (candidate) this.selectCandidate(candidate, acx);
            }
            if (this.qaMemberRole) {
              this.addMemberRole = this.qaMemberRole;
              this.memberRoleInput.set_value(this.qaMemberRole);
            }
            if (this.qaMemberSubmit) {
              this.qaMemberSubmit = false;
              this.submitAddMember(acx);
            }
            acx.notify();
          }
        }
        if (this.qaRemoveRole && this.slug) {
          const project = parsed.projects.find((p) => p.slug === this.slug);
          const wanted = String(this.qaRemoveRole).trim().toLowerCase();
          const member = (project?.members || []).find((m) => String(m.role || "").trim().toLowerCase() === wanted);
          if (project && member) {
            this.qaRemoveRole = null;
            this.openRemoveMember(project, member, acx);
            if (this.qaRemoveSubmit) {
              this.qaRemoveSubmit = false;
              this.submitRemoveMember(acx);
            }
            acx.notify();
          }
        }
        if (this.view === "newProject" && this.qaNewSubmit && !this.qaNewSubmitted) {
          this.qaNewSubmitted = true;
          this.submitNewProject(acx);
        }
      } catch (e) {
        this.error = errorText(e);
      }
      this.loading = false;
      this.busy = false;
      if (this.view === "project" && this.slug && !this.detailLoading) this.loadDetail(this.slug, acx);
      acx.notify();
    });
  }

  refreshSoon(cx, delay = 250) {
    cx.timer.after(delay, (acx) => this.reload(acx));
  }

  loadDetail(slug, cx) {
    const seq = ++this.detailSeq;
    this.detailLoading = true;
    this.detailError = null;
    cx.spawn(async (acx) => {
      try {
        const r = await this.mctl(["proj", "show", slug, "--json"]);
        if (!r || r.code !== 0) {
          throw new Error(((r && (r.stderr || r.stdout)) || "mctl proj show failed").trim());
        }
        const parsed = JSON.parse(r.stdout);
        if (seq !== this.detailSeq || this.view !== "project" || this.slug !== slug) return;
        this.detail = parsed;
        this.detailSlug = slug;
        this.detailCache.set(slug, parsed);
        this.detailLoading = false;
        if (this.qaLifecycle) {
          const next = this.qaLifecycle;
          this.qaLifecycle = null;
          this.setLifecycle(next, acx);
        }
      } catch (e) {
        if (seq !== this.detailSeq || this.view !== "project" || this.slug !== slug) return;
        this.detailError = errorText(e);
        this.detailLoading = false;
      }
      acx.notify();
    });
  }

  go(view, cx) {
    if (!["overview", "inbox", "unassigned"].includes(view)) return;
    this.view = view;
    this.slug = null;
    this.detail = null;
    this.detailSlug = null;
    this.detailError = null;
    this.detailLoading = false;
    this.item = null;
    this.recorded = null;
    this.recording = false;
    this.composer = null;
    this.copied = false;
    this.statusMenuOpen = false;
    this.stageDraft = null;
    this.taskDraft = null;
    this.saveRoute();
    cx.notify();
  }

  openProject(slug, cx, tab = "overview") {
    const summary = this.data?.projects?.find((p) => p.slug === slug);
    if (!summary) return;
    this.view = "project";
    this.slug = slug;
    // Project rows already carry goal/pipeline/tasks/members. Show that immediately
    // (or the last fetched detail) and let `proj show` refresh the ledger in the background.
    this.detail = this.detailCache.get(slug) || summary;
    this.detailSlug = slug;
    this.detailError = null;
    this.detailLoading = true;
    this.item = null;
    this.composer = null;
    this.recorded = null;
    this.projectTab = ["overview", "pipeline", "tasks", "agents", "activity"].includes(tab) ? tab : "overview";
    this.statusMenuOpen = false;
    this.stageDraft = null;
    this.taskDraft = null;
    this.copied = false;
    this.saveRoute();
    setShared(CURRENT_PROJECT_KEY, slug);
    this.loadDetail(slug, cx);
    cx.notify();
  }

  openItem(item, cx) {
    this.itemFrom = this.view === "project" ? "project" : "inbox";
    this.returnSlug = this.view === "project" ? this.slug : null;
    this.item = { ...item, options: Array.isArray(item.options) ? item.options.slice() : [] };
    this.itemKey = itemKey(item);
    this.view = "item";
    this.itemPresent = true;
    this.pendingChoice = null;
    this.recording = false;
    this.recorded = null;
    this.recordError = null;
    this.copied = false;
    this.composer = null;
    this.noteText = "";
    this.noteInput.set_value("");
    cx.notify();
  }

  backFromItem(cx) {
    if (this.itemFrom === "project" && this.returnSlug) {
      this.openProject(this.returnSlug, cx);
    } else {
      this.go("inbox", cx);
    }
  }

  projectForName(name) {
    return (this.data?.projects || []).find((p) => p.name === name) || null;
  }

  recordDecision(choice, note, cx) {
    const item = this.item;
    if (!item?.id || !choice || this.recording) return;
    this.recording = true;
    this.recordError = null;
    cx.notify();
    const args = ["decide", item.id, choice];
    if (note) args.push("--note", note);
    cx.spawn(async (acx) => {
      try {
        const r = await this.mctl(args);
        if (!r || r.code !== 0) {
          throw new Error(((r && (r.stderr || r.stdout)) || "mctl decide failed").trim());
        }
        this.recorded = { choice, note, at: Date.now() };
        this.recording = false;
        this.recordError = null;
        this.pendingChoice = null;
        this.refreshSoon(acx, 150);
      } catch (e) {
        this.recording = false;
        this.recordError = errorText(e);
      }
      acx.notify();
    });
  }

  openComposer(member, project, cx) {
    if (!member?.address) return;
    this.composer = {
      slug: project.slug,
      project: project.name,
      role: member.role,
      address: member.address,
      agent: member.agent || "",
      machine: member.machine || "local",
      status: member.status || "",
    };
    this.view = "compose";
    this.slug = project.slug;
    this.composeStep = "edit";
    this.composeError = null;
    this.sending = false;
    this.messageText = "";
    this.messageInput.set_value("");
    this.item = null;
    cx.notify();
  }

  cancelCompose(cx) {
    const slug = this.composer?.slug || this.slug;
    this.composer = null;
    this.composeError = null;
    this.sending = false;
    this.messageText = "";
    this.messageInput.set_value("");
    if (slug) this.openProject(slug, cx);
    else this.go("overview", cx);
  }

  // --- Project CRUD: new project, add role, remove role (project.json only) ---

  async refreshList() {
    try {
      const lr = await this.mctl(["proj", "ls", "--json"]);
      if (lr && lr.code === 0) {
        const parsed = JSON.parse(lr.stdout);
        if (parsed && Array.isArray(parsed.projects)) {
          this.data = parsed;
          this.error = null;
        }
      }
    } catch { /* keep the current list; the next poll retries */ }
  }

  fieldLabel(t, text) {
    return mono(div().text_size(10.5).font_weight(500).line_height("15px").text_color(t.dim).child(text.toUpperCase()));
  }

  inputField(t, state) {
    return Input.new(state).w_full().h(40).rounded(8).border_1().border_color(t.border)
      .bg(t.raised).px(12).text_size(13).text_color(t.foreground);
  }

  backLink(id, label, onClick, t) {
    return h_flex().id(id).px(LAYOUT.rowX).gap(4).items_center().cursor_pointer()
      .hover((s) => s.opacity(0.8)).on_click(onClick)
      .child(div().text_size(12).line_height("18px").text_color(t.dim).child("←"))
      .child(div().text_size(12).line_height("18px").text_color(t.dim).child(label));
  }

  actionButton(t, id, label, onClick, opts = {}) {
    const primary = Boolean(opts.primary);
    const secondary = Boolean(opts.secondary);
    const disabled = Boolean(opts.disabled);
    const danger = Boolean(opts.danger);
    const buttonH = opts.h ?? (primary ? 36 : 32);
    const buttonPx = opts.px ?? (primary ? 14 : 8);
    return h_flex().id(id).h(buttonH).flex_none()
      .rounded(primary || secondary ? 8 : 6).px(buttonPx).gap(6).items_center()
      .when(primary, (el) => el.bg(t.solid))
      .when(secondary, (el) => el.bg(t.accent + "1d").border_1().border_color(t.accent + "3d"))
      .text_color(primary ? t.solid_foreground : secondary ? t.foreground : danger ? t.blocked : t.dim)
      .text_size(13).font_medium()
      .when(disabled, (el) => el.opacity(0.42))
      .when(!disabled, (el) => el.cursor_pointer().hover((s) => primary ? s.opacity(0.82)
        : secondary ? s.bg(t.accent + "2b") : s.bg(t.hover).text_color(danger ? t.blocked : t.foreground)))
      .on_mouse_down("left", (_e, ecx) => ecx.stop_propagation())
      .on_click((e, ecx) => {
        ecx.stop_propagation();
        if (!disabled && onClick) onClick(e, ecx);
      })
      .child(label);
  }

  errorBanner(t, cx) {
    return h_flex().id("pc-refresh-error").w_full().rounded(6).bg(t.raised).px(12).py(8)
      .gap(8).items_center()
      .child(div().w(2).h(20).flex_none().rounded(1).bg(t.blocked))
      .child(div().flex_1().min_w(0).text_size(14).line_height("20px").text_color(t.blocked)
        .child(this.L("error.banner", { error: this.error })))
      .child(this.actionButton(t, "pc-retry-error", this.L("common.retry"), (_e, ecx) => this.reload(ecx, true)));
  }

  viewportMode() {
    return layoutMode(this.viewportWidth);
  }

  page(t, children, width = LAYOUT.pageWidth) {
    return v_flex().id("pc-page").w_full().max_w(width).min_w(0)
      .pl(LAYOUT.outerX).pr(LAYOUT.outerX).pt(24).pb(48).gap(LAYOUT.blockGap)
      .children(children.filter(Boolean));
  }

  header(t, cx) {
    const d = this.data;
    const counts = countSummary(d?.projects || [], d?.inbox || [], d?.unassigned || []);
    const nav = this.view === "item"
      ? (this.itemFrom === "project" ? "overview" : "inbox")
      : this.view === "inbox" ? "inbox"
        : this.view === "unassigned" ? "unassigned" : "overview";
    const navButton = (id, label, count) => {
      const active = nav === id;
      const waitingCount = id === "inbox" && Number(count) > 0;
      const countTone = waitingCount ? t.blocked : t.dim;
      return h_flex().id(`pc-nav-${id}`).h(28).flex_none().rounded(6).px(8).gap(6).items_center().cursor_pointer()
        .when(active, (el) => el.bg(t.selected).text_color(t.foreground))
        .when(!active, (el) => el.text_color(t.dim).hover((s) => s.text_color(t.foreground).bg(t.hover)))
        .on_click((_e, ecx) => this.go(id, ecx))
        .child(div().text_size(14).line_height("20px").when(active, (el) => el.font_medium()).child(label))
        .child(h_flex().flex_none().min_w(20).h(18).rounded(4).border_1().border_color(t.border).justify_center().items_center()
          .child(mono(div().text_size(12).line_height("18px").when(waitingCount, (c) => c.font_medium()).text_color(countTone).child(String(count)))));
    };

    const note = headerNote(d, this.error, Date.now(), this.locale);
    const busy = this.busy || this.qaBusy;
    const meta = busy ? { text: this.L("header.refreshing"), tone: "muted" } : note;
    return h_flex().id("pc-header").w_full().flex_none().justify_center().px(LAYOUT.pageMarginX)
      .child(h_flex().w_full().max_w(LAYOUT.pageWidth).min_w(0).h(LAYOUT.headerH)
        .pl(LAYOUT.rowX).pr(LAYOUT.rowX).items_center()
        .border_b_1().border_color(t.border)
        .child(h_flex().h_full().items_center().gap(12)
          .child(h_flex().id("pc-brand").h_full().flex_none().gap(8).items_center().cursor_pointer()
            .hover((s) => s.opacity(0.8)).on_click((_e, ecx) => this.go("overview", ecx))
            .child(div().flex_none().size(6).rounded(99).bg(t.accent))
            .child(div().text_size(14).font_semibold().line_height("20px").text_color(t.foreground).child("Mission Control"))))
        .child(div().flex_1())
        .when(Boolean(meta.text), (el) => el.child(div().min_w(0).truncate().pr(12).text_size(12).line_height("18px")
          .text_color(meta.tone === "blocked" ? t.blocked : t.dim).child(meta.text)))
        .child(navButton("inbox", this.L("v2.nav.inbox"), counts.pending))
        .child(div().flex_none().w(8))
        .child(navButton("unassigned", this.L("v2.nav.pool"), counts.unassigned))
        .child(div().flex_none().w(4))
        .child(h_flex().id("pc-refresh").size(26).flex_none().rounded(6).items_center().justify_center()
          .cursor_pointer().text_color(t.dim).text_size(14)
          .hover((s) => s.text_color(t.foreground).bg(t.hover))
          .tooltip(this.L("header.refresh"))
          .when(busy, (el) => el.loop("opacity", { from: 0.35, to: 1, period: 900 }))
          .on_click((_e, ecx) => { ecx.stop_propagation(); this.reload(ecx, true); })
          .child("↻")));
  }

  content(t, cx) {
    if (!this.data) {
      if (!this.error) {
        return v_flex().id("pc-loading").flex_1().items_center().justify_center()
          .child(div().text_size(14).font_medium().line_height("20px").text_color(t.dim).child(this.L("loading.projects")));
      }
      return v_flex().id("pc-load-error").flex_1().items_center().justify_center().gap(8).px(16)
        .child(div().text_size(14).font_semibold().child(this.L("error.loadProjects")))
        .child(div().max_w(LAYOUT.pageWidth).text_size(12).text_color(t.dim).child(this.error))
        .child(this.actionButton(t, "pc-retry-empty", this.L("common.retry"), (_e, ecx) => this.reload(ecx, true)));
    }

    const viewBlocks = this.view === "inbox" ? this.inboxBlocks(t, cx)
      : this.view === "unassigned" ? this.unassignedBlocks(t, cx)
      : this.view === "project" ? this.projectBlocks(t, cx)
      : this.view === "newProject" ? this.newProjectBlocks(t, cx)
      : this.view === "editProject" ? this.editProjectBlocks(t, cx)
      : this.view === "newWaiting" ? this.newWaitingBlocks(t, cx)
      : this.view === "addMember" ? this.addMemberBlocks(t, cx)
      : this.view === "replaceMember" ? this.replaceMemberBlocks(t, cx)
      : this.view === "removeMember" ? this.removeMemberBlocks(t, cx)
      : this.view === "item" ? this.itemBlocks(t, cx)
      : this.view === "compose" ? this.composeBlocks(t, cx)
      : this.overviewBlocks(t, cx);
    const blocks = [];
    if (this.error) blocks.push(this.errorBanner(t, cx));
    blocks.push(...viewBlocks);
    return v_flex().id("pc-scroll").flex_1().min_h(0).overflow_y_scrollbar().items_center().px(LAYOUT.pageMarginX)
      .child(this.page(t, blocks));
  }

  dateShort(value) {
    if (!value) return this.L("v2.timeline.notSet");
    const [, month, day] = String(value).split("-").map(Number);
    if (!month || !day) return value;
    if (this.locale === "zh") return `${month}月${day}日`;
    return `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][month - 1]} ${day}`;
  }

  sectionCount(t, value) {
    return h_flex().flex_none().min_w(19).h(18).rounded(9).bg(t.raised).px(6)
      .items_center().justify_center()
      .child(mono(div().text_size(10).line_height("14px").text_color(t.dim).child(String(value))));
  }

  sectionHeading(t, title, count) {
    return h_flex().gap(8).items_center()
      .child(div().text_size(17).font_weight(590).line_height("21px").text_color(t.foreground).child(title))
      .when(count != null, (el) => el.child(this.sectionCount(t, count)));
  }

  // Hub row timeline: "Dec 18 → Jan 8" + "10 days elapsed · 11 days left" (or "16 days total").
  timelineParts(project) {
    const tl = projectTimeline(project);
    if (!tl.startedAt) return { range: this.L("v2.timeline.noStart"), detail: "", overdue: false };
    const end = tl.endedAt || tl.dueAt;
    const range = end ? `${this.dateShort(tl.startedAt)} → ${this.dateShort(end)}` : this.dateShort(tl.startedAt);
    let detail = "";
    if (tl.endedAt) {
      detail = tl.durationDays != null ? dayText(tl.durationDays, "v2.timeline.total", this.locale) : "";
    } else {
      const elapsed = tl.elapsedDays != null ? dayText(tl.elapsedDays, "v2.timeline.elapsed", this.locale) : "";
      let due = "";
      if (tl.remainingDays != null) {
        if (tl.remainingDays < 0) due = dayText(-tl.remainingDays, "v2.timeline.overdue", this.locale);
        else if (tl.remainingDays === 0) due = this.L("v2.timeline.dueToday");
        else due = dayText(tl.remainingDays, "v2.timeline.left", this.locale);
      }
      detail = [elapsed, due].filter(Boolean).join(" \u00b7 ");
    }
    return { range, detail, overdue: tl.overdueDays > 0 };
  }

  remainingText(project) {
    const tl = projectTimeline(project);
    if (!tl.startedAt) return this.L("v2.timeline.noStart");
    if (!tl.dueAt) return this.L("v2.timeline.noEndDate");
    if (tl.remainingDays == null) return "";
    if (tl.remainingDays < 0) return dayText(-tl.remainingDays, "v2.timeline.overdue", this.locale);
    if (tl.remainingDays === 0) return this.L("v2.timeline.dueToday");
    return dayText(tl.remainingDays, "v2.timeline.left", this.locale);
  }

  scheduleText(project) {
    const tl = projectTimeline(project);
    if (!tl.endedAt) return "";
    if (tl.completedOnTime == null) return this.L("v2.timeline.noPlannedEnd");
    if (tl.completedOnTime) return this.L("v2.timeline.onTime");
    const late = Math.max(0, dateDiffDays(tl.dueAt, tl.endedAt));
    return dayText(late, "v2.timeline.late", this.locale);
  }

  overviewBlocks(t, cx) {
    const d = this.data;
    const projects = d.projects || [];
    const inbox = d.inbox || [];
    const unassigned = d.unassigned || [];
    const c = countSummary(projects, inbox, unassigned);
    const lifecycleCount = {
      active: projects.filter((p) => lifecycleOf(p) === "active").length,
      paused: projects.filter((p) => lifecycleOf(p) === "paused").length,
      done: projects.filter((p) => lifecycleOf(p) === "done").length,
    };
    const filters = ["all", "active", "paused", "done"];
    const filterLabel = (key) => key === "all" ? this.L("v2.hub.filterAll") : this.L(`v2.lifecycle.${key}`);
    const filtered = this.lifecycleFilter === "all" ? projects
      : projects.filter((p) => lifecycleOf(p) === this.lifecycleFilter);
    const blocks = [];

    const countLine = [
      this.L("v2.hub.countActive", { n: lifecycleCount.active }),
      this.L("v2.hub.countPaused", { n: lifecycleCount.paused }),
      this.L("v2.hub.countDone", { n: lifecycleCount.done }),
    ].join(" · ") + this.L("v2.hub.countEnd");
    const lede = c.pending > 0
      ? tn(this.locale, c.pending, "v2.hub.attentionOne", "v2.hub.attentionMany", { n: c.pending })
      : this.L("overview.calm");
    // Compact hub header: the quiet/waiting sentence + lifecycle counts carry
    // the hierarchy (no visible Projects title, no portfolio eyebrow).
    blocks.push(h_flex().id("pc-hub-head").w_full().min_w(0).px(LAYOUT.rowX).pt(8).gap(16).items_center()
      .child(v_flex().flex_1().min_w(0).gap(6)
        .child(h_flex().items_center().gap(8).flex_wrap()
          .child(h_flex().flex_none().size(14).rounded(99).bg(t.surface).items_center().justify_center()
            .child(div().size(6).rounded(99).bg(c.pending > 0 ? t.blocked : t.done)))
          .child(div().text_size(28).font_weight(600).line_height("32px").text_color(t.foreground).child(lede))
          .child(div().text_size(13).line_height("19px").text_color(t.dim).child(countLine))))
      .child(h_flex().flex_none().child(this.actionButton(t, "pc-new-project", `＋ ${this.L("newProject.button")}`,
        (_e, ecx) => this.openNewProject(ecx), { primary: true, h: 38, px: 15 }))));

    const filterTab = (key) => {
      const active = this.lifecycleFilter === key;
      const n = key === "all" ? projects.length : lifecycleCount[key];
      return h_flex().id(`pc-filter-${key}`).relative().h(44).flex_none().gap(8).items_center().cursor_pointer()
        .when(active, (el) => el.text_color(t.foreground))
        .when(!active, (el) => el.text_color(t.dim).hover((s) => s.text_color(t.foreground)))
        .on_click((_e, ecx) => { this.lifecycleFilter = key; ecx.notify(); })
        .child(div().text_size(14).line_height("20px").when(active, (el) => el.font_medium()).child(filterLabel(key)))
        .child(mono(div().text_size(12).line_height("18px").text_color(active ? t.accent : t.dim).child(String(n))))
        .when(active, (el) => el.child(div().absolute().left(0).right(0).bottom(0).h(2).bg(t.accent)));
    };
    blocks.push(h_flex().id("pc-lifecycle-filters").w_full().min_w(0).px(LAYOUT.rowX).pt(8).gap(32).items_center()
      .border_b_1().border_color(t.border)
      .children(filters.map(filterTab)));

    if (filtered.length === 0) {
      if (projects.length === 0) {
        blocks.push(v_flex().id("pc-no-projects").w_full().min_w(0).max_w(530).px(LAYOUT.rowX).pt(32).gap(0)
          .child(mono(div().text_size(10.5).font_weight(500).line_height("15px").text_color(t.dim)
            .child(this.L("v2.hub.startHere").toUpperCase())))
          .child(div().pt(12).text_size(30).font_weight(600).line_height("33px").text_color(t.foreground)
            .child(this.L("v2.hub.noProjectsTitle")))
          .child(div().pt(10).pb(22).text_size(13.5).line_height("21px").text_color(t.dim)
            .child(this.L("v2.hub.noProjectsBody")))
          .child(h_flex().child(this.actionButton(t, "pc-empty-new", `＋ ${this.L("newProject.button")}`,
            (_e, ecx) => this.openNewProject(ecx), { primary: true, h: 38, px: 15 }))));
      } else {
        blocks.push(v_flex().id("pc-filter-empty").w_full().min_w(0).max_w(530).px(LAYOUT.rowX).pt(32).gap(0)
          .child(mono(div().text_size(10.5).font_weight(500).line_height("15px").text_color(t.dim)
            .child(filterLabel(this.lifecycleFilter).toUpperCase())))
          .child(div().pt(12).text_size(30).font_weight(600).line_height("33px").text_color(t.foreground)
            .child(this.L("v2.hub.empty", { label: filterLabel(this.lifecycleFilter) })))
          .child(div().pt(10).pb(22).text_size(13.5).line_height("21px").text_color(t.dim)
            .child(this.L("v2.hub.tryOther")))
          .child(this.textButton(t, "pc-filter-showall", `${this.L("v2.hub.showAll")} →`,
            (_e, ecx) => { this.lifecycleFilter = "all"; ecx.notify(); })));
      }
    } else {
      const hc = this.hubCols();
      const col = (width, key) => mono(div().when(width > 0, (el) => el.w(width).flex_none())
        .when(width === 0, (el) => el.flex_1().min_w(0))
        .text_size(11.5).line_height("16px").font_weight(500).text_color(t.dim).whitespace_nowrap()
        .child(this.L(key).toUpperCase()));
      blocks.push(h_flex().id("pc-project-columns").w_full().min_w(0).px(LAYOUT.rowX).pt(24).pb(12).gap(hc.gap).items_center()
        .border_b_1().border_color(t.border)
        .child(div().w(hc.widths[0]).flex_none())
        .child(col(0, "v2.hub.colProject"))
        .when(hc.show.pipeline, (el) => el.child(col(hc.widths[2], "v2.hub.colPipeline")))
        .when(hc.show.timeline, (el) => el.child(col(hc.widths[3], "v2.hub.colTimeline")))
        .when(hc.show.team, (el) => el.child(col(hc.widths[4], "v2.hub.colTeam")))
        .when(hc.show.status, (el) => el.child(col(hc.widths[5], "v2.hub.colStatus")))
        .child(div().w(hc.widths[hc.widths.length - 1]).flex_none()));
      blocks.push(v_flex().id("pc-projects").w_full().pt(0).gap(LAYOUT.projectGap)
        .children(filtered.map((p, idx) => this.projectRow(p, idx, t, cx, hc))));
    }

    return blocks;
  }

  hubCols() {
    const mode = this.viewportMode();
    if (mode === "narrow") return { mode, gap: 14, widths: [22, 0, 0, 0, 0, 0, 16], show: { pipeline: false, timeline: false, team: false, status: false } };
    if (mode === "compact") return { mode, gap: 14, widths: [28, 0, 158, 140, 0, 0, 16], show: { pipeline: true, timeline: true, team: false, status: false } };
    if (mode === "medium") return { mode, gap: 14, widths: [32, 0, 170, 150, 140, 112, 18], show: { pipeline: true, timeline: true, team: true, status: true } };
    return { mode, gap: 16, widths: [36, 0, 184, 164, 148, 118, 20], show: { pipeline: true, timeline: true, team: true, status: true } };
  }

  projectRow(p, idx, t, cx, hc) {
    const info = pipelineInfo(p);
    const tl = this.timelineParts(p);
    const life = lifecycleOf(p);
    const statusTone = lifecycleTone(t, life);
    const bars = info.stages.map((stage) =>
      div().flex_1().h(4).rounded(99).bg(stage.state === "done" ? t.done + "8f" : stage.state === "current" ? t.accent : t.border));
    const memberCount = Array.isArray(p.members) ? p.members.length : 0;
    const teamDetail = teamLineText(p, this.locale);
    const indexCol = mono(div().w(hc.widths[0]).flex_none().pt(4).text_size(10.5).line_height("16px").text_color(t.dim)
      .child(String(idx + 1).padStart(2, "0")));
    const mainCol = v_flex().flex_1().min_w(0).gap(6)
      .child(div().w_full().min_w(0).truncate().text_size(19).font_weight(580).line_height("24px")
        .text_color(t.foreground).child(p.name))
      .child(div().w_full().min_w(0).text_size(13).line_height("19px").text_color(t.dim)
        .child(this.locField(p, "goal") || this.L("v2.hub.noGoal")));
    const pipelineCol = v_flex().w(hc.widths[2]).flex_none().gap(8)
      .child(h_flex().w_full().gap(4).children(bars))
      .child(h_flex().w_full().gap(8).items_center()
        .when(Boolean(info.current), (el) => el.child(div().flex_1().min_w(0).truncate().text_size(14).font_medium()
          .line_height("20px").text_color(t.dim).child(this.locField(info.current, "name"))))
        .when(!info.current, (el) => el.child(div().flex_1().min_w(0).truncate().text_size(14).line_height("20px")
          .text_color(t.dim).child(this.L(info.allDone ? "v2.hub.allDone" : "v2.hub.noStages"))))
        .child(mono(div().flex_none().text_size(11.5).line_height("18px").text_color(t.dim)
          .child(`${info.done}/${info.total}`))));
    const timelineCol = v_flex().w(hc.widths[3]).flex_none().gap(5)
      .child(mono(div().w_full().min_w(0).truncate().text_size(12).line_height("18px").text_color(t.dim).child(tl.range)))
      .when(Boolean(tl.detail), (el) => el.child(div().w_full().min_w(0).truncate().text_size(12).line_height("18px")
        .text_color(tl.overdue ? t.blocked : t.dim).child(tl.detail)));
    const teamCol = v_flex().w(hc.widths[4]).flex_none().gap(5)
      .child(div().text_size(13).line_height("19px").text_color(t.dim)
        .child(memberCount ? tn(this.locale, memberCount, "v2.hub.teamOne", "v2.hub.teamMany", { n: memberCount }) : this.L("v2.hub.teamEmpty")))
      .when(Boolean(teamDetail), (el) => el.child(mono(div().w_full().min_w(0).truncate().text_size(11.5).line_height("17px")
        .text_color(t.dim).child(teamDetail))));
    const statusCol = h_flex().w(hc.widths[5]).flex_none().justify_end().gap(8).items_center()
      .child(div().flex_none().size(6).rounded(99).bg(statusTone))
      .child(div().text_size(13.5).font_medium().line_height("20px").text_color(statusTone)
        .child(this.L(`v2.lifecycle.${life}`)))
      .when(Number(p.pending) > 0, (el) => el.child(h_flex().flex_none().gap(4).items_center()
        .child(div().size(4).rounded(99).bg(t.blocked))
        .child(mono(div().text_size(11.5).line_height("18px").text_color(t.blocked).child(String(p.pending))))));
    const arrowCol = h_flex().w(hc.widths[hc.widths.length - 1]).flex_none().justify_end().items_center()
      .child(div().text_size(14).line_height("20px").text_color(t.dim).opacity(0.45).child("→"));
    return h_flex().id(uniqueDomId("pc-project", p.slug)).w_full().min_h(hc.mode === "wide" ? 84 : 76).flex_none()
      .px(LAYOUT.rowX).py(16).gap(hc.gap).items_center().cursor_pointer()
      .border_b_1().border_color(t.border).hover((s) => s.bg(t.hover))
      .on_click((_e, ecx) => this.openProject(p.slug, ecx))
      .child(indexCol).child(mainCol)
      .when(hc.show.pipeline, (el) => el.child(pipelineCol))
      .when(hc.show.timeline, (el) => el.child(timelineCol))
      .when(hc.show.team, (el) => el.child(teamCol))
      .when(hc.show.status, (el) => el.child(statusCol))
      .child(arrowCol);
  }

  inboxBlocks(t, cx) {
    const items = this.data.inbox || [];
    const head = h_flex().id("pc-inbox-head").w_full().min_w(0).px(LAYOUT.rowX).pt(24).gap(24).items_end()
      .child(v_flex().flex_1().min_w(0).gap(6)
        .child(div().text_size(56).font_weight(600).line_height("60px").text_color(t.foreground).child(this.L("v2.nav.inbox")))
        .child(h_flex().gap(8).items_center()
          .child(h_flex().flex_none().size(14).rounded(99).bg(t.surface).items_center().justify_center()
            .child(div().size(6).rounded(99).bg(items.length > 0 ? t.blocked : t.done)))
          .child(div().text_size(13).line_height("19px").text_color(t.dim)
            .child(items.length > 0
              ? tn(this.locale, items.length, "v2.hub.attentionOne", "v2.hub.attentionMany", { n: items.length })
              : this.L("inbox.empty")))));
    if (items.length === 0) {
      const empty = h_flex().id("pc-inbox-empty").w_full().gap(8).items_center().pt(24).px(LAYOUT.rowX)
        .child(h_flex().id("pc-empty-overview").gap(4).items_center().cursor_pointer().hover((s) => s.opacity(0.78))
          .on_click((_e, ecx) => this.go("overview", ecx))
          .child(div().text_size(12.5).line_height("19px").text_color(t.dim).child(`${this.L("inbox.back")} →`)));
      return [head, empty];
    }
    const blocks = [head];
    groupInbox(items, this.locale).forEach((g, gi) => {
      blocks.push(v_flex().id(uniqueDomId("pc-inbox-group", g.key)).w_full().gap(0)
        .pt(gi === 0 ? 24 : 28)
        .child(h_flex().w_full().min_w(0).px(LAYOUT.rowX).pb(10).gap(8).items_center()
          .child(div().text_size(14).font_weight(600).line_height("20px").text_color(t.foreground).child(g.label))
          .child(this.sectionCount(t, g.items.length)))
        .child(v_flex().w_full().gap(0)
          .children(g.items.map((it, idx) => this.inboxRow(it, idx, t, cx)))));
    });
    return blocks;
  }

  kindBlocked(kind) {
    return kindMeta(kind, this.locale).tone === "blocked" && kind !== "decision" && kind !== "accept";
  }

  kindChip(t, kind) {
    const m = kindMeta(kind, this.locale);
    return div().flex_none().text_size(12).font_medium().line_height("18px")
      .text_color(this.kindBlocked(kind) ? t.blocked : t.dim).child(m.label);
  }

  inboxRow(it, idx, t, cx, opts2 = {}) {
    const inProject = Boolean(opts2.inProject);
    const tip = it.id ? `${this.L("inbox.tipOpen")} · ${it.id}` : this.L("inbox.tipOpen");
    const age = it.ts ? formatAge(it.ts) : "";
    const ageTone = this.kindBlocked(it.kind) ? t.blocked : t.dim;
    const kindText = kindMeta(it.kind, this.locale).label;
    const kindTone = this.kindBlocked(it.kind) ? t.blocked : t.dim;
    const detail = it.detail ? String(it.detail) : "";
    const kicker = h_flex().min_w(0).gap(8).items_center()
      .child(h_flex().flex_none().gap(5).items_center()
        .child(div().flex_none().size(5).rounded(99).bg(kindTone))
        .child(mono(div().text_size(10).font_medium().line_height("14px").text_color(kindTone).child(kindText.toUpperCase()))))
      .when(!inProject && Boolean(it.project), (el) => el.child(div().min_w(0).truncate().text_size(11.5).line_height("16px")
        .text_color(t.dim).child(it.project)))
      .when(Boolean(it.id), (el) => el.child(mono(div().flex_none().text_size(10).line_height("14px").text_color(t.dim).child(String(it.id)))))
      .child(div().flex_1());
    return h_flex().id(uniqueDomId("pc-inbox", `${itemKey(it)}:${idx}`)).w_full().min_w(0).flex_none().gap(12).items_center()
      .px(LAYOUT.rowX).py(inProject ? 12 : 16)
      .border_b_1().border_color(t.border)
      .cursor_pointer().hover((s) => s.bg(t.hover))
      .tooltip(tip)
      .on_click((_e, ecx) => this.openItem(it, ecx))
      .child(v_flex().flex_1().min_w(0).gap(5)
        .child(kicker)
        .child(div().w_full().min_w(0).text_size(inProject ? 16 : 17.5).font_weight(560)
          .line_height(inProject ? "22px" : "24px").text_color(t.foreground).child(it.summary || ""))
        .when(Boolean(detail), (el) => el.child(div().w_full().min_w(0).truncate().text_size(12.5).line_height("19px")
          .text_color(t.dim).child(detail))))
      .child(h_flex().flex_none().gap(10).items_center()
        .when(Boolean(age), (el) => el.child(mono(div().text_size(10.5).line_height("16px").text_color(ageTone).child(age))))
        .child(div().text_size(14).line_height("18px").text_color(t.dim).child("›")));
  }

  unassignedBlocks(t, cx) {
    const un = this.data.unassigned || [];
    const query = this.poolQuery.trim().toLowerCase();
    const counts = { all: un.length, working: 0, blocked: 0, idle: 0, done: 0, other: 0 };
    for (const u of un) {
      const key = ["working", "blocked", "idle", "done"].includes(u.status) ? u.status : "other";
      counts[key] += 1;
    }
    const statuses = ["working", "blocked", "idle", "done", "other"].filter((key) => counts[key] > 0);
    if (this.poolFilter !== "all" && !counts[this.poolFilter]) this.poolFilter = "all";
    const filtered = un.filter((u) => {
      if (this.poolFilter !== "all" && u.status !== this.poolFilter) return false;
      if (!query) return true;
      return [u.space, u.tab, u.agent, u.address, u.machine, u.where].join(" ").toLowerCase().includes(query);
    });
    const label = (key) => key === "all" ? this.L("v2.hub.filterAll") : key === "other" ? this.L("v2.pool.other") : statusText(key, this.locale);
    const blocks = [];
    blocks.push(h_flex().w_full().min_w(0).px(LAYOUT.rowX).pt(24).items_end().gap(8)
      .child(div().text_size(56).font_weight(600).line_height("60px").text_color(t.foreground).child(this.L("v2.nav.pool"))));
    blocks.push(div().w_full().min_w(0).px(LAYOUT.rowX).pt(6).text_size(13).line_height("19px").text_color(t.dim)
      .child(tn(this.locale, un.length, "v2.pool.ledeOne", "v2.pool.ledeMany", { n: un.length })));
    blocks.push(h_flex().w_full().min_w(0).px(LAYOUT.rowX).pt(16).gap(8).items_center().flex_wrap()
      .child(h_flex().w(300).flex_none().child(this.inputField(t, this.poolSearchInput)))
      .children(["all", ...statuses].map((key) => {
        const active = this.poolFilter === key;
        return h_flex().id(`pc-pool-filter-${key}`).h(28).flex_none().rounded(99).border_1()
          .border_color(active ? t.accent + "47" : t.border)
          .when(active, (el) => el.bg(t.accent + "1d").text_color(t.foreground))
          .when(!active, (el) => el.text_color(t.dim).hover((s) => s.text_color(t.foreground).bg(t.hover)))
          .px(10).gap(4).items_center().cursor_pointer()
          .on_click((_e, ecx) => { this.poolFilter = key; ecx.notify(); })
          .child(div().text_size(11.5).line_height("17px").when(active, (el) => el.font_medium()).child(label(key)))
          .child(mono(div().text_size(10).line_height("15px").text_color(active ? t.accent : t.dim).child(String(counts[key]))));
      })));
    const note = div().w_full().min_w(0).px(LAYOUT.rowX).pt(20).text_size(11.5).line_height("17px").text_color(t.dim)
      .child(this.L("v2.pool.note"));
    if (un.length === 0) {
      blocks.push(v_flex().id("pc-un-empty").w_full().gap(4).px(LAYOUT.rowX).pt(16)
        .child(div().text_size(12.5).line_height("19px").text_color(t.dim).child(this.L("v2.pool.empty"))));
      blocks.push(note);
      return blocks;
    }
    if (filtered.length === 0) {
      blocks.push(v_flex().id("pc-pool-empty").w_full().px(LAYOUT.rowX).pt(24).gap(8)
        .child(div().text_size(12.5).line_height("19px").text_color(t.dim).child(this.L("v2.pool.noMatches")))
        .child(this.actionButton(t, "pc-pool-clear", this.L("v2.pool.clear"), (_e, ecx) => {
          this.poolFilter = "all"; this.poolQuery = ""; this.poolSearchInput.set_value(""); ecx.notify();
        })));
      blocks.push(note);
      return blocks;
    }
    const groups = new Map();
    filtered.forEach((u) => {
      const key = String(u.machine || "other");
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(u);
    });
    groups.forEach((items, machine) => {
      blocks.push(h_flex().w_full().min_w(0).px(LAYOUT.rowX).pt(16).pb(4).gap(8).items_center()
        .child(mono(div().text_size(10.5).font_weight(500).line_height("15px").text_color(t.dim).child(String(machine).toUpperCase())))
        .child(this.sectionCount(t, items.length)));
      blocks.push(v_flex().w_full().gap(0).children(items.map((u, idx) => this.unassignedRow(u, idx, t, cx))));
    });
    blocks.push(note);
    return blocks;
  }

  unassignedRow(u, idx, t, cx) {
    const tone = toneColor(t, memberTone(u.status));
    const status = u.status === "other" ? this.L("v2.pool.other") : statusText(u.status, this.locale);
    const tip = this.L("unassigned.tip", { address: u.address || "", agent: u.agent || "-", status });
    const mode = this.viewportMode();
    const baseId = uniqueDomId("pc-un", `${u.address || idx}:${idx}`);
    return h_flex().id(baseId).w_full().min_h(44).flex_none()
      .px(LAYOUT.rowX).py(8).gap(mode === "narrow" ? 10 : 18).items_center().border_b_1().border_color(t.border)
      .cursor_pointer().hover((s) => s.bg(t.hover))
      .tooltip(tip)
      .on_click((_e, ecx) => this.openTerminal(u, ecx))
      .child(h_flex().flex_1().min_w(0).gap(4).items_center()
        .child(div().min_w(0).truncate().text_size(13).line_height("19px").text_color(t.dim).child(u.space || "\u2014"))
        .child(div().flex_none().text_size(12).line_height("18px").text_color(t.dim).child("/"))
        .child(div().min_w(0).truncate().text_size(13).line_height("19px").text_color(t.foreground)
          .child(u.tab || u.where || u.address || this.L("unassigned.untitled"))))
      .when(mode !== "narrow", (el) => el.child(mono(div().w(140).flex_none().min_w(0).truncate().text_size(12).line_height("18px")
        .text_color(t.dim).child(u.agent || "-"))))
      .child(h_flex().w(90).flex_none().gap(7).items_center()
        .child(div().flex_none().size(6).rounded(99).bg(tone))
        .child(div().min_w(0).truncate().text_size(12).line_height("18px").text_color(tone).child(status)))
      .child(h_flex().w(110).flex_none().justify_end()
        .child(this.textButton(t, uniqueDomId("pc-pool-open", `${u.address || idx}:${idx}`), this.L("v2.pool.openTerminal"), (_e, ecx) => this.openTerminal(u, ecx))));
  }

  locField(obj, key) {
    if (!obj) return "";
    if (this.locale === "zh") {
      const zh = obj[`${key}Zh`];
      if (zh) return zh;
    }
    return obj[key] || "";
  }

  // Trigger for the anchored status dropdown; Popover owns the press/anchoring/dismissal.
  lifecycleButton(t, life) {
    return h_flex().id("pc-lifecycle-button").h(28).flex_none().rounded(6).px(8).gap(4).items_center().cursor_pointer()
      .when(this.statusMenuOpen, (el) => el.bg(t.hover))
      .hover((s) => s.bg(t.hover)).tooltip(this.L("v2.lifecycle.menu"))
      .child(div().flex_none().size(5).rounded(99).bg(lifecycleTone(t, life)))
      .child(div().text_size(12).font_medium().line_height("18px").text_color(t.dim).child(this.L(`v2.lifecycle.${life}`)))
      .child(div().text_size(12).line_height("18px").text_color(t.dim).child("▾"));
  }

  // A fixed 244px anchored dropdown (HTML .status-pop) pinned below the status
  // button's right edge. It never takes full page width or pushes the page down.
  lifecycleMenu(t, d, cx) {
    const info = pipelineInfo(d);
    const current = lifecycleOf(d);
    return v_flex().id("pc-lifecycle-menu").w(244).p(8).gap(2).rounded(12)
      .border_1().border_color(t.input).bg(t.raised).shadow_lg()
      .child(mono(div().px(9).pt(4).pb(4).text_size(10).font_weight(500).line_height("14px").text_color(t.dim)
        .child(this.L("v2.lifecycle.menu").toUpperCase())))
      .children(["active", "paused", "done"].map((key) => {
        const disabled = key === "done" && current !== "done" && !info.allDone;
        return h_flex().id(`pc-lifecycle-${key}`).w_full().min_w(0).rounded(7).px(9).py(8).gap(8).items_center()
          .when(key === current, (el) => el.bg(t.hover))
          .when(!disabled, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)))
          .when(disabled, (el) => el.opacity(0.42))
          .on_click((_e, ecx) => { if (!disabled) this.setLifecycle(key, ecx); })
          .child(div().flex_none().size(5).rounded(99).bg(lifecycleTone(t, key)))
          .child(div().flex_none().text_size(13.5).font_medium().line_height("19px").text_color(t.foreground)
            .child(this.L(`v2.lifecycle.${key}`)))
          .child(h_flex().flex_1().min_w(0).justify_end()
            .child(div().min_w(0).truncate().text_size(10.5).line_height("15px").text_color(t.dim)
              .child(this.L(disabled ? "v2.lifecycle.blockedhint" : `v2.lifecycle.hint.${key}`))))
          .when(key === current, (el) => el.child(div().flex_none().text_size(11.5).line_height("16px").text_color(t.accent).child("✓")));
      }));
  }

  // The status menu is anchored to its trigger via GPUI Popover (content layer,
  // window-clamped, outside-press/Escape closes) — identical on every project,
  // tab, name length and viewport width.
  lifecycleControl(t, d, life, cx) {
    return Popover.new("pc-lifecycle-popover").anchor("top_right")
      .open(this.statusMenuOpen)
      .overlay_closable(true)
      .on_open_change((open, ecx) => { this.statusMenuOpen = open; ecx.notify(); })
      .trigger(this.lifecycleButton(t, life))
      .content(this.lifecycleMenu(t, d, cx));
  }

  projectHeaderBlocks(t, p, d, cx) {
    const data = d || p;
    const life = lifecycleOf(data);
    const waiting = Array.isArray(d?.items) ? d.items.length : Number(p.pending) || 0;
    const blocks = [];
    const titleLine = h_flex().w_full().min_w(0).gap(12).items_center()
      .child(div().flex_1().min_w(0).truncate().text_size(48).font_weight(600).line_height("52px").text_color(t.foreground)
        .child(data.name || p.name))
      .when(waiting > 0, (el) => el.child(h_flex().flex_none().h(24).rounded(99).border_1().border_color(t.blocked)
        .px(8).gap(6).items_center()
        .child(div().size(5).rounded(99).bg(t.blocked))
        .child(div().text_size(12).font_medium().line_height("18px").text_color(t.blocked)
          .child(this.L("v2.project.waitingChip", { n: waiting })))));
    const actions = h_flex().flex_none().gap(8).items_center().flex_wrap()
      .child(div().text_size(12).line_height("18px").text_color(t.dim).child(this.L("v2.lifecycle.status")))
      .child(this.lifecycleControl(t, d, life, cx))
      .child(this.actionButton(t, "pc-add-waiting", `＋ ${this.L("v2.project.addWaiting")}`,
        (_e, ecx) => this.openNewWaiting(ecx)))
      .child(this.actionButton(t, "pc-edit-project", this.L("v2.project.edit"),
        (_e, ecx) => this.openEditProject(d || p, ecx)));
    blocks.push(v_flex().id("pc-project-head").w_full().min_w(0).px(LAYOUT.rowX).pt(24).gap(12)
      .child(h_flex().w_full().min_w(0).gap(24).items_start().flex_wrap()
        .child(v_flex().flex_1().min_w(0).gap(12)
          .child(titleLine)
          .child(div().w_full().min_w(0).max_w(780).text_size(15.5).line_height("23px").text_color(t.dim)
            .child(this.locField(data, "goal") || this.L("v2.hub.noGoal"))))
        .child(actions)));
    return blocks;
  }

  projectTabBar(t, d, cx) {
    const info = pipelineInfo(d);
    const ti = taskInfo(d);
    const tabs = [
      ["overview", this.L("v2.tab.overview"), null],
      ["pipeline", this.L("v2.tab.pipeline"), `${info.done}/${info.total}`],
      ["tasks", this.L("v2.tab.tasks"), `${ti.done}/${ti.total}`],
      ["agents", this.L("v2.tab.agents"), String((d.members || []).length)],
      ["activity", this.L("v2.tab.activity"), String((d.ledger || []).length)],
    ];
    return h_flex().id("pc-project-tabs").w_full().min_w(0).px(LAYOUT.rowX).pt(24).gap(this.viewportMode() === "narrow" ? 16 : 24).items_center()
      .border_b_1().border_color(t.border)
      .children(tabs.map(([key, label, count]) => {
        const active = this.projectTab === key;
        return h_flex().id(`pc-ptab-${key}`).relative().h(44).flex_none().gap(8).items_center().cursor_pointer()
          .when(active, (el) => el.text_color(t.foreground))
          .when(!active, (el) => el.text_color(t.dim).hover((s) => s.text_color(t.foreground)))
          .on_click((_e, ecx) => {
            this.projectTab = key;
            this.saveRoute();
            this.statusMenuOpen = false;
            this.stageDraft = null;
            this.taskDraft = null;
            this.stageError = null;
            this.taskError = null;
            ecx.notify();
          })
          .child(div().text_size(14).when(active, (el) => el.font_medium()).child(label))
          .when(count != null, (el) => el.child(mono(div().text_size(12).line_height("18px").text_color(active ? t.accent : t.dim).child(count))))
          .when(active, (el) => el.child(div().absolute().left(0).right(0).bottom(0).h(2).bg(t.accent)));
      }));
  }

  factCell(t, label, value, first = false, tone = null) {
    return v_flex().flex_1().min_w(0).gap(6).when(!first, (el) => el.pl(16)).when(!first, (el) => el.border_l_1().border_color(t.border))
      .child(mono(div().text_size(10).font_weight(500).line_height("14px").text_color(t.dim).child(label.toUpperCase())))
      .child(div().text_size(14).font_weight(500).line_height("20px").text_color(tone || t.foreground).child(String(value)));
  }

  overviewTimeline(t, d, cx) {
    const tl = projectTimeline(d);
    const done = lifecycleOf(d) === "done";
    const facts = [];
    if (!tl.startedAt && !tl.dueAt && !tl.endedAt) {
      facts.push(div().text_size(13).line_height("20px").text_color(t.dim).child(this.L("v2.timeline.noDates")));
    } else if (done) {
      facts.push(this.factCell(t, this.L("v2.timeline.start"), tl.startedAt ? this.dateShort(tl.startedAt) : this.L("v2.timeline.notSet"), true));
      facts.push(this.factCell(t, this.L("v2.timeline.actualEnd"), tl.endedAt ? this.dateShort(tl.endedAt) : this.L("v2.timeline.notSet")));
      facts.push(this.factCell(t, this.L("v2.timeline.duration"), tl.durationDays != null
        ? dayText(tl.durationDays, "v2.timeline.days", this.locale) : this.L("v2.timeline.notSet")));
      facts.push(this.factCell(t, this.L("v2.timeline.schedule"), this.scheduleText(d) || this.L("v2.timeline.notSet"),
        false, tl.completedOnTime === false ? t.blocked : null));
    } else {
      facts.push(this.factCell(t, this.L("v2.timeline.start"), tl.startedAt ? this.dateShort(tl.startedAt) : this.L("v2.timeline.notSet"), true));
      facts.push(this.factCell(t, this.L("v2.timeline.plannedEnd"), tl.dueAt ? this.dateShort(tl.dueAt) : this.L("v2.timeline.notSet")));
      facts.push(this.factCell(t, this.L("v2.timeline.duration"), tl.elapsedDays != null
        ? dayText(tl.elapsedDays, "v2.timeline.elapsed", this.locale) : this.L("v2.timeline.notSet")));
      facts.push(this.factCell(t, this.L("v2.timeline.remaining"), this.remainingText(d) || this.L("v2.timeline.notSet"),
        false, tl.overdueDays > 0 ? t.blocked : null));
    }
    const out = [];
    out.push(h_flex().w_full().min_w(0).px(LAYOUT.rowX).gap(8).items_center()
      .child(this.sectionHeading(t, this.L("v2.timeline.title"), null))
      .child(div().flex_1())
      .child(this.textButton(t, "pc-timeline-edit", `${this.L("v2.timeline.edit")} →`,
        (_e, ecx) => this.openEditProject(d, ecx))));
    out.push(h_flex().w_full().min_w(0).px(LAYOUT.rowX).pt(16).pb(12).gap(0).items_start()
      .border_b_1().border_color(t.border).children(facts));
    if (!done && tl.progress != null) {
      const pct = Math.max(0, Math.min(100, Math.round(tl.progress * 100)));
      out.push(h_flex().w_full().min_w(0).px(LAYOUT.rowX).pt(14).gap(14).items_center()
        .child(h_flex().flex_1().h(3).rounded(99).bg(t.border).overflow_hidden()
          .child(div().h(3).rounded(99).bg(t.accent).w(`${pct}%`)))
        .child(mono(div().text_size(10.5).line_height("16px").text_color(t.dim).child(this.L("v2.timeline.progress", { pct })))));
    }
    return v_flex().id("pc-overview-timeline").w_full().min_w(0).gap(0).pt(32).children(out);
  }

  overviewPipeline(t, d, cx) {
    const info = pipelineInfo(d);
    const blocks = [];
    blocks.push(h_flex().w_full().min_w(0).px(LAYOUT.rowX).pt(32).gap(8).items_center().flex_wrap()
      .child(this.sectionHeading(t, this.L("v2.pipeline.title"), `${info.done}/${info.total}`))
      .child(div().flex_1())
      .child(this.textButton(t, "pc-overview-pipeline-link", `${this.L("v2.pipeline.manage")} →`,
        (_e, ecx) => { this.projectTab = "pipeline"; ecx.notify(); })));
    if (info.stages.length === 0) {
      blocks.push(div().px(LAYOUT.rowX).pt(14).text_size(13).line_height("20px").text_color(t.dim).child(this.L("v2.pipeline.noStages")));
      return blocks;
    }
    blocks.push(h_flex().id("pc-overview-rail").w_full().min_w(0).px(LAYOUT.rowX).pt(24).gap(0).items_start()
      .children(info.stages.map((stage, i) => {
        const isDone = stage.state === "done";
        const isCurrent = stage.state === "current";
        const last = i === info.stages.length - 1;
        const marker = isDone
          ? h_flex().size(15).flex_none().rounded(99).border_1().border_color(t.done + "73").bg(t.done + "1a")
            .items_center().justify_center()
            .child(div().text_size(9).line_height("12px").text_color(t.done).child("✓"))
          : isCurrent
            ? h_flex().size(19).flex_none().rounded(99).bg(t.accent + "38").items_center().justify_center()
              .child(div().size(10).rounded(99).bg(t.accent))
            : div().size(14).flex_none().rounded(99).border_1().border_color(t.border).bg(t.background);
        const labelColor = isCurrent ? t.foreground : t.dim;
        return v_flex().flex_1().min_w(0).gap(0).when(!last, (el) => el.pr(8))
          .child(h_flex().w_full().items_center()
            .child(marker)
            .when(!last, (el) => el.child(div().flex_1().h(1).ml(4).mr(0).bg(isDone ? t.done + "47" : t.border))))
          .child(div().min_w(0).truncate().pt(10).text_size(12).line_height("16px")
            .when(isCurrent, (el) => el.font_medium()).text_color(labelColor).child(this.locField(stage, "name")));
      })));
    if (info.current) {
      const cur = info.current;
      const members = Array.isArray(d.members) ? d.members : [];
      const owner = cur.role && members.some((m) => m.role === cur.role) ? cur.role : "";
      const summary = this.locField(cur, "summary") || this.L("v2.pipeline.noDescription");
      blocks.push(h_flex().id("pc-overview-current").w_full().min_w(0).px(LAYOUT.rowX).pt(24).gap(24).items_start()
        .child(v_flex().flex_1().min_w(0).gap(0)
          .child(mono(div().text_size(10.5).font_weight(500).line_height("14px").text_color(t.dim)
            .child(this.L("v2.pipeline.currentStage").toUpperCase())))
          .child(div().pt(7).text_size(17).font_weight(580).line_height("22px").text_color(t.foreground)
            .child(this.locField(cur, "name")))
          .child(div().w_full().min_w(0).max_w(720).pt(4).text_size(12.5).line_height("19px").text_color(t.dim)
            .child(summary)))
        .child(v_flex().flex_none().items_end().gap(10).pt(1)
          .when(Boolean(owner), (el) => el.child(h_flex().gap(8).items_center()
            .child(mono(div().text_size(10).line_height("14px").text_color(t.dim).child(this.L("v2.pipeline.owner").toUpperCase())))
            .child(div().text_size(12).line_height("18px").text_color(t.dim).child(owner))))
          .child(mono(div().text_size(10.5).line_height("16px").text_color(t.dim)
            .child(this.L("v2.pipeline.doneCount", { done: info.done, total: info.total }))))));
    } else if (info.allDone) {
      blocks.push(div().id("pc-overview-alldone").w_full().min_w(0).px(LAYOUT.rowX).pt(24).text_size(13).line_height("20px")
        .text_color(t.dim).child(this.L("v2.pipeline.allDone")));
    } else {
      blocks.push(div().id("pc-overview-noactive").w_full().min_w(0).px(LAYOUT.rowX).pt(24).text_size(13).line_height("20px")
        .text_color(t.dim).child(this.L("v2.pipeline.noActive")));
    }
    return blocks;
  }

  itemBlocks(t, cx) {
    const it = this.item;
    if (!it) return [];
    const blocks = [];

    blocks.push(h_flex().id("pc-item-back").px(LAYOUT.rowX).gap(4).items_center().cursor_pointer()
      .hover((s) => s.opacity(0.8)).on_click((_e, ecx) => this.backFromItem(ecx))
      .child(div().text_size(12).line_height("18px").text_color(t.dim).child("←"))
      .child(div().text_size(12).line_height("18px").text_color(t.dim)
        .child(this.itemFrom === "project" ? this.L("item.backProjects") : this.L("item.backWaiting"))));

    blocks.push(h_flex().h(18).gap(8).items_center().w_full().min_w(0).px(LAYOUT.rowX)
      .child(this.kindChip(t, it.kind))
      .child(div().min_w(0).truncate().text_size(12).line_height("18px").text_color(t.dim).child(it.project))
      .when(Boolean(it.id), (el) => el.child(mono(div().flex_none().text_size(12).line_height("18px")
        .text_color(t.dim).child(String(it.id)))))
      .child(div().flex_1())
      .when(Boolean(it.ts), (el) => el.child(mono(div().flex_none().text_size(12).line_height("18px")
        .text_color(t.dim).child(formatAge(it.ts))))));

    blocks.push(div().w_full().min_w(0).px(LAYOUT.rowX).text_size(40).font_weight(600).line_height("46px").child(it.summary || ""));

    if (this.recorded) {
      blocks.push(this.recordedBlock(t, cx));
      return blocks;
    }
    if (!this.itemPresent) {
      blocks.push(v_flex().id("pc-item-gone").w_full().rounded(LAYOUT.cardRadius).bg(t.surface).px(LAYOUT.cardPadX).py(12).gap(8)
        .child(div().text_size(14).font_semibold().child(this.L("item.gone")))
        .child(div().w_full().min_w(0).text_size(12).line_height("18px").text_color(t.dim).child(this.L("item.goneHint")))
        .child(h_flex().gap(0).items_center()
          .child(this.actionButton(t, "pc-gone-back", this.L("item.back"), (_e, ecx) => this.backFromItem(ecx)))));
      return blocks;
    }

    if (!isActionable(it)) {
      blocks.push(v_flex().id("pc-item-unactionable").w_full().rounded(LAYOUT.cardRadius).bg(t.surface).px(LAYOUT.cardPadX).py(12).gap(8)
        .child(div().text_size(14).font_semibold().child(this.L("item.unactionable")))
        .child(div().w_full().min_w(0).text_size(12).line_height("18px").text_color(t.dim)
          .child(this.L("item.unactionableHint")))
        .child(h_flex().gap(4).flex_wrap().items_center()
          .child(this.actionButton(t, "pc-unactionable-project", this.L("item.openProject"),
            (_e, ecx) => { const p = this.projectForName(it.project); if (p) this.openProject(p.slug, ecx); },
            { primary: true }))
          .child(this.actionButton(t, "pc-unactionable-back", this.L("item.back"),
            (_e, ecx) => this.backFromItem(ecx)))));
      return blocks;
    }

    const opts = it.options || [];
    if (opts.length > 0) {
      blocks.push(v_flex().id("pc-options").w_full().gap(LAYOUT.cardGap).pt(12)
        .children(opts.map((opt, idx) => this.optionRow(it, opt, idx, t, cx))));
    }

    blocks.push(v_flex().w_full().pt(12).gap(8)
      .child(div().px(LAYOUT.rowX).text_size(12).line_height("18px").text_color(t.dim)
        .child(opts.length > 0 ? this.L("item.noteLabelOptions") : this.L("item.noteLabelFree")))
      .child(this.inputField(t, this.noteInput)));

    const note = this.noteText.trim();
    let choice = this.pendingChoice || "";
    let finalNote = note;
    if (!choice && note && opts.length > 0) choice = this.L("item.other");
    if (!choice && note && opts.length === 0) {
      choice = note;
      finalNote = "";
    }
    const canRecord = Boolean(choice) && !this.recording;
    const preview = choice
      ? this.L("item.preview", { choice, note: finalNote ? this.L("item.previewNote", { note: finalNote }) : "" })
      : "";

    if (this.recordError) {
      blocks.push(div().px(LAYOUT.rowX).text_size(12).line_height("18px").text_color(t.blocked).child(this.L("item.recordError", { error: this.recordError })));
    }
    if (preview) {
      blocks.push(div().id("pc-record-preview").px(LAYOUT.rowX).text_size(14).line_height("20px").text_color(t.dim).child(preview));
    }
    blocks.push(h_flex().px(LAYOUT.rowX).gap(8).items_center().flex_wrap()
      .child(this.actionButton(t, "pc-record", this.recording ? this.L("item.saving") : recordLabel(it.kind, this.locale),
        (_e, ecx) => this.recordDecision(choice, finalNote, ecx), { primary: true, disabled: !canRecord || this.recording }))
      .child(div().text_size(12).line_height("18px").text_color(t.dim)
        .child(this.L("item.safety"))));

    return blocks;
  }

  optionRow(item, option, idx, t, cx) {
    const chosen = this.pendingChoice === option;
    const id = uniqueDomId("pc-option", `${item.id || itemKey(item)}:${idx}`);
    return h_flex().id(id).w_full().min_h(44).flex_none().rounded(9)
      .bg(chosen ? t.selected : t.surface)
      .when(!chosen, (el) => el.hover((s) => s.bg(t.hover)))
      .px(LAYOUT.rowX).py(8).gap(12).items_center().cursor_pointer()
      .on_click((_e, ecx) => {
        this.pendingChoice = chosen ? null : option;
        ecx.notify();
      })
      .child(h_flex().size(24).rounded(6).flex_none().justify_center().items_center().bg(t.raised)
        .text_size(12).font_medium().line_height("18px").text_color(chosen ? t.foreground : t.dim).child(optionLetter(idx)))
      .child(div().flex_1().min_w(0).text_size(14).line_height("20px").text_color(t.foreground).child(option))
      .when(chosen, (el) => el.child(div().flex_none().text_size(15).text_color(t.foreground).child("✓")));
  }

  recordedBlock(t, cx) {
    const rec = this.recorded;
    const it = this.item;
    const project = this.projectForName(it.project);
    const copyText = verdictText(it, rec.choice, rec.note, this.locale);
    return v_flex().id("pc-recorded").w_full().gap(LAYOUT.blockGap)
      .child(h_flex().w_full().rounded(LAYOUT.cardRadius).bg(t.surface)
        .px(LAYOUT.cardPadX).py(12).gap(8).items_start()
        .child(div().flex_none().text_size(15).text_color(t.dim).child("✓"))
        .child(v_flex().flex_1().min_w(0).gap(4)
          .child(div().text_size(14).font_semibold().line_height("20px").child(this.L("recorded.title")))
          .child(h_flex().min_w(0).gap(6).items_center()
            .child(mono(div().text_size(12).line_height("18px").text_color(t.dim).child(it.id || this.L("recorded.fallback"))))
            .child(div().flex_none().text_size(12).line_height("18px").text_color(t.dim).child("="))
            .child(div().min_w(0).truncate().text_size(14).line_height("20px").text_color(t.foreground).child(rec.choice)))
          .when(Boolean(rec.note), (el) => el.child(div().text_size(14).line_height("20px").text_color(t.dim).child(this.L("recorded.note", { note: rec.note }))))
          .child(div().text_size(12).line_height("18px").text_color(t.dim).child(this.L("recorded.noteHint")))))
      .child(h_flex().pl(LAYOUT.rowX).gap(4).flex_wrap().items_center()
        .when(Boolean(project), (el) => el.child(this.actionButton(t, "pc-recorded-project", this.L("recorded.openProject"),
          (_e, ecx) => this.openProject(project.slug, ecx), { primary: true })))
        .child(this.actionButton(t, "pc-copy-verdict", this.copied ? this.L("recorded.copied") : this.L("recorded.copy"),
          (_e, ecx) => {
            ecx.write_to_clipboard(copyText);
            this.copied = true;
            ecx.notify();
          }))
        .child(this.actionButton(t, "pc-recorded-inbox", this.L("recorded.backWaiting"),
          (_e, ecx) => this.go("inbox", ecx))));
  }

  multilineText(text, t) {
    const lines = String(text || "").split("\n");
    return v_flex().w_full().min_w(0).gap(4).children(lines.map((line) =>
      div().w_full().min_w(0).min_h(20).text_size(14).line_height("20px").text_color(t.foreground).child(line || " ")));
  }

  render(cx) {
    // The Projects sidebar asks for one project by shared state. Take it in a task,
    // not in the draw: only one copy gets it, and the stale-request guard is short.
    if (shared(SIDEBAR_REQUEST_KEY)) cx.spawn(async (acx) => {
      await acx.sleep(0);
      const request = shared(SIDEBAR_REQUEST_KEY);
      if (!request) return;
      const at = Number(request.at ?? 0);
      if (!at || Date.now() - at > 15000) { setShared(SIDEBAR_REQUEST_KEY, null); return; }
      if (!this.data) return;
      setShared(SIDEBAR_REQUEST_KEY, null);
      const slug = String(request.slug ?? "");
      if (this.data.projects?.some((p) => p.slug === slug)) this.openProject(slug, acx);
    });
    const t = readableTheme(theme());
    return v_flex().id("project-console").size_full().min_h(0).overflow_hidden()
      .bg(t.background).text_color(t.foreground).text_size(14)
      .on_size_change((size, ecx) => {
        const zoom = Number(settings()?.zoom) || 1;
        const width = Math.round((Number(size?.width) || 0) / zoom);
        if (width > 0 && width !== this.viewportWidth) {
          this.viewportWidth = width;
          ecx.notify();
        }
      })
      .child(this.header(t, cx))
      .child(this.content(t, cx));
  }
}

// Screens and actions live in focused modules; attach them to this View so call sites
// stay unchanged and each file remains readable on its own.
Object.assign(ProjectConsole.prototype, actionMethods, projectViewMethods, formViewMethods);
