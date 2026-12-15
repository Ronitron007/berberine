# `ask`: one place where any agent asks you something

A berberine widget. Any connected app can use it to get your attention and ask a question: Claude Code, Claude Desktop, Codex, Cursor or VS Code. You answer in the window.

| `kind` | You see | The answer is |
|---|---|---|
| `confirm` | Yes / No | `true` or `false` |
| `choice` | One button per option | the option |
| `multi` | Checkboxes, Submit | a list of options |
| `text` | A one-line field | a string |
| `longtext` | A text area (⌘↩ sends) | a string |
| `number` | A field, and a slider when `min` and `max` are set | a number |
| `date` | A date picker | `YYYY-MM-DD` |

## Install

The `create` and `library` modes must be on (menu bar panel → Settings), and the `window` mode too, so agents can grow and shrink the window.

1. Get this folder on your Mac:

   ```sh
   git -C ~/path/to/berberine-site fetch origin feat/landing-simple
   git -C ~/path/to/berberine-site checkout feat/landing-simple
   ```

2. In Claude Code, connected to berberine: "Install the berberine widget in `~/path/to/berberine-site/demo/widgets/ask` with `widget_install`."

3. A small window appears: "Nothing needs you". Put it in a corner.

4. Try it: "Ask me in berberine's `ask` widget, as claude-code: kind `choice`, prompt 'Ship or hold?', options Ship and Hold. Then wait for my answer the way its `guide` query says."

## How agents use it

Agents learn this from the `guide` query; `widget_describe` lists it.

1. `ask {from, kind, prompt, options?, placeholder?, min?, max?, step?, session?}` returns `{id}`. In a Claude desktop chat, `session` is `$CLAUDE_CODE_HOST_SESSION_ID`. The card then has Open chat: the page calls `open {id}`, and the host runs macOS `open` on `claude://claude.ai/epitaxy/<session>`. The link form comes from the tracker widget.
2. To get your attention, the agent calls `window_set` with width 380 and height 300. A window you sized or locked yourself stays as you set it.
3. It waits with `widget_await`, using slugs `ask`, kinds `call`, actions `answer` and `cancel`, and `excludeSelf`. Then it reads its answer with `question {id}`. An answer to another agent's question means it waits again.
4. When nothing is open, it shrinks the window back to 300 × 96.
5. `cancel {id}` withdraws a question.

The page calls `answer {id, value}` when you submit, so the change is recorded as yours. The host checks each answer against its kind and refuses one that doesn't fit, such as an option that wasn't offered. It keeps the last 30 closed questions so agents can still read their answers. The chip of a minimised window shows the number of open questions.

## Checked here

- **Types:** type-checked strictly against the versions berberine pins: React 19.3.1, zod 4.6.6, `@openuidev/react-lang` 1.0.1.
- **Host half:** each action and each kind tested with a fake context.
- **Page:** each state rendered with React 19.

The real gates and the render check run on your Mac at install. If one refuses the bundle, its message names the file and the fix.

The page files `main.tsx`, `index.html` and the core block of `styles.css` are berberine's template files, unchanged, because the install compares them.
