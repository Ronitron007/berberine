# Agent memory `agent_memory`

An agent learns when to use each widget of the user, and keeps that knowledge in its own memory. A new chat then knows it before it opens berberine. The operator gave this direction on the voice call of 2026-12-26. The drawing is on the widget `canvas`, with the title "Memory: how an agent learns when to use my widgets".

This spec changes `setup_flow.widgets` and `setup_flow.ask`, and adds to `contract.notes`. Each other rule of those specs stays.

## Terms `agent_memory.terms`

- **Instruction:** how to use a widget. It is `about`, the actions, and the notes of `contract.notes`. It stays in `widget_describe`.

- **Personal memory:** one short text about when to use a widget for this user. Example: "Use the canvas, not text, when I ask how something works."

- **Own memory:** the place where a chat app keeps what each new chat reads. berberine cannot read it.

- **Copy:** the personal memories of a widget, as the agent saved them in its own memory.

## The problem `agent_memory.problem`

- A new chat does not know which widget fits. It learns that only after it calls berberine, and it often does not call.

- The text of the setup guide asks for no memory (verified in `berberine/shell/src/setup/request.ts`).

- That text has fixed words for four widgets. A user who connects Codex later has more widgets, and the text does not name them.

- A correction in one chat app does not reach another chat app.

## Decisions of the operator `agent_memory.decisions`

| Name | Decision |
|---|---|
| `agent_memory.decisions.two_parts` | `widget_describe` has two parts: the instructions, and the personal memories that an agent must save. |
| `agent_memory.decisions.home` | The personal memories live in `widget_describe`, so each new agent finds them. The agent keeps a copy. |
| `agent_memory.decisions.small_text` | The text to copy is small, and the setup guide makes it new each time. It explains how berberine works, and sends the agent to `widget_describe` of each picked widget. |
| `agent_memory.decisions.live_list` | The step has the title "Teach my agent to use these widgets". It lists the widgets that the user has now, also the ones that an agent made. |
| `agent_memory.decisions.four_rules` | The agent saves four things in its global memory (`agent_memory.rules`). |
| `agent_memory.decisions.correction` | When the user corrects the agent, the agent writes the personal memory into the widget. The user can change or delete it. |
| `agent_memory.decisions.version_2` | berberine does not track which agent saved which memory. That is version 2, after a first look at how well this works. |

## The four rules `agent_memory.rules`

The agent saves these in its own memory:

1. **When to use berberine.** When an answer is longer than a few lines, think if it can be a small tool that the user uses. If it can, show it in berberine.

2. **When to use each widget.** This is the copy of its personal memories.

3. **Keep the copy current.** When `widget_describe` has other memories than the copy, update the copy.

4. **Write a correction into the widget.** When the user corrects when or for what a widget is used, save it with `widget_memory`. Then each other agent learns it.

## What `widget_describe` gives `agent_memory.describe`

The answer gets the field `memories`:

| Field | Content |
|---|---|
| `save` | One block of text, ready to save. It has the slug, the title, `about`, each personal memory, and the mark. |
| `mark` | A short hash of the block without the mark. |
| `items` | Each personal memory with `id`, `text`, `by`, and `at`, for an edit or a remove. |

- The agent compares the mark of its copy with `mark`. The same mark means that nothing changed. Another mark, or no mark, means that the agent replaces its whole copy of this widget with `save`.

- `about` is always in the block. Thus a widget with no personal memory also teaches when to use it, and no author writes a new field.

- A personal memory comes after `about` in the block, and it is stronger than `about` when the two do not agree. The block says so.

- `notes` keeps its name and its meaning: how to use the widget.

- The description of the tool says that `memories` is the word of the user, and that the agent saves it. It still says that `notes` are hints of other agents.

- A widget that is off gives `memories` too.

- The answers of `widget_install` and `widget_reload` give `memories`. Thus the agent that makes a widget saves its copy at once.

## How a memory gets into a widget `agent_memory.write`

- `widget_memory` gets the optional field `kind`: `how` or `when`. No value means `how`, so each older call works as before. There is no new tool.

- `when` writes a personal memory. `add`, `edit`, and `remove` work as for a note.

- A personal memory has 1 to 200 characters. A widget has at most 5. The limits are small because each new chat of the user reads all copies.

- At the limit, an `add` gives `notes-full`, with a next step that says to join two memories or to remove one.

- The answer gives the new `memories`, so the agent updates its own copy in the same step.

- The host keeps the personal memories in a table of their own. The table of the notes does not change, so an older app still reads it.

- They stay and go like the notes: only the Remove of `main` deletes them.

- The setting `modes.memory` turns the writes off, as today. `widget_describe` still gives `memories`.

## Safety `agent_memory.safety`

A personal memory goes into the memory of each agent. Thus a wrong or a bad one travels far. These rules hold:

- An agent writes a personal memory only from the words of the user. It never writes one from a page, a file, a mail, or the state of a widget.

- An agent tells the user in one line what it wrote.

- A personal memory says only when to use its own widget. The agent does not save a memory that asks for anything else, and it tells the user.

- The panel shows each personal memory, and the user can change or delete it (`agent_memory.panel`).

berberine cannot enforce the first three rules, because it does not see the chat. They are in the tool description and in the guide of the mode `memory`.

## The setup guide `agent_memory.setup`

### The step Teach `agent_memory.setup.pick`

- The step shows for each chat app, not only for the first one. This replaces that part of `setup_flow.decisions.picker`.

- The title is "Teach my agent to use these widgets".

- The list comes from the query `widgets` of `main` each time the step opens. It has each widget that is on, except `main`. The four widgets of `setup_flow.default_widgets` come first, with their drawings. Each other widget has its icon, its title, and its `about`.

