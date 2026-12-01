# UI SDK spike `ui_sdk_spike`

This file records the spike of the Vercel Labs UI SDK (`@ui-sdk/core` and `@ui-sdk/react`), run on 2026-11-29. The question is whether UI SDK fits deepWidgets now. The operator uses these measurements to decide whether to replace OpenUI (`@openuidev/react-lang`) now or later. This file is not a spec. The spec `react19` names this spike.

The section `ui_sdk_spike.openui` records a second part, run on 2026-12-01, after the decision `widget.ui_sdk_under_openui`. It tests one UI SDK Select under OpenUI, in the real app.

Each result has a label. "Verified" means that a run or a read of the code gave the result. "Inferred" means that the result comes from other facts, with no run. The claims come from three reviews on the branch `rohan/deepwidgets-product-direction` (`ef6705d21a`): `docs/specs/product-direction.md`, `docs/explore/reviews/future-of-ui-verdict.md`, and `docs/explore/reviews/widget-interaction-ui-sdk.md`.

## Setup `ui_sdk_spike.setup`

| Item | Value |
|---|---|
| Base | `origin/rohan/ui-sdk-react19` at `ffce964b26`, with React 19.3.1 |
| UI SDK | `@ui-sdk/core` and `@ui-sdk/react` at `0.1.0-beta.19`. This is the npm dist-tag `beta`, published on 2026-11-27. The dist-tag `latest` is `0.1.0-beta.17`. |
| Electron | 44.7.0, with Chromium 152.0.7977.130 and Node 24.21.0 (verified by `process.versions`) |
| Builds | Node 24.8.0 and pnpm 11.28.5 |
| Spike code | Throwaway, in the session scratchpad. The spike commits no code. |

The test page is a React 19 page with no OpenUI. It has 9 UI SDK components: Select, Tabs, Dialog, Popover, Slider, Switch, Checkbox, Input, and Field. Field only gives a label to an Input, so the page has 8 controls.

The test page mounts `createAgent()` of `@ui-sdk/react/agent`. One Input is in a Field with `data-agent-secret`. The page also has a copy of `deepwidgets/widget-kit/src/channel.ts` for the relay of `ui_sdk_spike.relay`.

The harness is an Electron 44.7.0 main script. It copies these parts of `apps/desktop`:

- The privileges of the scheme `dsh-app` from `main.ts`.

- The widget origin `dsh-app://w-<slug>.widget`.

- `WIDGET_CSP` on each response. At start, the harness reads the string from `apps/desktop/src/deepwidgets-origin.ts`.

- The forward of `/api/widgets/<slug>/` to a host with the host cookie, as `forwardWebRequest` of `web-document.ts` does it.

- The window options of `deepwidgets-windows.ts`. The window is 320 by 300 points, with no frame, a sandbox, and context isolation. It stays hidden until its page loads.

The harness is not the full app. It has no window bar view, no host supervisor, and no render check. Each run takes the machine lock of `head.commands`. Each run uses a new Electron profile, so the first window of a run has no HTTP cache and no code cache.

## Verdict `ui_sdk_spike.verdict`

| Claim | Measured result | Result |
|---|---|---|
| With `<meta property="csp-nonce">`, UI SDK uses adopted style sheets under the strict widget CSP | With the meta, UI SDK adds 2 adopted style sheets. Without the meta, UI SDK adds 2 `<style>` elements, and `style-src 'unsafe-inline'` of `WIDGET_CSP` allows them. Each run had 0 CSP violations, and `web.css` applied. | Pass. But the policy is not strict for styles, so the meta is optional today. |
| Select, Dialog, and Popover open, take position, and close in a 320 by 300 window | Each popup opened in the window and closed on Escape. Focus went back to its trigger. A popover at the bottom edge opened above its trigger. | Pass |
| A page build has one React 19 and one copy of UI SDK | Each build had 1 folder each of `react`, `react-dom`, `@ui-sdk/core`, and `@ui-sdk/react` | Pass |
| The page gates accept UI SDK | As kit extras, each gate passed with 0 warnings. As kit core packages, the import fence gave 3 warnings. Through shell wrappers, it gave 0 warnings. The type paths need no change. | Pass |
| `snapshot()`, `query()`, and `act()` work | Each call worked. A snapshot took 0.8 ms to 9.1 ms. | Pass |
| `data-agent-secret` hides the value | The value showed as `"[redacted]"` in each result. A write still changed the field. | Pass |
| `act` reaches a control behind a closed tab | One `act` opened the tab and changed 2 controls. A later `query({ closed: true })` reset both controls to their first values. | Pass, with a defect |
| An ambiguous label gives an error that names the next step | The error named both components and their refs. No step ran. | Pass |
| A rejected step leaves the earlier steps applied | The earlier step stayed applied. The step after it did not run. UI SDK has no rollback. | Pass. The claim is true. |
| An open modal stops each step on the page under it (UI SDK reference) | With the Dialog open, the snapshot marked 8 of the 9 controls under it as disabled. The Slider kept `setValue`, and `act` changed it from 70 to 20. | Fail |
| One relay carries `snapshot` and `act` through the widget channel | The relay used only widget actions, the stream, and `POST /call`. The MCP round trip at p95 was 41.0 ms for `snapshot` and 58.0 ms for `act`. | Pass |
| A warm spawn takes less than 200 ms at p95 with an import map and `esbuild.transform` | `WIDGET_CSP` blocked the inline import map. With the hash of the map in `script-src`, p95 was 154 ms. With no import map, p95 was 147 ms. | Fail as written. Pass with a CSP change or an import rewrite. |
| `esbuild.transform` takes about 5 ms | p50 4.1 ms, maximum 10 ms | Pass |
| A UI SDK page with no OpenUI is not larger than the OpenUI shell page | The start load was 667.1 KB (196.3 KB gzip) against 505.8 KB (149.8 KB gzip). That is 32% more. | Fail |
| The window time (`ui_sdk_spike.speed`) of a UI SDK page is not worse than the window time of the shell page | In 30 pairs, p95 was 130 ms for each page. p50 was 115 ms against 103 ms. | Pass at p95. p50 is 14 ms slower. |
| UI SDK has more than 50 accessible primitives | 54 component pages in the docs, and 69 entries in `@ui-sdk/react` | Pass |
| The docs ship offline in `docs/llms.txt` | `@ui-sdk/core` has `docs/llms.txt`, 403 KB | Pass |
| `@ui-sdk/react` needs React 19 | The peer range is `react >=19` | Pass |
| The public beta started on 2026-11-12 | npm made the packages on 2026-11-12. The launch page says that UI SDK is in beta. | Pass |
| Electron 44.7.0 has each web feature that UI SDK uses | Each feature check was true, and each component ran | Pass |
| shadcn AI Elements gives `Trace`, `CodeBlock`, and `Confirmation` | `code-block.tsx` and `confirmation.tsx` exist. No component has the name `Trace`. | Fail for `Trace` |
| Wrappers in `@deepwidgets/shell/ui/*` keep widgets safe from beta changes | No beta removed an export. The changelog shows changes of agent behavior in at least 6 betas. An agent reads the bridge output directly, with no wrapper. | Fail for `interact` (inferred) |
| A kit core pin of UI SDK avoids the 24-hour hold of `kit.release_hold` | The kit links each core package and never resolves it from npm | Pass (inferred) |

