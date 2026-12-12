# Task: two races of the operator choices `tasks.wm_choice_races`

This task fixes two race bugs in `apps/desktop/src/berberine-windows.ts`. The TLA+ model `window_state` found them. The model is in `.agents/skills/widget-state-models/window_state/` on the branch `rohan/wm-state-model`, PR [Ronitron007/deepWidgets#329](https://github.com/Ronitron007/deepWidgets/pull/329). Read `docs/tasks/README.md` first. This file is the authority for the unit `wm.choice_races`.

## Where you work `tasks.wm_choice_races.where`

| Item | Value |
|---|---|
| Branch | `rohan/wm-choice-races`, from `origin/main` |
| Base | `origin/main` after the merge of this task file |
| Files to change | `apps/desktop/src/berberine-windows.ts`, `apps/desktop/src/berberine-window-choice.ts`, one new spec in `apps/desktop/tests/` |

## Read first `tasks.wm_choice_races.read`

1. `CLAUDE.md` at the root: `head.rules`, `head.checks`, and the smoke lock.

2. `docs/specs/window-manager.md`: `window_manager.data`, `window_manager.route`, and `window_manager.defaults`.

3. `docs/specs/main-widget.md`: `main_widget.window_state`.

4. The model: `WindowState.tla`, with the configs `code-converge.cfg`, `code-remove.cfg`, and `code-fix.cfg`.

## The findings `tasks.wm_choice_races.findings`

| Model rule | Path | Problem |
|---|---|---|
| `MirrorConverges` | The operator closes a window. The Host stores the Close. Then a Show of `main` lands. Both `window` frames reach Electron main before the answer of the POST. | `obey` gives the waiting Close priority over the Host value. The answer `stored` settles the choice, but `flush` calls `rematch` only for `refused`. Thus the window stays hidden while the record says shown, until the next frame of the slug. |
| `RemoveForgets` | A Close waits while the Remove of `main` runs. | `close` does not clear `this.pending`. After the next install of the slug, Electron main sends the old choice, and the new widget starts hidden. |

## The fix `tasks.wm_choice_races.fix`

- After a send that the Host stored, the window takes the data of the last frame again, with the choices that still wait. This includes the shown state. `rematch` gets the shown state from the last frame.

- The window takes the data again only when a frame that has each sent value arrived during the send. Without such a frame, the frame of the write is still on its way. A rematch then shows the old data for a moment. For example, a closed window shows again until the frame hides it. In this case, the next frame of the slug makes the window match.

- `close` drops the waiting choices of the slug. The answer of a send that was in progress at the close does not settle the choices that come after the close.

- Keep the change small. Do not change the Host.

## The check `tasks.wm_choice_races.check`

Add stub-window cases to `apps/desktop/tests/`. Each case must fail before the fix and pass after it. Run `corepack pnpm exec vitest run apps/desktop/tests`.

- `MirrorConverges`: a Close, its frame, and a frame of a Show come before the answer `stored`. After the answer, the window shows.

- No flash: the answer `stored` of a Close comes before its frame. The window stays hidden at the answer and after the frame.

- `RemoveForgets`: a Close waits during the Remove of `main`. After the next `added` frame, the new window shows, and no POST sends the old Close.

- The answer `stored` of a send that was in progress at the Remove does not settle a new Close of the new window. The new Close goes to the Host.

## The model `tasks.wm_choice_races.model`

- Run the config `code-fix.cfg` on the branch `rohan/wm-state-model` with the `/statechart` skill. `MirrorConverges` must hold.

- If PR 329 merged, update the variant `code` of the model on this branch. If PR 329 is open, write the change to the model in the PR body.

## Not in this unit `tasks.wm_choice_races.later`

- A POST that is on the wire at the Remove of `main` can still land after the next install. An install takes seconds, and a POST on the loopback takes milliseconds. A full fix needs a generation id from the Host.

- The frame `removed` comes for a Turn off, an agent `widget_remove`, and the Remove of `main`. Electron main cannot tell them apart. Thus `close` also drops a choice that waited during a Turn off.

- Do not start the app or a smoke run. The checks of this unit run with no app.
