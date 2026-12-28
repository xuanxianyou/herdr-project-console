// Pure helpers for project-console. No Herdr or DOM imports: easy to test.

import { t } from "./i18n.js";

export const STATE_TONE = {
  "🔴": "blocked",
  "🟡": "blocked",
  "🟢": "done",
  "⚪": "dim",
};

export const MEMBER_TONE = {
  working: "working",
  blocked: "blocked",
  error: "blocked",
  done: "done",
  idle: "dim",
  missing: "blocked",
};

// One warning color for everything that needs you (same token as the sidebar's waiting).
export const KIND_TONES = {
  decision: "blocked",
  accept: "blocked",
  deviation: "blocked",
  overdue: "blocked",
  handoff_blocked: "blocked",
  exception: "blocked",
};

// Shared layout numbers (pure, so the T3 one-page shape is testable).
export const LAYOUT = Object.freeze({
  pageWidth: 1120,
  outerX: 0,
  pageMarginX: 28,
  rowX: 14,
  headerH: 56,
  projectRowHeight: 84,
  projectRowRadius: 8,
  projectRowPadX: 12,
  projectGap: 0,
  cardRadius: 10,
  cardPadX: 16,
  cardPadY: 12,
  cardGap: 10,
  cardReviewPadY: 12,
  sectionGap: 32,
  blockGap: 12,
});

export const INBOX_GROUPS = ["act", "review"];

const EVENT_TONES = {
  brief: "accent",
  report: "working",
  "decision.resolve": "done",
  handoff: "accent",
  receipt: "done",
  note: "dim",
};

const STATUSES = new Set(["working", "blocked", "error", "done", "idle", "missing"]);

export const LOCAL_MACHINE = /^(local|mission control|this computer)$/i;

export function stateTone(state) {
  return STATE_TONE[state] ?? "dim";
}

export function memberTone(status) {
  return MEMBER_TONE[status] ?? "idle";
}

export function statusText(status, locale = "zh") {
  if (status && STATUSES.has(status)) return t(locale, `status.${status}`);
  return status ? String(status) : t(locale, "status.idle");
}

export function shortMachine(machine, locale = "zh") {
  if (!machine || LOCAL_MACHINE.test(String(machine))) return t(locale, "machine.local");
  return String(machine);
}

export function inboxGroup(kind) {
  return kind === "decision" || kind === "accept" || kind === "deviation" ? "act" : "review";
}

export function groupInbox(items, locale = "zh") {
  const list = Array.isArray(items) ? items : [];
  return INBOX_GROUPS
    .map((key) => ({ key, label: t(locale, `group.${key}`), items: list.filter((it) => inboxGroup(it?.kind) === key) }))
    .filter((g) => g.items.length > 0);
}

export function projectTone(project) {
  if (!project) return "neutral";
  if (project.state === "🔴") return "blocked";
  if (project.state === "🟡" || Number(project.pending) > 0) return "blocked";
  return "neutral";
}

// "To decide" rows (decision / accept / deviation) are the only filled cards; review rows stay flat.
export function inboxRowFilled(kind) {
  return inboxGroup(kind) === "act";
}

// A project row's one state line: neutral rows have no warning groups (the summary shows instead);
// waiting/stuck rows show the warning phrase(s) as [{word, count}] so the number can be mono data.
// Group order and wording follow the old strings; the renderer preserves English count-first order.
export function projectRowStatus(project, locale = "zh") {
  if (!project) return [];
  const pending = Number(project.pending) > 0;
  const groups = [];
  if (project.state === "🔴") groups.push({ word: t(locale, "status.blocked"), count: null });
  if (pending) groups.push({ word: t(locale, "project.pendingWord"), count: Number(project.pending) });
  return groups;
}