KB means 1,000 bytes in this file. The start load is each file that the built `index.html` names: scripts, module preloads, and style sheets.

## CSP and styles `ui_sdk_spike.csp`

**Method**. The harness loaded the test page at `dsh-app://w-uisdk.widget/widget/uisdk/`, with `WIDGET_CSP` on each response. It ran 2 variants. One variant used the fixed `index.html` of the template. The other variant added `<meta property="csp-nonce" />` to that file. The harness read the console lines of the window and the log of the DevTools protocol.

`WIDGET_CSP` is `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'`.

| Item | Fixed `index.html` | With the meta |
|---|---|---|
| How UI SDK adds its CSS | 2 `<style>` elements: `ui-sdk-hidden` and `ui-sdk-popover-reset` | 2 adopted style sheets, 0 `<style>` elements |
| CSP violations | 0 | 0 |
| Console lines | 0 | 0 |
| `web.css` on the Select trigger | Border 1 px, height 32 px, padding 10 px | The same |

These facts come from a read of `dist/foundation/platform/style.js` (verified):

- With no meta, UI SDK writes a `<style>` element. That needs `'unsafe-inline'` in `style-src`.

- With a meta that has no nonce, UI SDK uses `document.adoptedStyleSheets`. No policy blocks that.

- With a meta that has a nonce, UI SDK writes a `<style>` element with that nonce.

- `web.css` is 87 KB. It has 10 `data:` SVG images, which `img-src 'self' data:` allows.

- The package has no `eval`, no `new Function`, no worker, and no `fetch`.

The meta is a change to a fixed file of the page template (`agent_library.build_gate.folder`). It becomes necessary only if a later policy drops `'unsafe-inline'` from `style-src`.

`@deepwidgets/shell/page.css` declares `@layer dw-core, theme, base, components, utilities`. UI SDK adds rules in the layer `ui-sdk` at run time. With no declaration, that layer comes after `utilities`, so its rules win over page styles (inferred from the cascade rules of CSS). The test page declared `@layer dw-core, ui-sdk, theme, base, components, utilities` first. Thus `dw-core` keeps the first place for its `!important` rules.

## Popups in a small window `ui_sdk_spike.popups`

**Method**. The harness clicked and pressed keys with the DevTools protocol (`Input.dispatchMouseEvent` and `Input.dispatchKeyEvent`). It read the place of each popup with `getBoundingClientRect` and took a screenshot. The page is taller than 300 points, so the harness scrolled each trigger to the bottom edge of the window first.

| Popup | Open | Place in the 320 by 300 window | Close |
|---|---|---|---|
| Select | A click opened the list, 304 by 100, under the trigger. A click on an item changed the value and closed the list. | In view. UI SDK used CSS anchor positioning (`position-anchor`). | Escape closed it. Focus went back to the trigger. |
| Dialog | A click opened it, 288 by 220, in the top layer, with a backdrop. Focus went to the first input. The page under it stopped its scroll. | In view at (16, 40) | Escape closed it. Focus went back to the trigger. |
| Popover | The trigger was at the bottom edge. A click opened the popover, 160 by 94, above the trigger. Focus went to its button. | In view. The anchor fallback put it above the trigger. | Escape closed it. Focus went back to the trigger. |

Both CSP variants gave the same results. This spike did not test a screen reader, IME input, dark mode, or reduced motion. It also did not test the window bar view over the page.

## One React `ui_sdk_spike.one_react`

**Method**. The spike added `@ui-sdk/core` and `@ui-sdk/react` 0.1.0-beta.19 to `@deepwidgets/shell` in the worktree. pnpm resolved the peers of `@ui-sdk/react` to React 19.3.1 of the app. Then the spike ran two kinds of build:

- A census build. It used the Vite config and the plugins of `page-build-child.js`. One more plugin listed the real package folder of each module in the bundle.

- The real page gates, `runPageGates` of `deepwidgets/mcp/src/page-gate.ts`. The page passes the fixed-file gate. Its `library.tsx` adds 2 OpenUI components that render a UI SDK Select and a UI SDK Dialog. The render check did not run, as on a CLI host.

| Layout | Gate results | Warnings | Copies |
|---|---|---|---|
| UI SDK as kit extras (`kit.gates`) | Each gate passed | 0 | 1 React, 1 `react-dom`, 1 `@ui-sdk/core`, 1 `@ui-sdk/react` |
| UI SDK as kit core packages, with the allowed list of today | Each gate passed | 3 import-fence warnings: `@ui-sdk/react/select`, `@ui-sdk/react/dialog`, `@ui-sdk/core/web.css` | The same |
| UI SDK as a shell dependency, through wrappers in `@deepwidgets/shell/ui/` | Each gate passed | 0 | The same |

The census build counted the copies directly. For the gate builds, the spike counted markers in the output. Each gate build had 7 React version strings and 1 style registry of UI SDK, the same counts as the census build.

The page gates need these changes:

- For kit core packages, add `@ui-sdk/react/` and `@ui-sdk/core/` to `ALLOWED_PREFIXES` in `page-gate.ts`. Also add both packages to `CORE` and `appCoreFolders` of `@deepwidgets/kit`.

- For kit extras, the gates need no change. An agent page can use UI SDK today after `kit.add`, and OpenUI stays.

- The type paths of `ffce964b26` need no change. The type gate checks UI SDK props. In a control run, an unknown prop on `SelectTrigger` failed with TS2322.

## The agent bridge `ui_sdk_spike.agent`

**Method**. The harness ran the calls in the page with `executeJavaScript`. The page timed each call.

