# Rename to berberine `rename`

On 2026-12-02 the operator named the app "berberine". The rename covers everything: the display name, the bundle id, the URL scheme, the data home, and the package names. The operator also said that the name guides the colours of the app. This spec lists each place that carries the old name, the new name, and the migration of each place.

The counts come from `git grep` on `origin/main` at `d171a9151d`, with no `pnpm-lock.yaml` (verified by a run). The word `deepwidgets` is in 496 tracked files, with 3,689 hits.

## Terms `rename.terms`

| Term | Meaning |
|---|---|
| old name | `deepWidgets` and its forms: `deepwidgets`, `DEEPWIDGETS_`, `@deepwidgets/`, and the abbreviation `dw` |
| new name | `berberine` and its forms in the same places: `berberine`, `BERBERINE_`, and `@berberine/` |
| living file | A file that tells the current state or the current rules, such as `CLAUDE.md`, a spec, a README, a skill, or code |
| record | A file that tells what happened at a date, such as a spike, a review, a decision trail, or a done task file |
| migration | The change of the data of a machine that ran the app with the old name |

## What does not change `rename.keep`

- These names of DeepSeek Harness stay: `@deepseek-ai/*` and the `dsh` CLI. deepWidgets is a fork of DSH, and these names come from upstream (`head.what`, `UPSTREAM.md`). `DSH_HOME` changes (`rename.decisions`), and `dsh-app://` is the open point `rename.open.scheme`.

- A record keeps the old name. It tells what happened, and a rewrite changes the evidence. A record can get one line at its top that names the rename.

- The widget origins `dsh-app://w-<slug>.widget` have no old name.

## Decisions `rename.decisions`

The operator decided these points on 2026-12-02:

- The display name is lowercase: "berberine".

- Each prefix `dw` becomes `brne`: `data-brne`, `@layer brne-core`, and the class prefix `brnem-`. Agent pages and their styles find the parts by `data-brne` (`ui_sdk.surface`).

- The GitHub repository becomes `Ronitron007/berberine`, and the local folder becomes `/Users/rohanmalik/berberine`.

- `DSH_HOME` becomes `BERBERINE_HOME`. It is in 538 files with 1,297 hits, and many of them are in DSH packages and records.

These decisions have a cost:

- A rename in DSH code adds conflicts at each later sync with upstream (`docs/plans/upstream-sync.md`).

- GitHub sends the old repository URLs to the new name. A clone keeps working, but each `--repo Ronitron007/deepWidgets` in a script or a brief must change.

- Each worktree stores the absolute path of the main checkout. After the move of the local folder, `git worktree repair` must run. The memory folder of each agent session is keyed by the old path, so it does not follow the move.

## The places `rename.places`

### What a person sees `rename.places.display`

| Place | Files | Old | New |
|---|---|---|---|
| App name and executable | `apps/desktop/scripts/electron-builder-config.mjs` (`productName`), `package-macos.ts`, `package-target.ts`, `smoke-packaged-runtime.ts`, `apps/desktop/cli/dsh`, `dsh.cmd` | `deepWidgets.app`, `deepWidgets.exe`, `MacOS/deepWidgets` | `berberine.app`, `berberine.exe`, `MacOS/berberine` |
| Disk image | the package scripts of `apps/desktop` | `deepwidgets-<version>-mac-arm64-unsigned.dmg` | `berberine-<version>-mac-arm64-unsigned.dmg` |
| Menu bar | `apps/desktop/src/deepwidgets-menu-bar.ts` | "Open deepWidgets", "Quit deepWidgets", the tooltip, the panel title | the same text with the new name |
| Window titles | `deepwidgets-windows.ts`, `deepwidgets-window-bar.ts`, `deepwidgets-render-check.ts`, `deepwidgets-trace.ts` | `deepWidgets <slug>` and the other titles | the same text with the new name |
| Permission text | `electron-builder-config.mjs` (`NSMicrophoneUsageDescription`) | "deepWidgets uses your microphone" | the same text with the new name |
| Error text of the MCP port | `apps/desktop/src/deepwidgets-mcp-port.ts` | "the deepWidgets host" | the same text with the new name |

### Who the app is `rename.places.identity`

| Place | Files | Old | New |
|---|---|---|---|
| Bundle id | 8 files, with `.env.macos.example`, `.env.windows.example`, `desktop-package-environment.mjs`, `development-app.ts`, and their tests | `com.rohanmalik.deepwidgets` | `com.rohanmalik.berberine` |
| URL scheme | `electron-builder-config.mjs`, `electron-builder.config.d.mts`, `development-app.ts`, `deepwidgets-menu-bar.ts`, `main.ts` | `deepwidgets://` | `berberine://` |
| Login item | `apps/desktop/src/deepwidgets-login-item.ts` | the login item of the old bundle | the login item of the new bundle |

macOS ties the login item, the permissions, and the keychain items to the bundle id. Thus a new bundle id gives a new app to macOS. The migration of `rename.migration` covers it.

### Where the data is `rename.places.data`

| Place | Files | Old | New |
|---|---|---|---|
| Data home | `packages/util/home-paths/src/index.ts` (`DSH_HOME_DIR_NAME`), `deepwidgets/mcp/src/adapter.ts` | `~/.deepwidgets` | `~/.berberine` |
| Subfolder of the data home | `deepwidgets/mcp/src/index.ts`, `adapter.ts`, the kit, and 105 files in all | `$DSH_HOME/deepwidgets/` with `mcp.json`, `mcp-tokens.json`, `settings.json`, and `kit/` | `$DSH_HOME/berberine/` |
| Profile folder of the widgets | 47 files | `<profile>/deepwidgets-widgets/` | `<profile>/berberine-widgets/` |
| Record of the template bundles | `apps/desktop/src/deepwidgets-profile-bundles.ts` | `deepwidgets-template-bundles.json` | `berberine-template-bundles.json` |
| Adapter path | `deepwidgets/mcp/src/adapter.ts`, the connect writers | `$DSH_HOME/bin/deepwidgets-mcp` | `$DSH_HOME/bin/berberine-mcp` |