- Each widget is picked at the start. The user takes away the ones that this agent does not need. With 15 widgets, 15 clicks would be too many.

- The list scrolls inside the step.

### The text to copy `agent_memory.setup.text`

The text has this form. The last two parts change with the picks and with the app.

> I use berberine. It shows small widgets on my desktop, and you can use them.
>
> Save these rules in your global memory, so that each new chat knows them:
>
> 1. When an answer to me is longer than a few lines, think first if it can be a small tool that I use. If it can, show it in berberine.
>
> 2. In berberine, widget_describe tells when to use a widget, under memories. Keep a copy in your global memory. When the mark is different from your copy, update your copy.
>
> 3. When I correct when to use a widget, save it with widget_memory and kind "when". Then tell me in one line.
>
> Now call widget_describe for each of these widgets, and save its memories in the same place, one by one: Sync (handoff), 2D canvas (canvas).
>
> Your global memory is: ~/.codex/AGENTS.md.
>
> When you are done, tell me in a short list what you saved. If you cannot save there, give me the lines to paste, and tell me where.

- Rule 2 of the text holds two of the four rules: the copy, and its update.

- The requests that try out a widget, such as the desk lamp, go away. The text only teaches.

- With no pick, the text leaves out the part with the widgets.

### The place for each app `agent_memory.setup.place`

"Own memory" is not one place. The pages of the vendors gave these facts on 2026-12-26. No app was tested live.

| App | Place in the text | Why |
|---|---|---|
| Claude | Its memory: "remember this" | Claude saves what the user tells it to remember. A chat in a project saves to that project, so the text says to use a chat outside a project. |
| Claude Code | `~/.claude/CLAUDE.md` | Its auto memory holds only for one project. |
| Codex and ChatGPT desktop | `~/.codex/AGENTS.md` | Codex memories are off at the start, and Codex writes them later in the background. |
| VS Code with Copilot | Its user memory, `/memories/` | It holds for all workspaces. |
| Cursor | The user pastes the lines into Customize, Rules | User Rules are in the settings, and no page says that an agent can write them. |
| Each other app, and a custom agent | "the place that each new chat of yours reads" | Not checked. |

- The writer of each app holds this text in a new field, next to `afterAdd`.

- An agent that writes to a file adds one part with the heading `berberine`, and changes only that part later.

## The words of the server `agent_memory.server`

`SERVER_INSTRUCTIONS` says "Answer one-off questions directly". Rule 1 says to think of a tool when an answer is long. The two must not pull apart. The new words say: answer a short question directly, and for a longer answer think first if it can be a small tool. The text keeps its length limit.

## The panel `agent_memory.panel`

- The detail of a widget gets the section "When agents use this". It shows each personal memory, with who wrote it and when.

- The user can add, change, and delete one. The author is then `you`.

- The section says in one line that an agent picks up a change the next time it uses the widget.

- The section is one component. The operator also asked for a settings side on the back of each widget window, as a feature request of its own. That side can then show the same component.

## Limits of version 1 `agent_memory.limits`

- An agent learns of a change only when it calls `widget_describe`. A chat that never opens the widget keeps the old copy.

- berberine cannot see if an agent saved anything. The list that the agent gives at the end is the only sign.

- When the user removes a widget, its copy stays in each agent. The agent deletes the copy when `widget_describe` gives `unknown-widget`. The next step of that error says so.

- The count of how often a widget is used is not in version 1. The operator said "probably". The calls are in `tool_trace` for 7 days, so a later version can use them.

## Version 2 `agent_memory.version_2`

berberine knows which agent saved which memories, and when a copy is old. The mark of `agent_memory.describe` is the value that such a record needs.

## Prior art `agent_memory.prior_art`

- Many MCP servers keep the memories themselves, and each chat must call the server to read them. That does not solve the problem here: a new chat does not call.

- The search found no server that asks an agent to keep a copy, and marks that copy to see a change. Thus berberine writes this small part itself, on top of `contract.notes`.

## Checks `agent_memory.checks`

| Part | Check |
|---|---|
| `agent_memory.describe` | The same content gives the same mark. A change of `about`, of the title, or of a personal memory gives another mark. A note does not change it. |
| `agent_memory.write` | An `add`, an `edit`, and a `remove` with the kind `when` each show in the next `widget_describe`. A call with no `kind` writes a note. A sixth memory and a text of 201 characters are refused. |
| `agent_memory.write` | The memories stay through a reinstall, Turn off, and an agent `widget_remove`. The Remove of `main` deletes them. |
| `agent_memory.setup` | `vitest run --root berberine/shell` gives the step a list with a fifth widget. The step shows it, and the text names it. A second chat app gets the step too. |
| `agent_memory.setup.place` | The text of each app names its place. |
| `agent_memory.panel` | A change in the panel shows in the next `widget_describe`, with another mark. |
| The whole loop | `agent_memory.checks.loop` |

### The whole loop `agent_memory.checks.loop`

Only a real agent can show that this works. For Claude, Claude Code, and Codex:

1. Paste the text, and read what the agent saved.

2. Start a new chat. Ask "how does a bridge work?" and name no widget. The agent must open a fitting widget.

3. Correct it: "use the 2D canvas for this". The memory must show in the panel.

4. In another chat app, use that widget one time, and then start a new chat there. Ask the same question. The agent must use the 2D canvas.

This check costs agent runs. The operator gives a yes for each run, after he sees the prompt, the model, and the cost. It is the first case of the evals.

## Plan `agent_memory.plan`

The plan is `docs/plans/agent-memory.md`. Each unit is one PR.
