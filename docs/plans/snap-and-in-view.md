# Plan for snap and widgets in view `snap_view.plan`

This plan builds two parts that the operator approved on 2027-01-02. The scope and the test results are in [snap-and-in-view.md](../explore/widget-system/snap-and-in-view.md). The rules are in `window_manager.snap` of [window-manager.md](../specs/window-manager.md) and in `dock.in_view` of [dock.md](../specs/dock.md).

Each unit is one PR. `wm.snap` comes first.

## The unit `wm.snap` `snap_view.plan.snap`

| Step | Change | Files |
|---|---|---|
| `record` | The window record gets the field `snap`. The host route takes it, and the host clears it as `window_manager.snap.data` tells. | `berberine/widgets/src/` |
| `place` | Pure functions give the side for a pointer, and the bounds for a side. | `apps/desktop/src/berberine-window-snap.ts` |
| `drag` | A drag shows the outline, a release snaps the window, and a drag away gives the old size back. The dock stays closed during a drag. | `apps/desktop/src/berberine-window-snaps.ts`, `berberine-window-bar.ts`, `berberine-windows.ts` |
| `menu` | The more menu and the native menu get Snap Left, Snap Right, Fill Screen, and Put Back. | `berberine-window-bar.ts`, `preload-widget-bar.ts` |
| `guide` | `window_get` gives `snap`, and the guide of the mode `window` tells what clears it. | `berberine/mcp/src/index.ts` |

**Checks with no window:** vitest in `apps/desktop/tests` and `berberine/widgets/tests`, and `tools/widgets-windows.mjs` with a host.

**Checks that open windows:** `DSH_SMOKE_WM=1` gets steps that drag `sample` to a side and away again. They run only after the operator gives Mac time.

**A mutant that must fail:** the host keeps `snap` after a write of `x` and `y`.

## The unit `dock.in_view` `snap_view.plan.in_view`

| Step | Change | Files |
|---|---|---|
| `read` | Electron main reads the window list of macOS through `koffi`, which becomes a runtime dependency. | `apps/desktop/src/berberine-window-list.ts`, `apps/desktop/package.json` |
| `rule` | The share in view and the two limits, moved from the tested prototype `rule.mjs`. | `apps/desktop/src/berberine-in-view.ts` |
| `dock` | The dock shows the covered widgets after the minimised ones. A click brings the window to the front. | `berberine-windows.ts`, `berberine-dock.ts`, `berberine-dock-place.ts` |
| `mark` | The item of a covered widget has its own look. | `berberine/shell/src/` |
| `package` | The packaged app holds `koffi` and its macOS binary. | `apps/desktop/scripts/` |

This unit starts from `main` after [Ronitron007/berberine#686](https://github.com/Ronitron007/berberine/pull/686) merges, because both change the dock files.

**Checks with no window:** vitest for the rule, the order, the click, and a failed `koffi` load. The cost of one read, measured with 20 widgets.

**Checks that open windows:** `DSH_SMOKE_WM=1` covers `sample` with another window, and the packaged app check loads `koffi`. They run only after the operator gives Mac time.

**A mutant that must fail:** a covered widget leaves the dock at 25% in view in place of 40%.

## What waits for the operator `snap_view.plan.waits`

- Mac time for the checks that open windows

- The merge of each of the two code PRs
