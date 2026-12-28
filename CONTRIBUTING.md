# Contributing

The source of truth lives in `mods/`. The copies under `~/.config/herdr-app/mods/`
are installed artifacts and are replaced by copying the source.

```sh
npm test
herdr-app check mods/project-console
herdr-app check mods/project-console-projects
```

Keep behaviour changes covered by the existing plain-Node test suite. `main.js` is the Herdr view shell; `console-actions.js`, `console-project-views.js`
and `console-form-views.js` are method modules mixed into the view prototype;
`console-shared.js` holds shared helpers, and `console-core.js` / `core.js` hold pure
helpers that can be tested without a window. In production code use Herdr `theme()` tokens (through
`readableTheme` for secondary text) and never a hard-coded user path. `mctl` is
found through `PATH` or the layout block’s `props.mctlPath`.

`Herdr` mods run in a QuickJS host: no Node built-ins in `mods/*/main.js`, no DOM.
Do not commit local backups, screenshots or private data.
