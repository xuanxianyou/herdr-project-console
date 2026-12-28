// Small shared constants and display helpers for Project Console.

import { LOCAL_MACHINE } from "./console-core.js";

export const DEFAULT_MCTL = "mctl";
export const ROUTE_KEY = "project-console.route.v1";
export const SIDEBAR_REQUEST_KEY = "project-console.sidebarRequest";
export const CURRENT_PROJECT_KEY = "project-console.currentProject";
export const POLL_MS = 4000;
export const DETAIL_TIMEOUT_MS = 10000;
export const MONO = "JetBrains Mono";
export const mono = (el) => el.font_family(MONO);

export function toneColor(t, name) {
  return t?.[name] ?? t?.dim ?? t?.foreground;
}

export function lifecycleTone(t, life) {
  if (life === "active") return t?.done ?? t?.accent ?? t?.foreground;
  if (life === "paused") return t?.blocked ?? t?.dim;
  return t?.dim ?? t?.muted;
}

export function errorText(e, limit = 240) {
  return String(e?.message ?? e ?? "unknown error").replace(/\s+/g, " ").trim().slice(0, limit);
}

export function localMachine(machine) {
  return !machine || LOCAL_MACHINE.test(String(machine)) ? null : String(machine);
}

export function tiForStage(project, stageId) {
  const tasks = (Array.isArray(project?.tasks) ? project.tasks : []).filter((task) => task.stageId === stageId);
  const done = tasks.filter((task) => task.state === "done").length;
  return { tasks, done, total: tasks.length };
}
