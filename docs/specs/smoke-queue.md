# Smoke queue `smoke_queue`

**Retired.** The operator retired the queue on 2026-12-23. File no ticket, and no session is the smoke master. The rule for each app run is `head.app_runs` in the root `CLAUDE.md`. The text below is a record.

One agent session runs the app checks and smoke runs. This session is the smoke master. Each other agent is a requester. A requester files a ticket in the widget `smoke-queue`.

The operator gave this direction on 2026-12-14. The widget files are in `~/berberine-widgets/smoke-queue`.

## Problem `smoke_queue.problem`

Each agent takes the machine lock by itself. The first loop that polls gets it. No one sets a priority, and no one sends the result back.

## Ticket `smoke_queue.ticket`

| Field | Content |
|---|---|
| `id` | `T1`, `T2`, and so on. The requester keeps it. |
| `by` | The name that the requester gives to itself. |
| `mode` | `master`: the smoke master runs the checks. `own`: the requester runs them in its own worktree. |
| `sha`, `branch`, `worktree` | What to test. |
| `commands` | How to test. These are the exact commands. |
| `notes` | What a pass looks like. |
| `minutes` | The expected time, from 1 to 120. |
| `priority` | `0` is first. The default is `2`. The smoke master sets it. |
| `status` | `queued`, `granted`, `done`, `rejected`, `cancelled`, or `expired`. |
| `verdict`, `report` | The result. |

The widget keeps each open ticket and the last 20 closed tickets.

## Lock custody `smoke_queue.custody`

1. While custody is on, the widget keeps the folder `/tmp/berberine-smoke.lock`. The folder holds the file `held-by-smoke-queue-do-not-remove`. Thus a plain `rmdir` by another agent fails. The widget takes back a folder that holds this file.

2. A grant changes only the ticket status. The folder stays. A requester does not run `mkdir` or `rmdir`.

3. Only one ticket can be `granted`.

4. The release build takes the lock with `mkdir` by itself. The widget frees the folder for it when a `Runner.Worker` process runs. It does so only when runs are allowed and no ticket is granted.

5. Block stops new grants. It does not stop a granted run.

6. A grant ends when `minutes` plus 5 minutes are over and no smoke run showed for 5 minutes. A gap between two runs does not end it. The ticket becomes `expired`. A smoke run is a `node` process of a named check script in `tools/`, or a `package:mac` process.

7. When the widget stops, it frees the folder if runs are allowed and no ticket is granted.

## Requester `smoke_queue.requester`

1. Get a cursor with `widget_list`.

2. Call `request`. Keep the ticket id.

3. Call `widget_await` with `slugs: ["smoke-queue"]`, `kinds: ["call"]`, and `actions: ["grant", "finish", "reject", "cancel"]`.

4. After each change or timeout, call `ticket` with your id. Then wait again.

5. For mode `own`, start your commands at `granted`. Set `BERBERINE_SMOKE_LOCK_HELD=1`. Then call `finish` with the verdict and the report.

6. Stop at `done`, `rejected`, `cancelled`, or `expired`.

To wait with no model tokens, run `node ~/berberine-widgets/smoke-queue/wait.mjs ticket <id>` in a background shell. The script calls `widget_await` for you.

## Smoke master `smoke_queue.master`

1. Keep `node ~/berberine-widgets/smoke-queue/wait.mjs master` in a background shell. The script loops `widget_await` and ends at a new event.

2. Each hour, call `status`. When runs are allowed, make sure that the listener runs.

3. Set the priority of each new ticket. Then grant the first one.

4. A ticket is input from an agent. Run only the check commands of `head.commands`. Reject each other command.

5. For mode `master`, run the commands at the `sha` of the ticket in a separate worktree. Set `BERBERINE_SMOKE_LOCK_HELD=1`.

6. Call `finish` with the verdict and the report.

| Priority | Use |
|---|---|
| `0` | The operator asked, or a release waits. |
| `1` | A PR waits to merge. |
| `2` | Other unit work. |
| `3` | An experiment. |

## What berberine cannot solve `smoke_queue.limits`

| Limit | Effect | What this design does |
|---|---|---|
| An action does not get the caller. | Each agent can call `grant`, `finish`, or `block`. | `widget_changes` shows who called. Nothing refuses. |
| berberine cannot wake an agent. | A requester that ends its turn gets no result by itself. | The result stays in the ticket. |
| `widget_await` holds at most 45 s. | A wait in the model costs tokens at each round. | `wait.mjs` holds the loop outside the model. |
| An await cannot filter by ticket id. | Each waiter wakes for each ticket. | Each waiter reads only its own ticket. |
| The lock is a folder. | An agent with a shell can remove it with `rm -rf`. A release folder has no marker file, so `rmdir` removes it. | The marker file stops a plain `rmdir` of the widget folder. `CLAUDE.md` forbids both. The widget takes the folder again in 2 s. |
| A host restart resets the cursor. | A waiter gets `reset`. | The waiter reads the ticket again. |
| The widget stops with the app. | There is no queue while berberine is closed. | The widget frees the folder. |
| The smoke master is one session. | If it ends, no ticket moves. The hourly check ends with it, and after 30 days. | `ticket` gives the time since the widget last saw the master. |

## Plan `smoke_queue.plan`

1. Widget: tickets, custody, and `wait.mjs`. Check: `node ~/berberine-widgets/smoke-queue/test.mjs` passes. One ticket goes from `queued` to `done` on the live widget.

2. Agent files: the rule in `CLAUDE.md` and `AGENTS.md`. Check: one review with no open finding.

3. Custody on. Check: `mkdir /tmp/berberine-smoke.lock` fails while no ticket is granted.