| Test | Result | Time |
|---|---|---|
| `snapshot()` | 9 components and one `closed` entry that names the tab "Advanced". The secret input shows `"[redacted]"`. | 9.1 ms first, then 0.8 ms to 0.9 ms |
| `query({ within: "Region" })` | No items, and a note: the items of this Select show only while it is open | 0.9 ms |
| `query({ closed: true })` | The controls of the closed tab, with `offPage: true` and their section | 45 ms |
| `act` on 2 controls behind the closed tab | `ok: true`. The bridge opened the tab and changed the Switch and the Input. The tab stayed open. | 135 ms |
| `query({ closed: true })` after that `act` | The bridge selected the other tab to read it, then came back. The panel mounted again, and both controls went back to their first values. No call reported this. | 53 ms |
| `act` with the label "Title" of 2 inputs | `"Title" names 2 components: c5 Title, c7 Title. Use a ref.` No step ran. | 1.8 ms |
| `act` with 3 steps, where `onValueChange` cancels step 1 | Step 0 (Volume 70) stayed applied. Step 1 failed: `setValue on Region (c1) didn't take`. Step 2 did not run. | 906 ms. The bridge waits about 1 s for a value to take. |
| `act` on the secret input | `ok: true`. The result shows `"[redacted]"`. The field has the new value. | 26 ms |
| `act` that presses "Edit order" and sets "Quantity" | `ok: true`. The result lists the open dialog, its text, and its buttons. | 80 ms |
| `snapshot()` with the Dialog open | 8 of the 9 controls under the dialog show `disabled: true`. The Slider does not. | 0.9 ms |
| `act` on the Slider with the Dialog open | `ok: true`. The value went from 70 to 20 under an open modal. | 25 ms |
| `act` with a bad step shape, or a value out of range | Refused before any step ran, with a message that tells the fix | 0.4 ms to 1.4 ms |

The spike found two defects of 0.1.0-beta.19 (verified):

- `agent_bridge.modal_gap`. A Slider under an open modal Dialog stays open to `act`. The reference says that a step on a control under an open modal fails.

- `agent_bridge.tab_reset`. A `query({ closed: true })` can reset uncontrolled controls in a tab panel, after an `act` that reported success. An uncontrolled control keeps its value only in the DOM. A controlled control, such as a control of host state, keeps its value (inferred).

## The relay `ui_sdk_spike.relay`

The relay is a prototype that carries `snapshot` and `act` from an MCP client to the page and back. It uses only parts that exist today:

1. The MCP client calls `widget_call` on the action `uiAsk`, a mutation. The host puts the request in the state of the widget.

2. The stream of the widget sends a `data` frame to the page.

3. The page calls the query `uiPending` with `POST /api/widgets/<slug>/call`.

4. The page runs the request on its `createAgent()` bridge.

5. The page calls the mutation `uiAnswer` with the result.

6. The MCP client calls the query `uiResult` until the answer is there.

**Method**. A CLI host (`apps/cli`, profile `web`) ran the widget runtime. The relay widget installed over MCP `widget_install` in 3.7 s. The harness forwarded `/api/widgets/uisdk/` to that host, and the page ran in a harness window. The MCP times include the polls of the last step. The host times run from the write of `uiAsk` to the write of `uiAnswer`, on the host clock.

| Call (n = 20) | MCP round trip p50 | MCP round trip p95 | Host round trip p50 | Host round trip p95 | Work in the page p50 |
|---|---|---|---|---|---|
| `snapshot` (1,283 bytes) | 32.7 ms | 41.0 ms | 16.9 ms | 20.4 ms | 0.7 ms |
| `act` (one `setValue` on the Slider) | 41.4 ms | 58.0 ms | 23.5 ms | 31.9 ms | 6.6 ms |

The relay handled 40 requests with 0 errors. The first `snapshot` took 48 ms.

The design of the relay gives these limits (inferred):

- The relay works only while the window of the widget is open. A host action works with no window.

- In the prototype, the widget carries the relay actions. A relay for each widget needs one MCP tool or one runtime route for all widgets.

## Size `ui_sdk_spike.size`

**Method**. Vite 6 built each page with the plugins of `page-build-child.js` (React, Tailwind, and the target `chrome140`). The sizes are of the start load, with gzip at level 9. For the size of each package, a second build put each package in its own chunk.

| Page | Start load | gzip | Lazy files |
|---|---|---|---|
| The shell page of today (`deepwidgets/shell`, OpenUI, 19 components) | 505.8 KB | 149.8 KB | 388 KB of charts |
| The template page through the real gates (OpenUI only) | 502.6 KB | 147.2 KB | |
| The template page with a UI SDK Select and Dialog (OpenUI and UI SDK as kit extras) | 730.0 KB | 215.8 KB | |
| The test page (UI SDK, 8 controls, `createAgent()`, no OpenUI) | 667.1 KB | 196.3 KB | 38 KB |

| Package | In the shell page | In the test page |
|---|---|---|
| `react-dom` | 209.8 KB (64.9 KB gzip) | 209.8 KB (64.9 KB gzip) |
| OpenUI (`lang-core` and `react-lang`) and `zod` | 173.1 KB (54.3 KB gzip) | none |
| `@ui-sdk/core` | none | 303.4 KB (108.2 KB gzip) |
| `@ui-sdk/react` | none | 23.9 KB (9.0 KB gzip) |
| CSS | 60.4 KB (10.4 KB gzip) | 146.3 KB (20.7 KB gzip) |

The agent bridge is about 53.2 KB (19.6 KB gzip) of `@ui-sdk/core`. A build without `createAgent()` measured that difference. Thus a move from OpenUI to UI SDK does not make a page smaller. To add UI SDK and keep OpenUI costs about 227 KB (69 KB gzip) for 2 components.

## Speed `ui_sdk_spike.speed`

The window time is the page clock at the first React commit, minus the main clock at `new BrowserWindow`. For the shell page, the commit is the state `ready`. In that state, the program and the answer of its query came from the CLI host, which ran the `sample` widget. For the test page, the commit is the first `useEffect`. The test page asks the host for nothing. Each window stayed hidden, as the app loads it.

| Run | Test page | Shell page |
|---|---|---|
| The first window of a new process | 127 ms, 274 ms, 116 ms (3 processes) | 73 ms, 94 ms (2 processes) |
| Warm, n = 20, separate processes | p50 116 ms and 131 ms, p95 127 ms and 166 ms | p50 101 ms and 126 ms, p95 113 ms and 163 ms |
| Warm, 30 pairs in one process | p50 115 ms, p95 130 ms | p50 103 ms, p95 130 ms |

In the pairs, the test page was 14 ms slower at p50 (range from 13 ms faster to 28 ms slower). The machine had a load average of 5 to 7. Between two runs, a p95 changed by up to 50 ms. The first window of a new process varies more.

## Fast spawn `ui_sdk_spike.spawn`

The product direction claims a warm spawn under 200 ms at p95. The method is a pre-built runtime, an import map, and `esbuild.transform` in memory. The prototype tested this claim.

