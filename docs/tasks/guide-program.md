# Task: the program guide on request `guide.program`

Read `docs/tasks/README.md` first. The spec is `agent_library.guide.program` in `docs/specs/agent-library.md`.

## Goal `guide.program.goal`

An agent that makes a widget gets a short guide. It gets the OpenUI guide only when it asks for it.

## Files `guide.program.files`

- `berberine/mcp/src/index.ts`: `WIDGET_API_GUIDE`, `guideText`, and the next step of `widget_template`

- `berberine/mcp/src/kit-tools.ts`: the schema, the descriptions, and the answer of `widget_guide`

- `berberine/mcp/src/library-guide.ts`: the sentence that names the mode `create`

- `berberine/mcp/widget/template/src/index.ts`: the comment that names the mode `create`

- `berberine/mcp/README.md`: the row of `widget_guide`

- `berberine/mcp/tests/kit-tools.test.ts`: the new test

- `tools/widgets-create.mjs`, `tools/widgets-kit-matching.mjs`, `tools/widgets-mcp.mjs`, and `tools/widgets-mcp-library-guide.mjs`: the assertions that read the OpenUI guide from the mode `create`

You can add one file in `berberine/mcp/src/`. Add it to `berberine/mcp/tsconfig.host.json` too.

## Limits `guide.program.limits`

- `tools/slop-check.mjs` lets `berberine/mcp/src/index.ts` grow by no line.

- The page guide has 7,999 of its 8,000 characters. Put the new words in place of old ones.

- Do not change `berberine/shell/`. Another agent works there.

## Check `guide.program.check`

1. Write the test first. It must fail on `main`.

2. `corepack pnpm exec vitest run --root berberine/mcp`

3. `corepack pnpm run build:artifacts`, then `corepack pnpm run build:check`

4. `node tools/slop-check.mjs`, `node tools/name-check.mjs`, and `git diff --check`

5. `node --check` on each changed script in `tools/`. Do not run these scripts. They start a host, and that needs a ticket of the smoke queue and the word of the operator. Write this under `Findings`.

The mutant: give the OpenUI guide in the answer without `program`. The new test must fail. Put the code back after it.
