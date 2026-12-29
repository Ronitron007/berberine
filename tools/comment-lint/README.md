# Code comments `head.comments`

Berberine code has no comments (owner decision, 2026-12-19). This applies to each person and each agent. DSH code keeps its comments.

## Scope

- The linter checks the TypeScript, JavaScript, and CSS files of `berberine/`, `tools/`, `apps/desktop/**/berberine-*`, and `apps/desktop/src/preload-widget-bar.ts`.

- It does not read YAML, shell, Python, HTML, or JSON files.

- The check is the rule R9 of `tools/slop-check.mjs`, which the pre-commit hook runs. When something is staged, it reads the staged content of all files. When nothing is staged, it reads the files of the worktree. When it stops a commit, run the linter with `--all --fix` and stage the files again. Never use `git commit --no-verify`.

- `--fix` does not write a file when the removal changes its code, such as `and/* */(` in CSS. It names the file. Remove that comment by hand.

- The check needs `typescript` and `css-tree` from `corepack pnpm install --frozen-lockfile`. Without them, a commit of code stops with this command, and a commit of docs passes.

## What stays

A comment stays when a tool, a check, or an agent reads it. `rules.mjs` has the list, and `scope.mjs` has the files.

| Comment | Reader |
|---|---|
| Directives, such as `@ts-expect-error`, `oxlint-disable`, `@vitest-environment`, `@vite-ignore`, `#__PURE__`, and license banners | The tool of the directive |
| `/** */` in `berberine/shell/src/ui/` | `berberine/shell/scripts/parts.ts`, for the component guide |
| All comments of `berberine/mcp/widget/widget.d.ts` | Agents, in the answer of `widget_guide` |
| All comments of the widget template and of the fixed page files of a seed widget | Agents, and the install, which compares the files |
| All comments of `berberine/shell/src/berberine-tokens.css` and `berberine/shell/src/skin/base.css` | `berberine/shell/scripts/skins.ts` writes the files |
| `// ignore-error: <reason>`, and the reason in an empty `catch` | The slop gate (R4) |
| `// name-check: old-name` | `tools/name-check.mjs` |
| `// berberine-trim: <reason>`, with the old lines below it | `git grep berberine-trim` |
| `/* css-selector-gate: <reason> */` | `scripts/verify-css-selectors.ts` |

## Removed comments

`docs/comment-archive/` has the text of each removed comment, with its file and line. When a document names the header of a script, read the header there.

## Commands

```bash
node tools/comment-lint/cli.mjs                     # check the staged files
node tools/comment-lint/cli.mjs --all               # check all files
node tools/comment-lint/cli.mjs --all --fix         # remove the comments
node tools/comment-lint/archive.mjs <folder> <date> # write the comments to a new archive
node tools/comment-lint/verify.mjs <before> <after> # compare two commits without comments
node --test tools/comment-lint/*.test.mjs
```
