// Small pure i18n helper for the Projects sidebar section.
// No Herdr imports, so node can test it. English is the safe default; Chinese
// follows the first preferred system language, like the other sidebar mods.

export const LOCALES = ["en", "zh"];
export const DEFAULT_LOCALE = "en";

export const DICTS = {
  "zh": {
    "projects.title": "项目",
    "projects.tip": "打开项目控制台",
    "projects.open": "打开项目",
    "projects.empty": "还没有项目。",
    "projects.loading": "正在加载项目…",
    "projects.error": "项目列表暂时不可用。",
    "lifecycle.active": "进行中",
    "lifecycle.paused": "已暂停",
    "lifecycle.done": "已完成"
  },
  "en": {
    "projects.title": "Projects",
    "projects.tip": "Open Project Console",
    "projects.open": "Open project",
    "projects.empty": "No projects yet.",
    "projects.loading": "Loading projects…",
    "projects.error": "Projects are unavailable.",
    "lifecycle.active": "Active",
    "lifecycle.paused": "Paused",
    "lifecycle.done": "Done"
  }
};

Object.assign(DICTS.zh, {
  "projects.showAgents": "\u663e\u793a Agent",
  "projects.hideAgents": "\u9690\u85cf Agent",
  "projects.noMembers": "\u8fd9\u4e2a\u9879\u76ee\u8fd8\u6ca1\u6709 Agent\u3002",
  "projects.openMember": "\u6253\u5f00\u7ec8\u7aef",
});
Object.assign(DICTS.en, {
  "projects.showAgents": "Show agents",
  "projects.hideAgents": "Hide agents",
  "projects.noMembers": "No agents in this project.",
  "projects.openMember": "Open terminal",
});

export function localeFromTag(tag) {
  const s = String(tag ?? "").trim().toLowerCase();
  if (!s) return null;
  return s.startsWith("zh") ? "zh" : "en";
}

export function localeFromLanguages(languages) {
  const list = Array.isArray(languages) ? languages : [];
  return localeFromTag(list[0]) ?? DEFAULT_LOCALE;
}

export function parseAppleLanguages(text) {
  const s = String(text ?? "");
  const quoted = [...s.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  if (quoted.length) return localeFromTag(quoted[0]) ?? DEFAULT_LOCALE;
  const tokens = s.replace(/[(),;]/g, " ").split(/\s+/).map((x) => x.replace(/^["']|["']$/g, "")).filter(Boolean);
  const first = tokens.find((x) => /^[A-Za-z]{2,3}([-_][A-Za-z0-9]+)*$/.test(x));
  return (first && localeFromTag(first)) || DEFAULT_LOCALE;
}

export function detectLocale() {
  try {
    if (typeof Intl !== "undefined" && Intl.DateTimeFormat) {
      const loc = Intl.DateTimeFormat().resolvedOptions().locale;
      return localeFromTag(loc);
    }
  } catch {}
  return null;
}

export function t(locale, key, vars) {
  const dict = DICTS[locale === "zh" ? "zh" : "en"];
  let s = dict[key];
  if (s === undefined) s = DICTS.en[key];
  if (s === undefined) return key;
  return String(s).replace(/\{(\w+)\}/g, (_, k) => (vars && vars[k] != null ? String(vars[k]) : `{${k}}`));
}

export function countLabel(locale, count, kind) {
  const n = Number(count) || 0;
  if (locale === "zh") return `${n} 个 ${kind === "agent" ? "Agent" : "Space"}`;
  const noun = kind === "agent" ? "agent" : "space";
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}
