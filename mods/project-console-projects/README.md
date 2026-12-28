# project-console-projects

A Herdr sidebar block showing Mission Control's projects. It is designed to sit above
the native **Spaces** and **Agents** sections and reads project data from
`mctl proj ls --json`; it never writes project data and does not replace those mods.

## Install

Requires Herdr App, `mctl` on `PATH` (or the layout block `props.mctlPath=/path/to/mctl`), and
Herdr's `paddock` / `mark-agents-unread` modules for the other two sections.

```sh
cp -R mods/project-console mods/project-console-projects ~/.config/herdr-app/mods/
herdr-app check ~/.config/herdr-app/mods/project-console-projects
```

Put a `project-console-projects` block in a layout's `sidebar-lists` column, above
`spaces` and `agents`. `mod.json` exposes it as a `place: "none"` block; mounting it
is a layout decision, not a side effect.

## Behaviour

- Polls `mctl proj ls --json` every 4 seconds; projects are ordered active → paused → done.
- Each 30px row shows a fold chevron, a folder icon, the project name, a lifecycle
  dot and `Active · N agents · M spaces`. Clicking a row opens that project in the
  Project Console tab (creating the configured tab when needed).
- A project expands locally to its Agents (role, agent / machine / space, live
  status). Clicking a member focuses its pane or opens its terminal. The folder
  icon and chevron toggle the same expansion; this does not filter other sections.
- Its own section header can collapse to a 30px header. It remembers the pre-collapse
  layout weight and restores it on reopen. Other sidebar modules are not patched by
  this repository; the section state keys are generic if you choose to reuse them.
- The section header is not a button that opens the Console. Rows do that.
- Below 160px the sidebar rail shows the project count only.
- UI language follows `props.locale`, shared `ui.locale`, or the system language.

`mctl` is read with `MCTL_LANG=zh|en`. Caller-supplied env (`MCTL_ROOT`, `HC_BIN`, …)
is reserved for UI QA/deep links and never modifies the project registry itself.

## Files

| File | Purpose |
|---|---|
| `main.js` | Herdr view, row and member rendering, shared navigation requests |
| `core.js` | pure helpers: ordering, counts, lifecycle, theme contrast |
| `i18n.js` | English / Chinese strings |
| `README.md` | this file |

Shared navigation keys: `project-console.sidebarRequest` (one-shot project request)
and `project-console.currentProject` (the current selection). Section collapse uses
`sidebar.sections.folded` and `sidebar.sections.weights`.
