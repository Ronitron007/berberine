# Task: one way to make a widget `widget.one_way`

Read `docs/tasks/README.md` first. The spec is `agent_library.guide.one_way` in `docs/specs/agent-library.md`.

## Goal `widget.one_way.goal`

An agent reads one guide, calls one template, and gets one kind of widget: a widget with a page.

## What to build `widget.one_way.build`

1. The guide. Its text is `docs/tasks/widget-one-way-guide.md`. Use it word for word. The types come from `widgetTypesText()`, the list of the parts from `parts.json`, and the comments of `widget.d.ts` change as the text shows. When a sentence of it is wrong against the code, fix it and name it in the PR.

2. `widget_guide` loses the mode `library`. `parts` moves to the mode `create`.

3. `widget_template` takes the slug, the title, and the brief, and gives the six files with `src/index.ts` first. The tool `library_template` goes away.

4. `src/index.ts` of the template sets `catalog` to `__SLUG__@1`. Its program has the two lines of the guide. The example component of `page/library.tsx` shows the count and runs `add` and `reset`, with the parts of the widget kit.

5. `modes.library` goes away: from `MODES`, from the settings schema, and from `checkPageMode`. An old settings file with the key stays valid.

6. The cut section about the program goes to `berberine/mcp/widget/openui-intro.md`. Its first line says that no tool gives it now.

7. The text of version B of `kit_matching` has no word parts, brief, or needs.

8. Each text that names the old mode or the old tool: the descriptions, the next steps, the comments of the template, `berberine/mcp/README.md`, and the rows of the root `CLAUDE.md` that these facts make wrong. You can edit only those facts in `CLAUDE.md`.

## The scripts `widget.one_way.scripts`

- Many scripts in `tools/` and the replays in `.agents/skills/widget-state-models/` call `widget_template` for a quick widget. Move the old template to one fixture in `tools/fixtures/`, and let these scripts use it. Thus they still cover a widget with no page.

- The scripts that check the guide, the template, the modes, or the Settings tab get the new rule.

- `tools/rename-migration.mjs` talks to a host of an old commit. It keeps the old calls for that host.

- Find them with `git grep -nE "widget_template|library_template|modes\.library"`.

## Limits `widget.one_way.limits`

- `tools/slop-check.mjs` lets `berberine/mcp/src/index.ts` grow by no line.

- Do not change `berberine/shell/`. Another agent works there.

- Delete the old code. Keep no second path for the old names.

## Check `widget.one_way.check`

1. Write the test first. It must fail on `main`.

2. `corepack pnpm exec vitest run --root berberine/mcp`

3. `corepack pnpm run build:artifacts`, then `corepack pnpm run build:check`

4. The template must type-check and build with the page gates. `node tools/kit-parts.mjs` runs these gates with no host.

5. `node tools/ui-sdk-load.mjs`, `node tools/slop-check.mjs`, `node tools/name-check.mjs`, and `git diff --check`

6. `node --check` on each changed script. Do not run a script that starts a host or the app. Those runs need a ticket of the smoke queue and the word of the operator. List them under `Findings`.

The mutant: give the OpenUI guide in the answer again. The new test must fail. Put the code back after it.