**Method**.

1. esbuild pre-built React 19, `react-dom/client`, 10 UI SDK entries, and the agent bridge into 34 ESM files with shared chunks, plus `web.css`. The runtime is 665 KB (222 KB gzip), and the build took 288 ms. Each bare import has one file, and the page has one React.

2. For each spawn, Electron main ran `esbuild.transform` on a `.tsx` surface with a Select, a Slider, a Button, and `createAgent()`.

3. Electron main opened a new 320 by 300 window for the surface, at the widget origin.

4. The spawn time ran from the arrival of the source in Electron main to the first React commit in the new window.

Each variant ran 21 spawns, except the blocked variant, which ran 1.

| Variant | Policy | Result |
|---|---|---|
| Inline import map | `WIDGET_CSP` | Blocked. The console gave `Executing inline script violates the following Content Security Policy directive 'script-src 'self''`, and then `Failed to resolve module specifier "react/jsx-runtime"`. |
| Inline import map | `WIDGET_CSP` with the hash of the map in `script-src` | First 176 ms. Warm p50 139 ms, p95 154 ms. |
| No import map: the bare imports point at the runtime files after the transform | `WIDGET_CSP` | First 141 ms. Warm p50 139 ms, p95 147 ms. |
| A window that loaded the runtime before the request imports the surface | `WIDGET_CSP` | p50 32 ms, p95 33 ms |

`esbuild.transform` took 4.1 ms at p50 and 10 ms at most. A new `BrowserWindow` took 26 ms at p50. The rest of the spawn time is the new renderer process and the load of the runtime.

An import map hash must match the exact text of the map. Each change of the runtime changes the hash, so Electron main must add the hash of the current map to the policy. The import rewrite needs no change to `WIDGET_CSP`.

## Beta churn and trust `ui_sdk_spike.churn`

**Method**. `npm view` gave the dates. The repository gave `CHANGELOG.md` of `packages/core` and `packages/react`. A diff compared the exports of 17 betas. It read the subpaths of each `package.json` and each name that the `.d.ts` entry of a subpath exports.

| Beta | npm date | Changelog entries (core) | What a caller can see (from the changelog) |
|---|---|---|---|
| beta.1 | 2026-11-12 | 1 (minor) | The first release |
| beta.2 | 2026-11-13 | 2 | |
| beta.3 | 2026-11-15 | 3 | A refusal of `registerTools` gives a new message |
| beta.4 | 2026-11-15 | 1 | |
| beta.5 | 2026-11-15 | 5 | An agent can not change a read-only Input. `setValue` with text that is not a date returns `false`. |
| beta.6 | 2026-11-16 | 46 | |
| beta.7 | 2026-11-17 | 14 | |
| beta.8 | 2026-11-18 | 52 | To remove a selection with `data-agent-confirm` now needs a person |
| beta.9 | 2026-11-18 | 8 | New props `inline` (Dialog, Popover) and `virtualFocus` (Select, Listbox) |
| beta.10 | 2026-11-18 | 7 | |
| beta.11 | not on npm | 2 | |
| beta.12 | 2026-11-19 | 6 | |
| beta.13 | 2026-11-19 | 8 | |
| beta.14 | 2026-11-21 | 26 | |
| beta.15 | not on npm | 8 | |
| beta.16 | 2026-11-23 | 1 | |
| beta.17 | 2026-11-24 | 16 (minor) | `act` now finds a component behind a closed tab or section, and opens it |
| beta.18 | 2026-11-26 | 70 | `setValue` on a file input returns `false` and does not throw. `setValue` opens only a component that has an `open` state. |
| beta.19 | 2026-11-27 | 49 | The agent no longer names an open Dialog by a button inside it |

The changelog calls each beta a patch release, except beta.1 and beta.17.

| Fact | Value |
|---|---|
| Releases on npm | 17 betas in 16 days. The changelog lists beta.11 and beta.15, but npm does not have them. |
| Exports | 0 subpaths and 0 names removed in 17 betas. `@ui-sdk/react` went from 1,531 to 1,536 names, and `@ui-sdk/core` from 1,588 to 1,603. |
| Types inside components | Changed. For example, 78 lines of the Select types left and 88 came in, from beta.1 to beta.19. The spike did not sort these lines into breaking and safe. |
| Repository | `vercel-labs/ui`, made on 2026-10-26. 7,930 stars, 289 forks, 184 open issues. The last push was on 2026-11-29. |
| Commits | 520 commits on `main` since 2026-11-12 |
| Contributors | 5 in all, with 2 bots. shadcn has 821 of 946 commits (87%). |
| npm maintainer | shadcn only |
| License | Apache-2.0 |
| Provenance | beta.17 and beta.19 have SLSA provenance on npm. The spike did not check the other betas. |

Does "Vercel Labs" mean experimental? The organization description and the bundled docs do not use the word "experimental". The launch page says that UI SDK is in beta and that some APIs can still change. The npm dist-tag `latest` points at a beta. Thus UI SDK is a beta with no stability promise, from one main author (verified by a read).

## Electron 44.7.0 `ui_sdk_spike.electron`

**Method**. The harness ran these checks in the test page. Then it ran the components of `ui_sdk_spike.popups` and `ui_sdk_spike.agent`.

| Feature that UI SDK uses | Electron 44.7.0 |
|---|---|
| CSS anchor positioning: `position-anchor`, `position-try-fallbacks`, `position-visibility` | Yes. Popups used it. |
| Popover API and `:popover-open` | Yes |
| `@starting-style`, `light-dark()`, `field-sizing` | Yes |
| `hidden="until-found"` and `beforematch` | Yes |
| `inert`, `checkVisibility()`, `ToggleEvent`, `scrollend` | Yes |
| `Highlight`, `ElementInternals`, `CSS.registerProperty`, `requestIdleCallback` | Yes |
| Constructed style sheets (`adoptedStyleSheets`) | Yes |
| WebMCP (`document.modelContext`) | No. `registerTools` of UI SDK then does nothing. deepWidgets does not need it. |

No feature that UI SDK needs failed (verified).

## Other options `ui_sdk_spike.alternatives`

The reviews name two more Vercel projects. The spike read their packages and repositories (verified by `npm view` and the GitHub API).

