# Plan for the setup flow `setup_flow.plan`

This plan implements `docs/specs/setup-flow.md`. Each unit is one PR.

| Unit | Change | Check | Mutant that must fail the check | Base |
|---|---|---|---|---|
| `setup_flow.steps` | The field `open` of each row, the two parts of Connect, the steps Pick widgets and Ask, the text from the picks, and the step Done | The shell spec and the connect specs of `setup_flow.checks` | Go on at the first press with no call. The spec of the first press then fails. | `rohan/connect-entry-visible` |
| `setup_flow.seeds` | Sync, 3D scene, and Morning as seed widgets that start minimised | The gates of `widget_install` on each folder, the seed test, and the search for words of the operator | Install with no window record before it. The seed test then sees a window on screen. | `main` |

The two units touch no common file, so they run at the same time. The text of `setup_flow.steps` names the widgets of `setup_flow.seeds`. Merge `setup_flow.seeds` first.
