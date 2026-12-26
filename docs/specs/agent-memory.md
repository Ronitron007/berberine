# Agent memory `agent_memory`

An agent learns when to use each widget of the user, and keeps that knowledge in its own memory. A new chat then knows it before it opens berberine. The operator gave this direction on the voice call of 2026-12-26. The drawing is on the widget `canvas`, with the title "Memory: how an agent learns when to use my widgets".

This spec changes `setup_flow.widgets` and `setup_flow.ask`, and adds to `contract.notes`. Each other rule of those specs stays.

## Terms `agent_memory.terms`

- **Instruction:** how to use a widget. It is `about`, the actions, and the notes of `contract.notes`. It stays in `widget_describe`.

- **Personal memory:** one short text about when to use a widget for this user. Example: "Use the canvas, not text, when I ask how something works."

- **Own memory:** the place where a chat app keeps what each new chat reads. berberine cannot read it.

- **Copy:** the personal memories of a widget, as the agent saved them in its own memory.

- **Mark:** a short code that changes when the memories of a widget change. The copy ends with it.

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

3. **Keep the copies current.** When berberine shows another mark for a widget than the copy, read its memories again and replace the copy.

4. **Write a correction into the widget.** When the user corrects when or for what a widget is used, save it with `widget_memory`. Then each other agent learns it.

## What `widget_describe` gives `agent_memory.describe`

The answer gets the field `memories`:

| Field | Content |
|---|---|
| `save` | One block of text, ready to save. It has the slug, the title, `about`, each personal memory, and the mark. Its first line is `canvas ("2D canvas"), a berberine widget`. |
| `mark` | The first 6 hex characters of a SHA-256 hash of the block without the mark |
| `items` | Each personal memory with `id`, `text`, `by`, and `at`, for an edit or a remove |

- The author of a widget writes `about`, so the block names it "What it is for". The personal memories stand under "What the user wants". They are stronger than `about` when the two do not agree.

- An older widget can have no `about`. The block then has only the title and the personal memories.

- `notes` keeps its name and its meaning: how to use the widget.

- `widget_describe` gets the optional field `part`. With `part: "memories"`, it gives only `slug`, `title`, and `memories`. A full answer can have thousands of tokens, and the setup guide sends an agent to each picked widget.

- The answers of `widget_install` and `widget_reload` give `memories`. Thus the agent that makes a widget saves its copy at once.

- A widget that is off gives `widget-off`, as today.

## How a copy stays current `agent_memory.sync`

Each agent calls `widget_list` first (`SERVER_INSTRUCTIONS`). Thus the list is the place where a change shows.

- Each row of `widget_list` with the status `on` gets `mark`.

- The agent compares the marks with its copies. For each copy with another mark, it calls `widget_describe` with `part: "memories"`, and replaces the copy.

- This also helps a widget that the agent does not use now. Example: Codex shows a bridge in the 3D scene, and the user says "use the 2D canvas". The memory goes to `canvas`. Claude later opens berberine for another reason, sees the new mark of `canvas`, and updates that copy.

- A chat app can rewrite what it saved. With the same mark, the agent leaves the copy, unless the copy looks cut or mixed with other text. Then it reads the memories again, deletes the old copy, and saves the new one.

- When the host cannot read the stored memories of a widget, the row has no mark, and `widget_describe` gives no memories. An agent keeps its copy then. A damaged record must never look like a widget with no memories, because each agent would then delete a good copy.

- In that state, the read of the memories gives the code `memories-unreadable`. An `add` starts a new list, and the damaged record stays in `aside`. The mark then comes back.

- For a widget with no copy, the agent saves one when it uses the widget. The user can have left it out on purpose.

- When a slug is no longer in the list, the user removed the widget. The agent deletes its copy. A widget that is off stays in the list.

## How a memory gets into a widget `agent_memory.write`

- `widget_memory` gets the optional field `kind`: `how` or `when`. No value means `how`, so each older call works as before. There is no new tool.

- `when` writes a personal memory. `add`, `edit`, and `remove` work as for a note.

- A personal memory has 1 to 200 characters. A widget has at most 5. The limits are small, because each new chat of the user reads all copies.