| Project | What it is | Fit |
|---|---|---|
| json-render (`@json-render/core` and `@json-render/react` 0.23.2, Apache-2.0, 19.9k stars, last push 2026-11-23) | A catalog of components with zod props, and a renderer of JSON specs with data binding, visibility rules, and actions. The React peer is `^19.2.3`. | An option in place of the OpenUI program language. The program stays data that the host can read, and the spec is JSON. It gives no component behavior, so its components can use UI SDK controls (inferred). |
| shadcn AI Elements (`ai-elements` 1.9.1, `vercel/ai-elements`, 2.5k stars, last push 2026-10-14) | A shadcn registry: the CLI copies the source of each component into the app. The components use shadcn/ui on Radix, and Tailwind. | `code-block.tsx` uses `shiki`, and `confirmation.tsx` imports a type from the AI SDK (`ai`). No `Trace` component exists. These components bring Radix next to UI SDK, so a page has two behavior engines. |

Inferred: the default `shiki` engine compiles WebAssembly, and `script-src 'self'` blocks that without `'wasm-unsafe-eval'`. The spike did not run `shiki`.

## Replacement scope `ui_sdk_spike.scope`

The spike did not build the replacement. Each part below changes if OpenUI goes. The size is a judgment from a read of the code. S is a few files, M is one package or several small parts, and L is several packages and their checks.

| Part | What changes | Size |
|---|---|---|
| The program field of widgets | `deepwidgets/widgets/src/index.ts` keeps program records with a seed hash, `programRev`, the stream event `program`, and `setProgram`. `widget.d.ts` needs `program`. `widget_list`, `widget_describe`, the widget-kit core, and the install test run use it. With no OpenUI, the text has no renderer. The field goes, or it becomes data for another renderer, such as json-render. The state models and the replays of `widget_fv` cover these records. | L |
| The seeds | The seed programs of `widget-sample` and `widget-main`, the seed refresh of `main_widget.seed`, and `tools/widgets-seed-refresh.mjs` | M |
| The catalog of `main` | `main@1` in `deepwidgets/shell/src/main-widget/library.tsx` (242 lines), with `main.tsx`, `call.tsx`, and `widget-row.tsx`. These are custom React components behind a short program. They become plain React. | M |
| The page template | The 5 files of `deepwidgets/mcp/widget/template/page/` (80 lines). The fixed `main.tsx` and its hash change. | S |
| The catalog gate | `catalog` of the widget definition, `DEFAULT_CATALOG` of the runtime, the catalog check of the widget-kit core, `wrong-catalog` of the render check, and the next steps of MCP. Most of this is removal in 5 packages. | M |
| The render check | `apps/desktop/src/deepwidgets-render-check.ts` (299 lines) gives the page a fake channel with the program and the query answers of the test run. A page with no program needs the state and the actions of the test run. | M |
| The create guide | `deepwidgets/shell/scripts/guide.ts` makes the OpenUI guide from `lang-core`. `guideText()` of MCP and `library-guide.ts` (107 lines) teach the program and the catalog. A new guide must pick from 403 KB of UI SDK docs. | M |
| The MCP template | `widget_template` (`template/src/index.ts` with an OpenUI program), the next steps of `library_template`, and the text of `widget.d.ts` | S |
| The smokes | 17 files in `tools/` name the program, the catalog, or OpenUI. The most lines are in `widgets-create.mjs` (41), `widgets-seed-refresh.mjs` (28), `smoke-desktop.mjs` (24), `widgets-main.mjs` (16), and `fixtures/page-widget.mjs` (11). | L |

Other parts also change. The shell loses the 19 OpenUI components of `deepwidgets/shell/src/library.tsx`. The widget-kit core loses `Renderer.Root` and the refresh bridge (`standing.hard.openui_internals`). `CORE` of the kit, `ALLOWED` of the page gates, and the specs `agent_library`, `main_widget`, and `kit` change too.

## Facts for the decision `ui_sdk_spike.facts`

- UI SDK and OpenUI can live together today. An agent page can use UI SDK as kit extras with no code change. The real page gates pass, and the page has one React. Thus "now" does not need the removal of OpenUI.

- The agent bridge works, and a relay through the widget channel answers in 41 ms to 58 ms at p95. But this spike found two defects of beta.19 in one afternoon (`agent_bridge.modal_gap`, `agent_bridge.tab_reset`). The agent behavior changed in at least 6 of 17 betas, and one person wrote 87% of the commits.

- A full replacement is large. It has 2 parts of size L and 5 parts of size M. Also, the fast spawn of the product direction does not work with `WIDGET_CSP` as written. It needs a hash in the policy or an import rewrite.

## Limits `ui_sdk_spike.limits`

- The harness copies the widget window, the origin, and the policy of the app, but it is not the app. The spike did not run the dev app, the packaged app, or the render check.

- The machine had a load average of 5 to 7. The times of one run vary by about 50 ms.

- The spike did not test a screen reader, IME input, dark mode, reduced motion, the window bar view, or the Web Components adapter.

- The spike code and the raw results are in the session scratchpad, which a cleanup can remove. The scripts are `harness/main.mjs`, `scripts/build-page.mjs`, `scripts/gates.mts`, `scripts/vendor.mjs`, and `scripts/api-diff.py`.

## UI SDK under OpenUI `ui_sdk_spike.openui`

On 2026-12-01 the operator decided that UI SDK goes under OpenUI (`widget.ui_sdk_under_openui`). OpenUI stays the program layer. This section tests one UI SDK control, a Select, inside a real OpenUI program. The runs took place on 2026-12-01. Each result has a label. "Verified" means that a run, a build, or a read gave the result. "Inferred" means that the result comes from other facts, with no run.

### Setup `ui_sdk_spike.openui.setup`

| Item | Value |
|---|---|
| Base | `origin/main` at `f316b27eb6`, with React 19.3.1 |
| Spike code | The branch `rohan/ui-sdk-under-openui` at `9de60da0c8`. The spike opens no code PR for it. |
| UI SDK | `@ui-sdk/core` and `@ui-sdk/react` at `0.1.0-beta.20`, published on 2026-11-29 |
| Electron | 44.7.0, in the dev app of `start:desktop` |
| Builds | Node 24.8.0 and pnpm 11.28.5 |

The npm dist-tag `latest` was `0.1.0-beta.23`, 14 hours old. pnpm 11 added beta.23 to `minimumReleaseAgeExclude` in `pnpm-workspace.yaml` by itself, with no prompt (verified by a run). Its message names `minimumReleaseAgeStrict: true` as the setting that makes it ask first. The spike removed that change. It used beta.20, which is older than the release hold of 24 hours. npm has no beta.21 and no beta.22.

### What the spike built `ui_sdk_spike.openui.built`

The spike looked for prior art first (verified by a read):

- The docs of UI SDK have no recipe for a control inside another renderer, such as OpenUI or json-render.

- The shadcn/ui project wraps its Select on Base UI, React Aria, and Radix. It has no Select on UI SDK.

- The examples of the UI SDK repository style each part with plain CSS on its `data-slot`.

