# Plan for React 19 `react19.plan`

This plan implements `docs/specs/react19.md`. The process is `widget_mvp.plan.process`.

## Units `react19.plan.units`

| Unit | Change | Check | Mutant that must fail the check | Needs |
|---|---|---|---|---|
| `react19.move` | `react19.change` | The install with `--frozen-lockfile`, the builds, the typecheck, and the lint pass. Exactly one copy of `react` and one of `react-dom` is in the shell build, and in a page build of the page template, and both are version 19. A new check renders a `recharts` chart whose children are React 19 fragments, and the chart draws its series. A page with the kit extras `recharts` and `prop-types` draws the same chart, and so does a page with `recharts` 2. `tools/react-copies.mjs` also checks a page with a kit extra and the core in `app.asar.unpacked`. An install of the same page sources after a change of a core version builds the page again. The whole `apps/desktop` vitest passes. `widgets-create` with the desktop part, `widgets-mcp`, `widgets-main`, `kit-service`, and the install, action, and crash replays pass. `tools/widgets-windows.mjs`, `DSH_SMOKE_WIDGET=sample`, `DSH_SMOKE_MAIN=1`, `DSH_SMOKE_WINDOWS=1`, and `DSH_SMOKE_WM=1` pass. `package:mac:arm64:unsigned` builds the app, and `tools/smoke-packaged-app.mjs` passes with the React 19 copies of the core in `app.asar.unpacked`. A failure only from the stall of `create-window-loop` in the test gate runs once more. | Remove the `react-is` 19 override: the chart check fails. | `kit.pane` |
