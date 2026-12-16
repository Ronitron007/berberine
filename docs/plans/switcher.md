# Plan for the widget switcher `switcher.plan`

This plan implements `docs/specs/switcher.md`. The process is `widget_mvp.plan.process`.

## Units `switcher.plan.units`

| Unit | Change | Check | Mutant that must fail the check | Needs |
|---|---|---|---|---|
| `sw.panel` | `switcher.keys` with the default keys only, `switcher.list`, `switcher.window`, `switcher.flow`, and `switcher.pick`. The unit adds `switcher.md` (`switcher`) to `head.map` in `CLAUDE.md`. | `corepack pnpm exec vitest run apps/desktop/tests` runs `berberine-switcher.spec.ts`. The list must follow the last focus, start the selection on the second item, wrap at each end, and leave out a hidden widget and `main`. `DSH_SMOKE_SWITCHER=1 node tools/smoke-desktop.mjs` calls the handler of the next key in Electron main and sends key events into the switcher page with `sendInputEvent`. With two widgets, a press and a release must pick the widget of the focus before. A pick of a minimised `sample` must clear its `minimised` in the record. Escape must change nothing. The front app must not change when the switcher opens. | A selection that starts on the first item. A pick that writes no `minimised` false. | None |
| `sw.key_setting` | `switcher.settings` and `switcher.errors`: the row Switch widgets, the field `switcher` of the shortcut file, the back key, `needs-right-arrow`, and `same-key` for both keys | `corepack pnpm exec vitest run apps/desktop/tests` runs the specs of the shortcut keys. A next key with no → must give `needs-right-arrow`. A next key whose back key is the key of Minimise all must give `same-key`. Turn off must remove both keys. `DSH_SMOKE_KEYS=1 node tools/smoke-desktop.mjs` must show the row Switch widgets with ⌃⌥→ in the section Shortcuts. | A next key with no → that registers | `sw.panel` |
| `sw.popup` | `switcher.auto_minimise`: a pick of a widget with auto-minimise through `path.bring_here`, and no minimise at the loss of focus that the switcher causes | `corepack pnpm exec vitest run apps/desktop/tests` runs `berberine-switcher.spec.ts`. A pick of a widget with auto-minimise must call the path of `path.bring_here`. A loss of focus while the switcher opens must not minimise that widget. A pick of another widget must minimise it. | A minimise at the loss of focus to the switcher | `sw.panel`, `wm.auto_minimise` |

The order is `sw.panel`, `sw.key_setting`, and `sw.popup`. `sw.panel` and `sw.key_setting` both change `apps/desktop/src/berberine-shortcuts.ts`. Thus they do not run at the same time. `sw.popup` waits for `wm.auto_minimise` of `docs/plans/window-manager.md`.

The smoke check can not press a global key, so it calls the handler of the key. The spikes of `dock_spaces.results` checked the real keys on 2026-12-14. Each unit also does one live check by hand of the real keys, and its PR body gives the result.

Each unit that changes a file under `widget_state_models.coverage` gets the review of the skill `widget-state-models`.

Each unit changes the items of `head.status` and `head.checks` in `CLAUDE.md` that its change makes wrong. The task file of the unit names them.