Thus the spike built the wrapper from these parts.

| Part | File | What it does |
|---|---|---|
| The wrapper | `deepwidgets/shell/src/ui/ui-sdk-select.tsx` | One closed React component, `Select`, with the props of `ui_sdk_spike.openui.surface`. Inside, it uses the UI SDK parts `Select`, `SelectLabel`, `SelectTrigger`, `SelectValue`, `SelectContent`, `SelectItem`, and `SelectItemIndicator`. |
| The theme | The same file | Tailwind classes on the token map of `page.css`, as the shadcn pieces of the shell have. The spike does not import `@ui-sdk/core/web.css`. |
| The catalog entry | `deepwidgets/shell/src/library.tsx` | `Select(label, options, value?, action?, choice?)` in `shadcn-widgets@1`, made with `defineComponent`. The props are a zod schema. `value` and `choice` use `reactive()` and `useStateField`. A change runs `action` through `useTriggerAction`, as the Checkbox does. |
| The layer | `src/styles.css` and `page.css` | `@layer ui-sdk` comes before the layers of the page, as the UI SDK docs tell. In `page.css`, it comes after `dw-core`. |
| The harness | `tools/spike/ui-sdk-select.mjs`, run by `DSH_SMOKE_UISDK` of `tools/smoke-desktop.mjs` | It installs the test widgets over MCP and drives each window with the DevTools protocol. |
| The build scripts | `tools/spike/ui-sdk-copies.mjs` and `tools/spike/ui-sdk-extra-copy.mjs` | They count the copies of each package and measure the size. They need no host. |

### The binding `ui_sdk_spike.openui.binding`

These facts come from a read of `@openuidev/react-lang` and `@openuidev/lang-core` 1.0.1 (verified by a read):

- With a `$variable`, `useStateField(name, value)` reads and writes the store of the page. With another value, it reads a local field first, and then the value. Thus one local write hides each later value of the prop.

- A `Mutation` reads its arguments from the store when the action runs. An action has no access to the value of a change. Thus only a `$variable` can carry the choice to a `Mutation`.

- Only an action can copy a Query field into a `$variable`, with `@Set`. No action runs at a host write. Thus a host write can not reach a `$variable`. The full run of `ui_sdk_spike.openui.renders` shows this.

For these reasons, the catalog entry has two value props:

- `value` is what the Select shows. It is a Query field for host state, or a `$variable` for a filter of the page.

- `choice` is a `$variable`. The Select writes the new value into it before `action` runs, and the `Mutation` reads it.

A Query field changes only when the host answers. Thus the Select shows the choice until the Query field changes, or for 1.5 s after the action ends. The pattern for host state:

```
root = Card([Select("Tone", tones, s.tone, Action([@Run(setTone), @Run(s)]), $tone)])
$tone = null
s = Query("get", {}, {tone: "neutral"})
setTone = Mutation("setTone", {tone: $tone})
tones = [{value: "neutral", label: "Neutral"}, {value: "warm", label: "Warm"}]
```

The prompt of `lang-core` adds two sections to the guide of `shadcn-widgets@1`: "Interactive Filters" and "Forms". They teach `Select("dateRange", [SelectItem("7", "Last 7 days")], null, null, $dateRange)`, `FormControl`, and `Form` (verified by a read of `dist/guide.md`). The catalog has none of these components on `main`. With this Select, the same lines teach the wrong arguments. `scripts/guide.ts` must change these sections, or the catalog must use that signature.

### Renders in the app `ui_sdk_spike.openui.renders`

**Method**. `DSH_SMOKE_UISDK` boots the dev app with a new profile, as each smoke check does. An MCP client installs the test widgets with `widget_install`. The harness finds the window of each widget at its widget origin. Each window is the real widget window: 320 by 300 points, with no frame, and with `WIDGET_CSP`. The harness drives the page with the DevTools protocol: `Input.dispatchKeyEvent`, `Input.dispatchMouseEvent` with the button down for 80 ms, and `Runtime.evaluate` for each read. It reads the state with `widget_describe`, and it writes the state with `widget_call`. After the first focus test, the harness turns on the DevTools focus emulation. The page then acts as the focused window.

The harness ran three times:

- The full run tested both widgets. The results come from it, unless a row names another run.

- The first page run tested only the agent page. The test gate stopped its install (`ui_sdk_spike.openui.limits`).

- The page run tested only the agent page, with the same bundle, and passed.

The widget `uisdk-shell` uses the shared shell. It has three Selects:

- Tone: `Select("Tone", tones, s.tone, Action([@Run(setTone), @Run(s)]), $tone)`, with 6 options. The host state is the truth.

- Mode: `Select("Mode", ["auto", "manual", "off"], $mode, Action([@Run(setMode), @Run(s)]))`. The store of the page is the truth.

- Size: `Select("Size", ["XS", "S", "M", "L", "XL", "XXL"], $size)`, with no action. It is a filter of the page.

The widget `uisdk-page` has a page from `library_template`. Its library extends the shell library, keeps the example `Note`, and adds `Picker`. `Picker` imports `@deepwidgets/shell/ui/ui-sdk-select.tsx` directly. The program uses the Tone Select of the shell, `Picker`, and `Note`.

| Test | Result |
|---|---|
| The program renders in the shared shell, and the bound value shows | The install took 10.2 s. Tone showed "Neutral", the label of `s.tone`. Mode showed `auto` from `$mode`, and Size showed `M` from `$size`. |
| A change runs the action | A choice of Formal with the keys changed the state from `{tone: "neutral", changes: 0}` to `{tone: "formal", changes: 1}` in `widget_describe`. A click on Warm changed it to `warm`. |
| A host write over `widget_call`, with `value` from a Query | `setTone` with `terse` answered in 51 ms. The Select showed Terse 52 ms after the call started. |
| A host write over `widget_call`, with `value` from a `$variable` | A choice of `manual` with the keys ran `setMode`, and the host state became `manual`. Then `setMode` with `off` over MCP changed the Stat of `s.mode` to `off`. The Select still showed `manual` 1.5 s later. |
| The agent page through the page gates | The install took 11.9 s. Each gate passed: `page-types` in 668 ms, `page-build` in 6,146 ms, and `page-render` in 641 ms. The gates gave 0 fence warnings. The page showed Tone "Neutral" and `Picker` "One". |
| A change on the agent page | The page run: Enter opened the list. Three ArrowDown keys and Enter chose Playful. The state went from `{tone: "neutral", changes: 0}` to `{tone: "playful", changes: 1}`, and focus went back to the trigger. In the full run, the trigger had no focus when the key came, so no list opened. The page run checked the focus before the key. |
| A host write on the agent page | The Select showed Detailed 46 ms after the call started. |
| The agent component | A click chose Three in `Picker`, and its note showed "picked Three". |

