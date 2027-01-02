# Snap to the side, and a dock that knows what is in view `snap_view`

This document scopes two requests of the operator. It is not a spec, and it changes no code. The base is `9f1b81c78`, on 2027-01-02.

- **Native window controls:** "being able to drag a app to the right and it taking the right space". The comment of the operator is "makes sense. please scope it."

- **Widgets in view:** "Every other widget irrespective of it being minimised or not should be present in the dock". The comment of the operator is "Go for it please do some spikes."

The labels are **ran**, **read**, **inferred**, and **not run**. No window opened on the screen of the operator. The live test of `snap_view.live` is ready, and it needs a yes.

## Result `snap_view.result`

| Question | Answer | Label |
|---|---|---|
| Does macOS refuse to tile a window with no frame? | No. macOS offers Left and Right for a window of our kind, with and without always on top. | ran, on windows that never showed |
| Why does a drag to the side do nothing today? | Electron main moves the window itself. macOS sees no drag, so it offers no tile. | read |
| Can a fixed-size widget go to the side? | macOS offers Left and Right, and it refuses Fill. | ran, on a window that never showed |
| Can we know that another app covers a widget? | Yes. macOS gives the place and the order of each window. It needs no permission. | ran |
| What does one look cost? | 0.17 ms in Node (median of 300), and 0.28 ms of arithmetic for 20 widgets among 60 windows | ran |
| Does the dock flicker when windows move? | It does with no delay. The rule of `snap_view.view.rule` stops it. | ran, in a simulation |

## Snap to the side `snap_view.snap`

### Two ways `snap_view.snap.ways`

| Way | What it needs | Verdict |
|---|---|---|
| The drag of macOS | The header uses `app-region: drag`. In Electron 44.7.0, such a region takes the clicks of the header controls (`window_manager.checked`). Electron 44.11.5 fixes this. The operator decided to stay on 44.7.0. | Not now |
| Our own snap | Electron main already follows the pointer during a drag. At the side of a display, it shows an outline. On release, it calls `setBounds`. | Recommended |

The selectors that macOS uses for its own tiles, such as `_zoomLeft:`, are private. The product must not call them.

### What the unit builds `snap_view.snap.scope`

- A drag to the left or the right side shows an outline of that half. A release puts the widget there.

- A drag to the top side fills the work area. A drag away from a snap gives the old size back.

- The more menu of the header gets Left Half, Right Half, Fill, and Put Back.

- The snap works on each display. A side between two displays needs a short hold of the pointer.

- The window data keeps the snap and the old size. Thus a restart does not lose them.

- A locked widget does not snap.

- **The hidden dock:** the pointer at the right side also opens the hidden dock after 200 ms (read, `stepReveal`). The unit must stop this during a drag.

**Not in the unit:** berberine does not move the windows of other apps to make room. That needs the Accessibility permission (inferred). Keys for the snap can come later.

## Widgets in view `snap_view.view`

### How to know it `snap_view.view.how`

| Signal | What it tells | Limit |
|---|---|---|
| `isVisible()` of Electron | The window is open. | It stays true for a covered window (inferred from the source and from the run of 2026-12-14). |
| The events `show` and `hide` of Electron | macOS says that the window is fully covered, or not. | It gives no share. A window with a thin edge in view counts as in view (not run). |
| The window list of macOS, `CGWindowListCopyWindowInfo` | The place, the order, and the opacity of each window on the current desktop. We compute the share in view. | macOS sends no message when another app moves a window (inferred). Thus berberine must look again, two to four times each second. |

The window list is the recommended signal. The package `koffi` of `apps/desktop` can read it from Electron main. `koffi` is a development dependency there today, so the unit must ship it in the app. The looks stop when each widget is minimised.

### When the dock changes `snap_view.view.rule`

A widget goes into the dock when less than 25% of it is in view for 1 s. It leaves the dock when 40% is in view again for 150 ms.

| Scene (simulated, one look each 250 ms) | Dock changes with no delay | With the rule |
|---|---|---|
| A window crosses the widget in 1.2 s | 2 | 0 |
| A window goes back and forth over it, 6 times | 12 | 0 |
| The operator flicks between two apps, 8 times | 16 | 0 |
| A window covers the widget and stays | 1 | 1 |
| 30% of the widget stays in view | 0 | 0 |

### What the unit builds `snap_view.view.scope`

- The dock shows each widget that is turned on and not in view: minimised, covered, or on another desktop.

- A covered widget has its own mark in the dock. Thus it does not look minimised.

- A click on a covered widget brings it to the front, and its size and place stay. A click on a widget of another desktop goes to that desktop, as today.

- A covered widget gives no peek of a hidden dock. Only a real minimise does.

- A covered widget keeps its state as open. The record does not change, and agents see no minimise.

- A widget on top of all windows almost never goes into the dock, because only another widget on top can cover it.

- The dock keeps its order. A covered widget comes after the minimised widgets.

## Choices for the operator `snap_view.choices`

| Choice | Recommended | Other |
|---|---|---|
| A widget that stays on top snaps to half of the screen | It stops being on top while it is snapped, and it is on top again when it leaves the side. Thus other apps can use that half. | It stays on top, and it hides half of each app |
| A fixed-size widget goes to the side | It sits at the side and keeps its size. Only 2 of 68 saved widgets have a fixed size. | It does not snap |
| A partly covered widget | It goes into the dock when less than a quarter is in view. | Only a fully covered widget goes into the dock |

## The live test `snap_view.live`

`snap-and-in-view/main.cjs` opens three small windows for about half a minute. A green window of a second process covers them. Then it snaps each one left and right. It is not berberine, and it stops by itself after 60 s. It has **not run**. It answers these points:

- Does the window list agree with the screen when another app covers 0%, 90%, and 100% of a window?

- How fast do the events `show` and `hide` come, and do they come for a window on top?

- What does macOS do with each kind of window when it tiles it?

- Does our own snap give the exact half, and does the old size come back?

A second desktop, a second display, and the feel of a drag by hand stay open after this test. The app test of each unit must cover them.

## Order of the units `snap_view.units`

- `wm.snap` changes the header drag, the window data, and the menu.

- `dock.in_view` adds the window list, the rule, and the mark of the dock. It does not need `wm.snap`.

Each unit gets a spec change first. `window_manager.decisions` says "No snap" today, and the request of the operator replaces it.
