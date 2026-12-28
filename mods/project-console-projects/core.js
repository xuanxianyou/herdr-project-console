// Pure helpers for the Projects sidebar section. Kept free of Herdr imports so
// node can test the ordering/counting without loading the window runtime.

export const LIFECYCLE_ORDER = ["active", "paused", "done"];

export function lifecycleOf(project) {
  const life = String(project?.lifecycle ?? "").toLowerCase();
  return LIFECYCLE_ORDER.includes(life) ? life : "active";
}

export function agentCount(project) {
  return Array.isArray(project?.members) ? project.members.length : 0;
}

// A Space is a machine-scoped place, not just a display name.
export function spaceCount(project) {
  const spaces = new Set();
  for (const member of project?.members ?? []) {
    if (!member || !member.space) continue;
    spaces.add(`${member.machine ?? ""}\u0000${member.space}`);
  }
  return spaces.size;
}

// Active first, then paused, then done. Equal states keep mctl's order.
export function orderedProjects(projects) {
  const rank = (project) => LIFECYCLE_ORDER.indexOf(lifecycleOf(project));
  return (Array.isArray(projects) ? projects : [])
    .map((project, index) => ({ project, index }))
    .sort((a, b) => rank(a.project) - rank(b.project) || a.index - b.index)
    .map(({ project }) => project);
}

// The readable half of a member row: the agent, then the machine-scoped Space it
// occupies. "machine-a/Atlas" keeps two same-named Spaces on different machines apart.
export function memberWhere(member) {
  const machine = String(member?.machine ?? "").trim();
  const space = String(member?.space ?? "").trim();
  if (machine && space) return `${machine}/${space}`;
  return space || machine;
}

export function memberRole(member) {
  return String(member?.role ?? member?.tab ?? member?.agent ?? member?.address ?? "").trim();
}

export function memberDetail(member) {
  return [String(member?.agent ?? "").trim(), memberWhere(member)].filter(Boolean).join(" \u00b7 ");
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