### Behavior in the widget window `ui_sdk_spike.openui.window`

The full run verified each row. The window was visible, and the page drew 61 frames in 500 ms.

| Test | Result |
|---|---|
| Tab | Tab moves through the triggers in the order of the page. Each trigger has the role `combobox`. |
| Enter on the trigger | The list opens. Focus goes to the selected item, and `aria-expanded` is `true`. |
| ArrowDown, ArrowDown, Enter | The highlight moves one item at each key. Enter chooses the item and closes the list. The trigger shows the choice 4 ms after the key, and the host value 25 ms after the key. Focus goes back to the trigger. |
| End in the open list | The highlight goes to the last item. The list scrolls it into view. |
| Escape | The list closes, and the value stays. Focus goes back to the trigger. |
| A click on an item | The Select chooses the item. Focus goes back to the trigger. |
| A press outside the list | The list closes, and the value stays. Focus goes to `body`, not to the trigger. |
| Tab in the open list | The list closes, and the value stays. Focus goes to the next trigger. |
| A blur of the window, from `blur()` in Electron main | The list closes. Focus goes to `body`. |
| The key "p" on the closed trigger | The value changes to Playful at once, and no list opens. The action runs, and the host state changes. |
| A press and a release in the same instant | The list opens. The Select chooses no item. |
| A closed list | It stays in the page with `display: none`, out of the top layer. A click on the Size trigger, at the old place of the Tone list, opened the Size list. |

| Popup | Place in the 320 by 300 window |
|---|---|
| Tone, 6 items, trigger at y 85 | Below the trigger, 296 by 171 at y 121. `max-height` is 171 px, from `--available-height`. The items need 200 px, so the list scrolls. It stays in the window. |
| Size, 6 items, trigger at y 220 near the bottom | Above the trigger (`data-side="top"`), 296 by 202 at y 14. All 6 items show, with no scroll. |

The list is in the top layer of the browser, so no parent clips it. While it is open, it can cover the other controls of the page. The pill of the window bar is 52 by 24 points, 6 points from the top edge and the right edge. A list above a trigger near the bottom can start at y 14. Thus the pill covers the right end of its first item on hover (inferred from the place of the list). The harness did not show the bar.

### CSP `ui_sdk_spike.openui.csp`

The page loaded under `WIDGET_CSP` and the meta policy of `index.html`. UI SDK added its CSS as one `<style id="ui-sdk-hidden">` element, with 0 adopted style sheets, because the page has no `csp-nonce` meta. `style-src 'unsafe-inline'` allows that element. The page had 0 console errors.

Each page gave 2 `securitypolicyviolation` events for `script-src`, with the blocked URI `eval`. In the shell page, both come from line 9, column 3002, of the vendor chunk `styles-*.js`. In the agent page, both come from line 49, column 55267, of its entry chunk. Each place is `allowsEval` of zod 4, which runs `new Function("")` in a `try` (verified by a read of the built files). The vendor chunk of the shell of `main` has the same code at the same place. Thus zod gives these events on `main` too (inferred: the app did not run the shell of `main`). The UI SDK chunks have no `eval` and no `new Function`.

### One React and the size `ui_sdk_spike.openui.size`

**Method**. `tools/react-copies.mjs` ran on the spike branch. The script `tools/spike/ui-sdk-copies.mjs` uses the same recorder on three builds: the shell with its Vite config, the page template, and the agent page of `ui_sdk_spike.openui.renders`. The page builds use `buildPage` of `page-build-child.js`, next to links to the 8 core packages, as the gate links them. For the page template on the shell of `main`, the script built on a copy of the shell with the files of `main`. The start load is each file that the built `index.html` names, with gzip at level 9.

| Build | `react` | `react-dom` | `@ui-sdk/core` | `@ui-sdk/react` |
|---|---|---|---|---|
| Shell page | 1 (19.3.1) | 1 (19.3.1) | 1 (beta.20) | 1 (beta.20) |
| Page template | 1 | 1 | 1 | 1 |
| Agent page | 1 | 1 | 1 | 1 |

`tools/react-copies.mjs` passed 7 of its 8 checks on the spike branch: the shell build, the page template, and the page with the kit extras `recharts` and `prop-types`. The check of the core in `app.asar.unpacked` failed, because the spike built no packaged app.

| Page | Start load on `main` | Start load with the Select | Change |
|---|---|---|---|
| Shell page (`index.html`) | 505.8 KB (149.8 KB gzip) | 661.1 KB (206.2 KB gzip) | +155.3 KB (+56.4 KB gzip), +31% |
| Page template, with its files of `main` | 502.6 KB (147.2 KB gzip) | 659.3 KB (204.0 KB gzip) | +156.7 KB (+56.8 KB gzip) |
| Agent page (`Picker` and `Note`) | | 659.8 KB (204.1 KB gzip) | |

The shell also got a lazy chunk `sheet-presentation` of 40.2 KB, which loads only for a sheet. The CSS grew from 60.4 KB to 62.3 KB. Before the minifier, `@ui-sdk/core` gave 293.6 KB to the start load, and `@ui-sdk/react` gave 42.7 KB.

The shell library imports the wrapper at its top. Thus each agent page that extends `@deepwidgets/shell/library` pays the full cost, also with no Select in its program. One Select costs about the same as OpenUI and zod together (173.1 KB in `ui_sdk_spike.size`).

### Placement `ui_sdk_spike.openui.placement`

| Choice | Copies in one page | What the page gates need | What an agent page sees |
|---|---|---|---|
| A dependency of the shell only (the spike) | 1 of each (verified by a build) | No change. The page reaches the wrapper through `@deepwidgets/shell/ui/*` and `@deepwidgets/shell/library`, which the list allows. The output fence allows each dependency of the shell. The gates gave 0 warnings (verified by a run). | Only the API of the wrapper. An import of `@ui-sdk/*` does not resolve, because the staging `node_modules` has no link to it (inferred from `stagePage`). |
| A kit extra next to the wrapper | 2 of `@ui-sdk/core` and 2 of `@ui-sdk/react`, also with the same version (verified by a build) | No change | The beta API, and a second copy of the behavior engine |
| A kit core package | 1 of each, if the kit links the copy of the app (inferred) | Add `@ui-sdk/react/` and `@ui-sdk/core/` to `ALLOWED_PREFIXES`. Add both packages to `CORE` and `appCoreFolders`. | The beta API. A beta change in an app update can fail the type gate of an agent page at its next install. |