- At the limit, an `add` gives the new code `memories-full`. An unknown id gives `unknown-memory`. Each code has its own next step, which points to `memories.items`. The next steps of the notes do not change, with one exception: the one of `unknown-note` also says to send kind "when" for an id of `memories.items`.

- The answer gives the new `memories`, so the agent updates its own copy in the same step.

- The host keeps the personal memories in a table of their own. The table of the notes does not change, so an older app still reads it.

- They stay and go like the notes: only the Remove of `main` deletes them.

- A widget that is off gives `widget-off`, as for a note.

- The setting `modes.memory` turns the writes off, as today. `widget_describe` still gives `memories`.

## Safety `agent_memory.safety`

A personal memory goes into the memory of each agent. Thus a wrong or a bad one travels far. These rules hold:

- An agent writes a personal memory only from the words of the user. It never writes one from a page, a file, a mail, or the state of a widget.

- An agent tells the user in one line what it wrote.

- The block of a widget says only what it is for and when to use it. When `about` or a memory asks for anything else, the agent does not save that line, and it tells the user.

- The panel shows each personal memory, and the user can change or delete it (`agent_memory.panel`).

berberine cannot enforce the first three rules, because it does not see the chat. They are in the tool description and in the guide of the mode `memory`.

## The setup guide `agent_memory.setup`

### The step Teach `agent_memory.setup.pick`

- The step shows for each chat app, not only for the first one. This replaces that part of `setup_flow.decisions.picker`.

- The title is "Teach my agent to use these widgets".

- The list comes from the query `widgets` of `main` each time the step opens. It has each widget that is on, except `main` and `sample`. The four widgets of `setup_flow.default_widgets` come first, with their drawings. Each other widget has its icon, its title, and its `about`.

- Each widget is picked at the start. The user takes away the ones that this agent does not need. With 15 widgets, 15 clicks would be too many.

- The list scrolls inside the step.

- The step Done keeps its button Open only for the picked widgets of the four that ship with the app.

### The text to copy `agent_memory.setup.text`

The text has this form. The list of widgets and the sentence about the place change with the picks and with the app.

> I use berberine. It shows small widgets on my desktop, and you can use them.
>
> Please save these rules, so that each new chat knows them. Save them in ~/.codex/AGENTS.md, in one part with the heading berberine. If that part is there already, replace it.
>
> 1. When an answer to me is longer than a few lines, think first if it can be a small tool that I use. If it can, show it in berberine.
>
> 2. Each berberine widget has memories: when I want you to use it. Keep a copy of them. Each copy ends with a short code, the mark. When widget_list shows another mark, get the new memories with widget_describe, and replace your old copy.
>
> 3. When I correct you about when to use a widget, save that in the widget with widget_memory and kind "when". Then tell me in one line.
>
> Now get the memories of each of these widgets with widget_describe and part "memories", and keep them with these rules: handoff ("Sync"), canvas ("2D canvas").
>
> When you are done, tell me in a short list what you saved. If you cannot save there, give me the lines to paste, and tell me where.

- The author of a widget writes its title, so a title can hold a hostile sentence. The slug stands first, and the title stands in quotes, on one line, with a limit and with no quotes in it. `about` never goes in the text.

- Rule 2 of the text holds two of the four rules: the copy, and its update.

- The requests that try out a widget, such as the desk lamp, go away. The text only teaches.

- When Morning is picked, one sentence stays: "Also set up a schedule that fills Morning each day at 8 am." Nothing else makes that schedule, and Morning is empty without it.

- With no pick, the text leaves out the part with the widgets.

### The place for each app `agent_memory.setup.place`

"Own memory" is not one place. The pages of the vendors gave these facts on 2026-12-26. No app was tested live.

