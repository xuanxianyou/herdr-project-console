# project-console

A full-pane Herdr module for Mission Control: projects are the primary object and
agents are resources. It is a reading and decision surface over the local `mctl`
data; it is not another store.

## Requirements / install

- Herdr App with the built-in `gpui-kit` / `gpui-base` host modules.
- `mctl` on `PATH`; override with the layout block `props.mctlPath=/path/to/mctl` if needed.
- This module reads and validates with `exec`; its project writes call the existing
  `mctl proj …` commands. There is no direct file write to project data.

```sh
cp -R mods/project-console ~/.config/herdr-app/mods/project-console
herdr-app check ~/.config/herdr-app/mods/project-console
herdr-app do tab.new '{"name":"项目","mod":"project-console"}'
```

The sidebar **Projects** section is a separate mod,
[`project-console-projects`](../project-console-projects/README.md). It writes the
project request shared keys and selects this tab. The optional `project-console-launcher`
is not used by the current layout.

## Views

- **Portfolio**: quiet/waiting status line, lifecycle filters and a project table
  (goal, pipeline, timeline, team, status). `New project` is in the header.
- **Project workspace**: `Overview · Pipeline · Tasks · Agents · Activity`.
  - Timeline facts and progress, current stage, waiting items when present.
  - Stages and tasks can be added/edited/completed through the supported state
    transitions; Done requires all stages complete.
  - Agents shows roles, messages, terminal shortcuts, add/replace/remove roles
    from the live agent pool.
  - Activity is the project ledger, newest first.
- **Status** is active / paused / done in a popover. Reopening a stage of a Done
  project returns it to active. Every write goes through `mctl` so validation and
  ledger rules stay in one place.
- **Inbox / Agent pool** are the top-level routes for decisions and unassigned
  live agents. Project messages use an explicit two-step confirmation.
- **Theme / layout**: all colours come from Herdr's `theme()`; `readableTheme`
  raises secondary/status text to WCAG AA against theme surfaces without changing
  foreground or backgrounds. Layout follows the 1120px content column and the
  1040 / 860 / 680px breakpoints; the sidebar and page both follow light/dark.

The module is deliberately dependency-free: DOM-free GPUI elements and plain
QuickJS/ES modules. All timestamps and current project data come from `mctl`.

## Code map

| File | Purpose |
|---|---|
| `main.js` | the Herdr `View`; state, loading, base widgets and render |
| `console-actions.js` | state-changing `mctl` actions (mixed into the View) |
| `console-project-views.js` | workspace blocks: overview, pipeline, tasks, agents, activity |
| `console-form-views.js` | new/edit/waiting/member/compose form blocks |
| `console-shared.js` | shared constants and small rendering helpers |
| `console-core.js` | pure data/formatting/theme helpers (unit-tested) |
| `i18n.js` | English / Chinese strings |
| `mod.json` / `jsconfig.json` | Herdr module metadata / editor config |
| `README.md` | install, UI and data notes |

`mctl` invocations receive `MCTL_LANG=zh|en` for mctl's own labels only. The
optional `props.env` is a QA/deep-link mechanism for isolated data (`MCTL_ROOT`,
`HC_BIN`) and is not used by normal navigation. The module's tests use a mocked
`exec`; see the repository `tests/` directory.

## Development

```sh
npm test                                # node --test tests/*.test.mjs
herdr-app check mods/project-console    # after editing, also check installed copy
```

Changes are developed under `mods/` and installed by copying to
`~/.config/herdr-app/mods/`. Do not edit the installed copy directly. See the
repository README for the full test/verification loop.