**Method for the kit extra**. `tools/spike/ui-sdk-extra-copy.mjs` copies the UI SDK of the app into a kit folder and links that folder as an extra. A kit installs an extra from npm into its own store. Thus the folder of an extra is never the folder of the app. The test page uses the shell Select and also imports `@ui-sdk/react/select`. React stayed 1 copy, because the build dedupes it and the kit links it.

For the packaged app, `scripts/deepwidgets-packages.mjs` visits the dependencies and the peers of `@deepwidgets/shell`. Thus it unpacks `@ui-sdk/*` into `app.asar.unpacked` with no change (inferred from a read).

### The surface of the wrapper `ui_sdk_spike.openui.surface`

The wrapper is one component with the props of deepWidgets, so a beta change stays in one file of the shell. From beta.19 to beta.23, `dist/select.d.ts` of `@ui-sdk/react` did not change. The Select types of `@ui-sdk/core` changed in 4 internal lines (verified by a diff of the npm packages). The changelog of beta.20 to beta.23 has fixes, and more changes of agent behavior.

| Part | The API of deepWidgets |
|---|---|
| Props | `label: string`, `options: { value, label, disabled? }[]`, `value: string \| null`, `placeholder?`, `disabled?`, and `className?` for the layout of the outer element |
| Event | `onValueChange(value: string)`. It never gives `null`. |
| Styles | Tailwind classes on the token map, inside the file. A page can find `data-dw="select"`, `select-trigger`, `select-value`, and `select-content`. |
| Catalog | `Select(label, options, value?, action?, choice?)` |

The wrapper must not expose these parts of UI SDK:

- The parts (`SelectTrigger`, `SelectContent`, `SelectItem`, and the others) and their `render` prop

- The change details: `reason`, `source`, and `cancel()`

- `createSelectController()` and the prop `controller`

- `items` as `ListData`, with groups and separators

- The place props: `side`, `align`, `sideOffset`, `alignOffset`, `collisionPadding`, `anchor`, `alignItemWithTrigger`, and `container`

- `presentation`, `modal`, `virtualFocus`, `keepMounted`, and `dismissible`

- `multiple`, the search parts, and the async props: `query`, `filter`, `status`, and `onLoadMore`

- The names of `data-slot`, the state attributes, and the CSS variables, such as `--anchor-width` and `--available-height`. Agent styles must not depend on them.

- `createAgent()` and the `data-agent-*` attributes, until the bridge is stable (`widget.ui_sdk_under_openui`)

### Verdict `ui_sdk_spike.openui.verdict`

| Claim | Measured result | Result |
|---|---|---|
| A UI SDK Select fits in `@deepwidgets/shell/ui/` and in `shadcn-widgets@1`, with zod props, `useStateField`, and an action | `tsc -b` of the shell, the shell build, and the shell specs (2 of 2) passed. `widget-kit-imports` passed. | Pass |
| A program with the Select renders in the shared shell of a real widget window, and the bound value shows | Tone showed the label of `s.tone`. Mode and Size showed their `$variable`. | Pass |
| A change in the Select runs the action, and `widget_describe` shows the new state | A choice with the keys and a choice with a click each wrote the host state | Pass |
| A `widget_call` write updates the Select through the live refresh | With `value` from a Query, the Select showed the write 52 ms after the call started. With `value` from a `$variable`, the Select kept its old value. | Pass with a Query field. Fail with a `$variable`. |
| The control works on an agent page from `library_template`, through the page gates, and the render check passes | Each gate passed with 0 fence warnings. A choice with the keys wrote the host state (the page run). A host write showed in 46 ms. | Pass |
| Keyboard navigation works in a 320 by 300 frameless window | Tab, Enter, the arrow keys, End, Escape, and Tab out each worked | Pass |
| Focus goes back to the trigger after the list closes | Yes after Escape and after a choice. No after a press outside or a blur of the window: focus goes to `body`. | Pass, with a note |
| The popup fits the window | Below a trigger at the top, the list takes the free height and scrolls. Near the bottom, it opens above. | Pass |
| A key on a closed trigger changes nothing | The key "p" chose Playful and ran the action | Fail |
| UI SDK causes no CSP violation under `WIDGET_CSP` | 0 from UI SDK. The 2 `eval` events come from zod 4, which `main` has too. | Pass |
| The shell build and the agent page build have one React | 1 copy of `react`, `react-dom`, and each UI SDK package. `tools/react-copies.mjs` passed 7 of 8 checks. The eighth needs a packaged app. | Pass |
| One control adds little to the shell page | +155.3 KB (+56.4 KB gzip), +31%. Each agent page that extends the shell library pays it too. | Fail |
| UI SDK as a dependency of the shell only keeps one copy, with no change to the allowed imports | 1 copy and 0 warnings. A kit extra gave 2 copies. | Pass |
| The wrapper hides the churn of the beta | The props are ours. The React Select types did not change from beta.19 to beta.23. | Pass |

### Facts for the spec `ui_sdk_spike.openui.facts`

- **The binding.** A control for host state shows a Query field and gives the choice to the action in a `$variable` (`choice`). A `$variable` alone does not follow a host write. OpenUI has no other way to give a choice to a `Mutation`.

- **The size.** The shell library imports the wrapper at its top. Thus each agent page that extends the library grows from 502.6 KB to 659.3 KB, also with no Select. A lazy chunk for the UI SDK controls, as the charts have, can keep that cost for the pages that use them (inferred, not built).

- **The placement.** Keep UI SDK a dependency of the shell only. It keeps one copy, needs no change to the page gates, and keeps the beta API away from agent code.

More facts for the spec:

- A key on a closed trigger chooses an item that starts with that letter, and runs the action (verified with the key "p"). One stray key can thus write the host state.

- The guide of `shadcn-widgets@1` already teaches `Select(name, [SelectItem(...)], null, null, $binding)` from the prompt of `lang-core`. The catalog Select must match that signature, or `scripts/guide.ts` must change those lines.

- After a press outside the list, or a blur of the window, focus goes to `body`. A keyboard user must then press Tab to get back into the page.

### Limits `ui_sdk_spike.openui.limits`

- Most steps used the DevTools focus emulation. One step gave the window real focus with `focus()` and `blur()` of Electron main.

- The spike did not test a screen reader, IME input, dark mode, reduced motion, or the window bar over the list.

- The spike did not build the packaged app. Thus it did not run the page gates on the core in `app.asar.unpacked`.

- Other agents ran checks on the Mac during the runs. The times can vary by tens of ms. The test gate stopped the first page run with a stall of more than 750 ms, while the load average of the Mac was about 20. The page run passed with the same bundle.

- The spike tested only the Select. Each other control needs its own wrapper and its own test.