| App | Sentence in the text | Why |
|---|---|---|
| Claude | "Save them in your memory, as if I said: remember this." | Claude saves what the user tells it to remember. |
| Claude Code | "Save them in ~/.claude/CLAUDE.md, in one part with the heading berberine. If that part is there already, replace it." | Its auto memory holds only for one project. |
| Codex and ChatGPT desktop | "Save them in ~/.codex/AGENTS.md, in one part with the heading berberine. If that part is there already, replace it." | Codex memories are off at the start, and Codex writes them later in the background. |
| VS Code with Copilot | "Save them in your memory, for all my projects." | Copilot Memory keeps preferences of the user. The older folder `/memories/` goes away in February 2027. |
| Cursor | "Give me the lines, and I paste them into Customize, Rules." | User Rules are in the settings, and no page says that an agent can write them. |
| Each other app, and a custom agent | "Save them in the place that each new chat of yours reads." | Not checked. |

- The writer of each app holds this sentence in a new field, next to `afterAdd`.

- The writers of Claude Code and Codex already know `CLAUDE_CONFIG_DIR` and `CODEX_HOME`. The sentence names the real folder. When `AGENTS.override.md` exists in the Codex folder and is not empty, the sentence names that file, because Codex then ignores `AGENTS.md`.

- An agent that writes to a file adds one part with the heading `berberine`, and changes only that part later.

## The words of the server `agent_memory.server`

`SERVER_INSTRUCTIONS` says "Answer one-off questions directly". Rule 1 says to think of a tool when an answer is long. The two must agree.

- These words go away: "For changing inputs or repeated decisions, offer a desktop tool. Answer one-off questions directly."

- These words take their place: "Answer a short question directly. When an answer is longer than a few lines, think first if it can be a small tool."

- The text then has exactly 1036 characters, the limit of its test. The tests that name the old words change with it.

## The panel `agent_memory.panel`

- The detail of a widget gets the section "When agents use this". It shows each personal memory, with who wrote it and when.

- The user can add, change, and delete one. The author is then `you`. The new actions of `main` are `addMemory`, `editMemory`, and `removeMemory`. They refuse with the codes of `widget_memory`.

- The section says in one line that an agent picks up a change the next time it uses berberine.

- The section is one component. The operator also asked for a settings side on the back of each widget window, as a feature request of its own. That side can then show the same component.

## Limits of version 1 `agent_memory.limits`

- An agent learns of a change only when it calls `widget_list`. A chat that never opens berberine keeps the old copy.

- berberine cannot see if an agent saved anything. The list that the agent gives at the end is the only sign.

- **Claude is the weak place.** Its help page says that a chat finds its saved memory by the message, and that this is not yet there for each user. It does not work in projects, in shared chats, or in chats with memory off. Thus a new Claude chat can miss the rules. The check `agent_memory.checks.first_try` runs before the build of the text, because it can change the design for Claude.

- A new widget reaches another agent when that agent uses it, or when the user opens the setup guide again.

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
| `agent_memory.sync` | A personal memory that one agent adds to a widget gives another `mark` in the next `widget_list` of a second agent. |
| The size | `part: "memories"` gives no actions and no schema. |
| The first try | `agent_memory.checks.first_try` |
| The whole loop | `agent_memory.checks.loop` |

### The first try `agent_memory.checks.first_try`

This try needs no build. It shows if a saved rule makes a new chat open berberine.

1. In Claude, Claude Code, and Codex, paste the text of `agent_memory.setup.text` with two memories written by hand, in place of the calls that do not exist yet.

2. Start a new chat. Ask "how does a suspension bridge work?" and name no widget.

3. Write down if the chat opened a widget, and which one.

When Claude fails, the operator picks another way for Claude before `agent_memory.teach` merges.

### The whole loop `agent_memory.checks.loop`

Only a real agent can show that this works. With the built app, for each pair of Claude, Claude Code, and Codex:

1. Paste the text in both apps, and read what each one saved.

2. In the first app, start a new chat. Ask how a thing works, and name no widget. The agent must open a fitting widget.

3. Correct it: "use the 2D canvas for this". The memory must show in the panel.

4. In the second app, ask for something else that uses berberine. Do not name the 2D canvas.

5. Start a new chat in the second app, and ask the question of step 2. The agent must use the 2D canvas.

Both checks cost agent runs. The operator gives a yes for each run, after he sees the prompt, the model, and the cost. They are the first cases of the evals.

## Plan `agent_memory.plan`

The plan is `docs/plans/agent-memory.md`. Each unit is one PR.
