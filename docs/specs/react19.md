# React 19 `react19`

This spec moves the widget runtime to React 19. The operator decided it on 2026-11-29, before the decision about UI SDK. UI SDK needs React 19 or later (`@ui-sdk/react`), and the upstream DSH workspace moved to React 19 on 2026-11-26 (`e2e0af8159`). A spike of UI SDK runs in parallel (`ui_sdk_spike`). This spec does not change OpenUI.

## What changes `react19.change`

The branch `rohan/ui-sdk-react19` (`ffce964b26`) holds the first part of the change. A survey on 2026-11-29 verified it by a read and a build.

| Part | Change |
|---|---|
| `@deepwidgets/shell` and `@deepwidgets/widget-kit` | `react` and `react-dom` 19.3.1, `@types/react` 19.3.3, and `@types/react-dom` 19.3.0 |
| The kit core (`kit.core`) | The 8 links of the kit point at the React 19 copies of the app. In the packaged app, these copies are in `app.asar.unpacked` (`packaged_app`). The kit also links `react-is` to the copy of the app (`kit.folder`). The name of a page build hashes the core versions (`kit.gates`). The rule of `kit.core` does not change: the core changes only with the app. |
| The DSH packages that deepWidgets does not run | They stay on React 18.3.1 through overrides, for example their tests and docs. |
| The page gates | The tsconfig of the type gate pins the React types with `paths`. Without the pins, the type gate fails (verified by a run). |
| The shell | The `forwardRef` patch of the Button goes, because React 19 passes `ref` as a prop. |

These parts are not in the branch yet:

- `react-is`: each package of the app that resolves `react-is` gets version 19. In the branch, `recharts` gets `react-is` 17.0.2, so `isFragment` is false for a React 19 fragment (verified by a run). Main pins 18.3.1, which is also wrong for React 19.

- The branch is behind main. A merge of main conflicts in `deepwidgets/shell/package.json`, `deepwidgets/widget-kit/package.json`, and `pnpm-lock.yaml`.

## What stays `react19.keep`

- OpenUI stays, with the pin of `@openuidev/react-lang` 1.0.1 (`standing.hard.openui_internals`). On 2026-12-01 the operator decided that OpenUI stays and UI SDK goes under it (`widget.ui_sdk_under_openui`).

- Electron stays at 44.7.0 (`head.rules`). The upstream DSH move to React 19 also moves Electron to 44.11.5. A sync with upstream is a later decision of the operator.

- A page that is already built keeps its own copy of React 18. The page does not change until the agent installs it again (`kit.pins`).

- The kit lockfile does not change, because it holds only the relative links of `core/` (`kit.folder`).

## Open points `react19.open`

- `react19.upstream_sync`: Electron 44.11.5 of upstream. The operator decides it in its own unit (`upstream_sync.plan.bumps`).

## Decision of the upstream sync `react19.upstream_sync.react`

On 2026-12-04 the operator decided this for the sync to DSH `841f76d3`. The DSH packages take the upstream move to React 19. With React 18, the DSH UI packages of that commit do not build. A build gave 41 type errors. The overrides that keep the DSH packages on React 18.3.1 go away in that sync. Electron stays at 44.7.0.
