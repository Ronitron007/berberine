Implement the deepWidgets unit `connect.adapter` exactly as the task file `docs/tasks/connect-adapter.md` says. That
task file is the authority (see `docs/tasks/README.md`); it was planned and critiqued by an ensemble (Codex, Kimi,
Grok, Opus). Read it first, then `CLAUDE.md`, `docs/specs/connect.md`, `deepwidgets/mcp/README.md`.

Deliverables (all in the task file):
1. `deepwidgets/mcp/src/adapter.ts` (Node built-ins only) + build wiring in `deepwidgets/mcp/tsconfig.host.json`,
   `deepwidgets/mcp/tsdown.config.ts`, `deepwidgets/mcp/package.json` (`files` only).
2. `deepwidgets/mcp/src/index.ts`: last request time per agent name + `McpSettingsService.lastRequests()`.
3. `apps/desktop/src/deepwidgets-mcp-adapter-path.ts` + one guarded call in `apps/desktop/src/main.ts`.
4. `tools/connect-adapter.mjs` (the unit check), the packaged step in `tools/smoke-packaged-app.mjs`.
5. Vitest specs in `apps/desktop/tests/` (`connect-adapter.spec.ts`, `deepwidgets-mcp-adapter-path.spec.ts`).
6. `deepwidgets/mcp/README.md` section `mcp_readme.adapter` and the limits line.

Rules: follow the repo code style (TypeScript, 2-space, no semicolons, JSDoc in the plain style of index.ts). Keep it
small: no new dependencies, no lockfile change, do not edit CLAUDE.md, docs/specs, docs/plans, or the task file. Use the
skills in `.agents/skills/` named for this work in CLAUDE.md `head.skills` (cordis, dsh-error-handling,
dsh-ci-test-reliability for tests that listen on ports).
Verify before you finish: `corepack pnpm run build:artifacts` passes; `node tools/connect-adapter.mjs` prints
`connect-adapter: pass`; `corepack pnpm exec vitest run apps/desktop/tests/connect-adapter.spec.ts
apps/desktop/tests/deepwidgets-mcp-adapter-path.spec.ts` passes; `node tools/widgets-mcp.mjs` still passes.