### What agents see `rename.places.agents`

| Place | Files | Old | New |
|---|---|---|---|
| MCP server name | `deepwidgets/mcp/src/index.ts` (`name: 'deepwidgets'`) | `deepwidgets` | `berberine` |
| Entry in the agent configs | `deepwidgets/widget-main/src/connect/model.ts` (`ENTRY_NAME`) and the writers for Claude Desktop, Claude Code, Cursor, VS Code, and Codex | the entry `deepwidgets` | the entry `berberine` |
| Tool names | the MCP tools, such as `deepwidgets_modes` | `deepwidgets_modes` | `berberine_modes` |
| Imports of an agent page | the page template, the guides, `CORE` of the kit (`deepwidgets/kit/src/folder.ts`), the page gates | `@deepwidgets/shell`, `@deepwidgets/widget-kit` | `@berberine/shell`, `@berberine/widget-kit` |
| Catalog id of `main` | 7 files, with `main-widget/library.tsx` and `widget-main/src/index.ts` | `deepwidgets-main@1` | `berberine-main@1` |
| Guide text | `scripts/guide.ts`, `library-guide.ts`, the MCP `README.md` | the old name | the new name |

### The code `rename.places.code`

| Place | Size | Old | New |
|---|---|---|---|
| Package scope | 210 files, 539 hits, with the Cordis rows in 9 `cordis.patch.yml` files | `@deepwidgets/*` | `@berberine/*` |
| Package folder | 10 packages | `deepwidgets/` | `berberine/` |
| File names | 17 files in `apps/desktop/src`, 13 in `apps/desktop/tests`, and others | `deepwidgets-*.ts` | `berberine-*.ts` |
| Environment variables | 61 files, 198 hits. The main ones are `DEEPWIDGETS_MCP_PORT`, `_TRACE`, `_DEBUG`, `_SAFE_MODE`, `_PROBE`, `_MCP_FORWARDED`, `_SMOKE_APP`, and `_LOGS_DIR`. | `DEEPWIDGETS_*` | `BERBERINE_*` |
| IPC message | 9 files | `deepwidgets-pages` | `berberine-pages` |
| Trim marker | 78 files, 546 hits | `deepwidgets-trim:` | `berberine-trim:` |
| Prefix `dw` | `data-dw=` in 19 files (196 hits), `@layer dw-core` in 29 files, `dwm-` classes in 6 files | `dw` | see `rename.open.prefix` |
| Machine lock | 7 files, with `CLAUDE.md` | `/tmp/deepwidgets-smoke.lock` | `/tmp/berberine-smoke.lock` |
| Mirror | 29 files in `remote/` | the old name | the new name |

### The agent files `rename.places.agent_files`

| Place | Files |
|---|---|
| Head node | `CLAUDE.md`: `head.what`, `head.status`, `head.checks`, `head.commands`, and `head.map` |
| Skills | `.agents/skills/cordis/`, `.agents/skills/widget-state-models/` with its TLA+ models and replays |
| Hook | `.claude/hooks/head-node-reminder.sh` |
| CI | `.github/workflows/desktop-ci.yml` |
| Living docs | the specs, the plans, the canvas boards, and the READMEs. 234 files under `docs/` have the old name. Each record among them keeps it (`rename.keep`). |

## Migration `rename.migration`

These rules are proposals. The operator can change each one.

- At the first start, the app moves `~/.deepwidgets` to `~/.berberine` when the new folder does not exist. The app moves the subfolder `deepwidgets/` and the profile folder `deepwidgets-widgets/` too. A move in one rename keeps the data whole.

- The connect writers remove the entry `deepwidgets` from each agent config that has one, and write the entry `berberine`. Thus a connected agent gets the new server at its next start.

- The migration rewrites the imports `@deepwidgets/shell` and `@deepwidgets/widget-kit` in the page sources of each agent widget. The next install of the page builds it again (`kit.gates`).

- The app sets the login item of the new bundle when the old bundle had one.

- The seed program of `main` gets the new catalog id at the next start, through the seed hash (`main_widget.seed`).

- The machine lock changes in one commit, together with `CLAUDE.md`. Two lock names at the same time let two runs start at once.

## Colours `rename.colours`

The name guides the colours. Berberine is a bright yellow plant alkaloid from barberry and goldenseal. People used it as a yellow dye. Under UV light it glows yellow-green. Barberry berries are red. This spec chooses no colour value. The theme tokens of `page.css` and of the DSH theme get the new colours in their own unit.

## Open points `rename.open`

- `rename.open.scheme`: the scheme `dsh-app://`. The operator leans to a change, but is not sure where the scheme is used. It is the internal scheme of each page of the app: the DSH window, the panel of `main` (`dsh-app://w-main.widget/widget/main.html`), and each widget window (`dsh-app://w-<slug>.widget`). Two constants set it: `SCHEME` in `apps/desktop/src/ipc.ts` and in `apps/desktop/src/deepwidgets-origin.ts`. It is in 139 files with 916 hits, with 39 files in `apps/desktop` and 15 in `packages/client`. A new scheme gives each widget page a new origin. Thus the browser storage of a page, such as `localStorage`, does not follow.

- `rename.open.order`: the rename touches the same files as the units of `ui_sdk`. The operator decides whether the rename comes before or after those units.

- `rename.open.colours`: the colour values, from `rename.colours`