// Project row summary from mctl ("空闲 2 · 完成 2", "Idle 2 · Done 2") -> words + numeric counts.
// Tokens without a trailing count stay one word; a trailing note after the count is kept as suffix.
export function summaryParts(text) {
  const s = oneLine(text);
  if (!s) return [];
  return s.split(/\s*·\s*/).filter(Boolean).map((token) => {
    const m = /^(.*\S)\s+(\d+)(\s*[（(].*)?$/.exec(token);
    if (!m) return { word: token, count: null };
    const out = { word: m[1], count: Number(m[2]) };
    if (m[3]) out.suffix = m[3].trim();
    return out;
  });
}

export function recordLabel(kind, locale = "zh") {
  if (kind === "decision") return t(locale, "record.action.decision");
  if (kind === "accept") return t(locale, "record.action.accept");
  if (kind === "deviation") return t(locale, "record.action.deviation");
  return t(locale, "record.action.default");
}

export function kindMeta(kind, locale = "zh") {
  if (kind in KIND_TONES) return { label: t(locale, `kind.${kind}`), tone: KIND_TONES[kind] };
  return { label: String(kind ?? t(locale, "kind.fallback")), tone: "dim" };
}

export function kindLabel(kind, locale = "zh") {
  return kindMeta(kind, locale).label;
}

export function kindTone(kind) {
  return kindMeta(kind).tone;
}

export function isResolvable(kind) {
  return kind === "decision" || kind === "accept" || kind === "deviation";
}

export function isActionable(item) {
  return Boolean(item && item.id) && isResolvable(item.kind);
}

export function optionLetter(index) {
  let i = Math.max(0, Math.floor(Number(index) || 0)) + 1;
  let out = "";
  while (i > 0) {
    i -= 1;
    out = String.fromCharCode(65 + (i % 26)) + out;
    i = Math.floor(i / 26);
  }
  return out;
}

export function toMs(value) {
  if (value == null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const ms = Date.parse(String(value));
  return Number.isFinite(ms) ? ms : null;
}

export function formatAge(value, now = Date.now()) {
  const ms = toMs(value);
  if (ms == null) return "";
  return formatDuration(Math.max(0, Number(now) - ms));
}

export function formatDuration(ms) {
  const seconds = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = minutes / 60;
  if (hours < 48) return `${hours.toFixed(1)}h`;
  return `${(hours / 24).toFixed(1)}d`;
}

export function statusAge(member, now = Date.now()) {
  if (!member || member.status_ms == null) return "";
  return formatDuration(Number(now) - Number(member.status_ms));
}

export function formatClock(value, seconds = false) {
  const ms = toMs(value);
  if (ms == null) return "";
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return seconds ? `${hh}:${mm}:${String(d.getSeconds()).padStart(2, "0")}` : `${hh}:${mm}`;
}

export function formatStamp(value, now = Date.now()) {
  const ms = toMs(value);
  if (ms == null) return "";
  const d = new Date(ms);
  const today = new Date(now);
  const sameDay = d.getFullYear() === today.getFullYear()
    && d.getMonth() === today.getMonth()
    && d.getDate() === today.getDate();
  if (sameDay) return formatClock(ms);
  return `${d.getMonth() + 1}-${String(d.getDate()).padStart(2, "0")} ${formatClock(ms)}`;
}

// How old a snapshot may be before the header mentions its time again (no ticking clock otherwise).
export const STALE_MS = 60000;

// The quiet header note: empty while fresh and healthy; "last updated HH:MM" once the data
// is over a minute old or the last refresh failed.
export function headerNote(data, error, now = Date.now(), locale = "zh") {
  const ms = data?.time ? Date.parse(data.time) : NaN;
  const known = Number.isFinite(ms);
  const stale = known && now - ms > STALE_MS;
  if (!error && !stale) return { text: "", tone: "" };
  const time = known ? formatClock(ms) : "";
  return { text: time ? t(locale, "header.lastUpdated", { time }) : "", tone: error ? "blocked" : "muted" };
}

// Project detail's meta parts: "Goal: …" and "Stage: …", only the parts filled in.
export function projectDetailMetaParts(detail, locale = "zh") {
  const bits = [];
  if (detail?.goal) bits.push(t(locale, "detail.goalLine", { goal: detail.goal }));
  if (detail?.stage) bits.push(t(locale, "detail.stageLine", { stage: detail.stage }));
  return bits;
}

// Project detail's one meta line: "Goal: … · Stage: …", only the parts filled in.
export function projectDetailMeta(detail, locale = "zh") {
  return projectDetailMetaParts(detail, locale).join(" · ");
}

export function countSummary(projects, inbox, unassigned) {
  const list = Array.isArray(projects) ? projects : [];
  const byState = { red: 0, yellow: 0, green: 0, other: 0 };
  for (const p of list) {
    if (p.state === "🔴") byState.red += 1;
    else if (p.state === "🟡") byState.yellow += 1;
    else if (p.state === "🟢") byState.green += 1;
    else byState.other += 1;
  }
  const health = { attention: 0, waiting: 0, calm: 0 };
  for (const p of list) {
    if (p.state === "🔴") health.attention += 1;
    else if (p.state === "🟡" || Number(p.pending) > 0) health.waiting += 1;
    else health.calm += 1;
  }
  return {
    projects: list.length,
    pending: Array.isArray(inbox) ? inbox.length : 0,
    unassigned: Array.isArray(unassigned) ? unassigned.length : 0,
    ...byState,
    ...health,
  };
}

export function oneLine(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

export function eventMeta(ev, locale = "zh") {
  if (!ev) return { label: t(locale, "event.fallback"), tone: "dim", text: "" };
  const type = String(ev.type || "");
  if (type === "decision" || type === "deviation") {
    const meta = kindMeta(type === "deviation" ? "deviation" : ev.kind || "decision", locale);
    return { ...meta, text: oneLine(ev.summary || "") };
  }
  if (type === "decision.resolve") {
    const base = eventMetaFromType("decision.resolve", locale);
    const choice = oneLine(ev.choice);
    const note = oneLine(ev.note);
    const choiceText = choice ? t(locale, "event.choice", { choice }) : t(locale, "event.decided");
    return { ...base, text: [choiceText, note].filter(Boolean).join(" · ") };
  }
  if (type === "receipt") {
    const base = eventMetaFromType("receipt", locale);
    const status = oneLine(ev.status);
    const note = oneLine(ev.note);
    const known = status === "acked" || status === "done" || status === "blocked";
    const statusText = known ? t(locale, `event.receipt.${status}`) : status;
    const extra = note && note !== statusText && note !== status ? note : "";
    return {
      ...base,
      tone: status === "blocked" ? "blocked" : base.tone,
      text: [statusText || t(locale, "event.receipt.default"), extra].filter(Boolean).join(" · "),
    };
  }
  if (type === "handoff") {
    const base = eventMetaFromType("handoff", locale);
    const route = [ev.from, ev.to].filter(Boolean).join(" → ");
    return { ...base, text: [route, oneLine(ev.summary)].filter(Boolean).join(" · ") };
  }
  if (type === "brief") {
    const base = eventMetaFromType("brief", locale);
    return { ...base, text: oneLine(ev.summary || ev.goal || "") };
  }
  if (type === "report") {
    const base = eventMetaFromType("report", locale);
    return { ...base, text: oneLine(ev.summary || "") };
  }
  if (type === "note") {
    const base = eventMetaFromType("note", locale);
    const text = locale === "zh" ? (ev.text_zh || ev.text) : (ev.text || ev.text_zh);
    return { ...base, text: oneLine(text || ev.summary || "") };
  }
  return {
    label: type || t(locale, "event.fallback"),
    tone: ev.type === "deviation" ? "blocked" : "dim",
    text: oneLine(ev.summary || ev.text || ev.goal || ""),
  };
}

function eventMetaFromType(type, locale = "zh") {
  return { label: t(locale, `event.${type}`), tone: EVENT_TONES[type] ?? "dim" };
}

export function eventId(ev) {
  return oneLine(ev?.id || ev?.task || "");
}

export function itemKey(item) {
  if (!item) return "";
  return [
    item.project ?? "",
    item.kind ?? "",
    item.id ?? "",
    oneLine(item.summary ?? ""),
  ].join("\u0000");
}

export function uniqueDomId(prefix, value) {
  let hash = 2166136261;
  for (const ch of String(value ?? "")) {
    hash ^= ch.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return `${prefix}-${(hash >>> 0).toString(36)}`;
}

export function verdictText(item, choice, note, locale = "zh") {
  const lines = [
    `${kindLabel(item.kind, locale)} · ${item.project}${item.id ? ` · ${item.id}` : ""}`,
    oneLine(item.summary),
  ];
  if (choice) lines.push(t(locale, "verdict.decision", { choice }));
  if (note) lines.push(t(locale, "verdict.note", { note: oneLine(note) }));
  return lines.filter(Boolean).join("\n");
}

export function memberMeta(m, locale = "zh") {
  if (!m) return "";
  const bits = [];
  if (m.agent) bits.push(m.agent);
  const machine = shortMachine(m.machine, locale);
  bits.push(machine);
  if (m.space || m.tab) bits.push([m.space, m.tab].filter(Boolean).join(" / "));
  return bits.join(" · ");
}

export function projectMetaText(p) {
  if (!p) return "";
  const bits = [p.label || ""];
  if (p.summary) bits.push(p.summary);
  return bits.filter(Boolean).join(" · ");
}

export function lifecycleOf(project) {
  const value = project?.lifecycle;
  return value === "paused" || value === "done" ? value : "active";
}

export function pipelineInfo(project) {
  const stages = Array.isArray(project?.pipeline) ? project.pipeline : [];
  const current = stages.find((stage) => stage?.state === "current") ?? null;
  const done = stages.filter((stage) => stage?.state === "done").length;
  return {
    stages,
    current,
    next: current ? stages[stages.indexOf(current) + 1] ?? null : null,
    done,
    total: stages.length,
    allDone: stages.length > 0 && done === stages.length,
  };
}

export function taskInfo(project) {
  const tasks = Array.isArray(project?.tasks) ? project.tasks : [];
  const done = tasks.filter((task) => task?.state === "done").length;
  return { tasks, done, total: tasks.length, open: tasks.length - done };
}

export function validDateString(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
  const [year, month, day] = String(value).split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function todayDate(now = new Date()) {
  const date = now instanceof Date ? now : new Date(now);
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function dateDiffDays(from, to) {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000);
}

export function projectTimeline(project, today = todayDate()) {
  const from = validDateString(today) ? today : todayDate();
  const startedAt = validDateString(project?.startedAt) ? project.startedAt : null;
  const dueAt = validDateString(project?.dueAt) ? project.dueAt : null;
  const endedAt = validDateString(project?.endedAt) ? project.endedAt : null;
  const elapsedDays = startedAt ? Math.max(0, dateDiffDays(startedAt, from)) : null;
  const durationDays = startedAt && endedAt ? Math.max(0, dateDiffDays(startedAt, endedAt)) : null;
  const remainingDays = !endedAt && dueAt ? dateDiffDays(from, dueAt) : null;
  const plannedDays = startedAt && dueAt ? Math.max(0, dateDiffDays(startedAt, dueAt)) : null;
  let progress = null;
  if (startedAt && dueAt) {
    if (endedAt) progress = durationDays !== null && plannedDays > 0 ? Math.min(1, durationDays / plannedDays) : 1;
    else progress = plannedDays > 0 ? Math.min(1, Math.max(0, dateDiffDays(startedAt, from) / plannedDays)) : 0;
  }
  return {
    startedAt, dueAt, endedAt, elapsedDays, durationDays, remainingDays, plannedDays,
    overdueDays: remainingDays !== null && remainingDays < 0 ? -remainingDays : 0,
    progress,
    completedOnTime: endedAt && dueAt ? dateDiffDays(endedAt, dueAt) >= 0 : null,
  };
}

export const PROJECT_TABS = ["overview", "pipeline", "tasks", "agents", "activity"];

export function normalizeRoute(route) {
  if (!route || typeof route !== "object") return { view: "overview" };
  const allowed = new Set(["overview", "inbox", "unassigned", "project", "newProject"]);
  const view = allowed.has(route.view) ? route.view : "overview";
  if (view === "project" && typeof route.slug === "string" && route.slug) {
    if (PROJECT_TABS.includes(route.tab)) return { view, slug: route.slug, tab: route.tab };
    return { view, slug: route.slug };
  }
  return { view: view === "project" ? "overview" : view };
}

// HTML v3.1 hub: status composition in Team, ordered working → blocked → idle → done → other.
export const TEAM_STATUS_ORDER = ["working", "blocked", "idle", "done", "other"];
const TEAM_WORDS = {
  en: { working: "working", blocked: "blocked", idle: "idle", done: "done", other: "other" },
  zh: { working: "工作中", blocked: "阻塞", idle: "空闲", done: "已完成", other: "其他" },
};

export function teamCounts(project) {
  const counts = { working: 0, blocked: 0, idle: 0, done: 0, other: 0 };
  for (const member of project?.members ?? []) {
    const status = String(member?.status ?? "").toLowerCase();
    const key = Object.prototype.hasOwnProperty.call(counts, status) ? status : "other";
    counts[key] += 1;
  }
  return counts;
}

// "1 working · 1 idle" / "2 idle · 2 done" (en); "2 个空闲 · 2 个已完成" (zh).
export function teamLineText(project, locale = "en") {
  const members = Array.isArray(project?.members) ? project.members : [];
  if (!members.length) return "";
  const counts = teamCounts(project);
  const zh = locale === "zh";
  const words = TEAM_WORDS[zh ? "zh" : "en"];
  return TEAM_STATUS_ORDER.filter((key) => counts[key] > 0)
    .map((key) => zh ? `${counts[key]} 个${words[key]}` : `${counts[key]} ${words[key]}`)
    .join(" \u00b7 ");
}

// A day count phrase using the existing timeline keys, singular-aware in English.
export function dayText(n, key, locale = "en") {
  const value = Number(n);
  if (!Number.isFinite(value)) return "";
  const s = t(locale === "zh" ? "zh" : "en", key, { n: value });
  return locale === "zh" || value !== 1 ? s : s.replace(/\bdays\b/, "day");
}

// Responsive modes mirroring HTML v3.1's 1040 / 860 / 680px rules, applied to the
// mod pane's own width (the sidebar is a separate Herdr column).
export function layoutMode(width) {
  const w = Number(width);
  if (!Number.isFinite(w) || w <= 0) return "wide";
  if (w < 680) return "narrow";
  if (w < 860) return "compact";
  if (w < 1040) return "medium";
  return "wide";
}

// Theme colours are hex strings; these helpers keep the mod's secondary/status
// tokens readable on every theme without hard-coding a palette. They are a
// no-op on the default catppuccin-frappe-sidebar tokens (all already >= 4.5:1).
const HEX6 = /^#([0-9a-fA-F]{6})$/;
function rgbOf(value) {
  const m = HEX6.exec(String(value ?? "").trim());
  if (!m) return null;
  return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
}
function hexOf(rgb) {
  return "#" + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
}
export function relativeLuminance(value) {
  const rgb = rgbOf(value);
  if (!rgb) return null;
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrastRatio(a, b) {
  const la = relativeLuminance(a), lb = relativeLuminance(b);
  if (la == null || lb == null) return null;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
export function mixHex(a, b, t) {
  const ra = rgbOf(a), rb = rgbOf(b);
  if (!ra || !rb) return a;
  const k = Math.max(0, Math.min(1, Number(t) || 0));
  return hexOf(ra.map((v, i) => v + (rb[i] - v) * k));
}
// Blend `color` toward `anchor` until it reaches `min` contrast on `bg`.
export function ensureContrast(color, bg, anchor, min = 4.5) {
  if (!rgbOf(color) || !rgbOf(bg) || !rgbOf(anchor)) return color;
  if ((contrastRatio(color, bg) ?? 0) >= min) return color;
  if ((contrastRatio(anchor, bg) ?? 0) < min) return contrastRatio("#000000", bg) >= contrastRatio("#ffffff", bg) ? "#000000" : "#ffffff";
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if ((contrastRatio(mixHex(color, anchor, mid), bg) ?? 0) >= min) hi = mid;
    else lo = mid;
  }
  return mixHex(color, anchor, hi);
}
// Returns a copy of the theme tokens whose secondary/status text tokens meet
// WCAG AA contrast on the theme's own background. Dark themes blend toward the
// theme foreground; light themes blend toward black (keeping hue).
export function readableTheme(t) {
  if (!t || typeof t !== "object") return t;
  const bgLum = relativeLuminance(t.background);
  const fgOk = Boolean(rgbOf(t.foreground));
  if (bgLum == null || !fgOk) return t;
  const bg = rgbOf(t.background), fg = rgbOf(t.foreground);
  if (bg.every((v, i) => v === fg[i])) return t;
  const anchor = bgLum > 0.45 ? "#000000" : t.foreground;
  const out = { ...t };
  for (const name of ["dim", "muted", "blocked", "done", "working", "accent", "idle"]) {
    if (typeof t[name] === "string") {
      out[name] = ensureContrast(t[name], t.background, anchor, name === "muted" ? 4.0 : 4.5);
    }
  }
  // Icons sit on raised tiles (folder tile 18px, same as paddock's t.muted):
  // make sure the muted foreground stays legible on that surface too.
  if (typeof out.muted === "string" && typeof t.raised === "string") {
    out.muted = ensureContrast(out.muted, t.raised, anchor, 4.5);
  }
  return out;
}
