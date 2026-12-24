# Plan of `scene_slot`

One PR, all under `docs/`. Each unit ends in a check that can fail.

| Unit | Work | Check |
|---|---|---|
| `scene_slot.vendor` | Bundle threejs-lang and three r187 for the page, and its parser and catalog for the host | The bundle parses the V12 program with 0 errors |
| `scene_slot.host` | The wrapped slot actions and the port variables | `node --test` on draw, edit, partial, stop, and refusals |
| `scene_slot.page` | The persistent renderer, `seen`, and the two slots | `widget_install` passes, and `draw` answers `shown: true` with no errors |
| `scene_slot.bench` | The two renderers in one harness | The box check passes, and each case has at least 5 runs for each side, in turn |
