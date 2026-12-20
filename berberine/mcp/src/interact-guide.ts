/**
 * The server `instructions`, the guide of the mode `interact` (`modes.guide`), and the guidance strings of
 * `widget_await` (`turn_delivery.tool`). Keeping them here keeps `index.ts` focused on request handling.
 * @module @berberine/mcp/interact-guide
 */

/** turn_delivery.tool: the time limit of `widget_await` with no `timeoutMs`, below the 60 s tool limit of Codex. */
export const AWAIT_DEFAULT_MS = 25_000

/** turn_delivery.tool: the largest `timeoutMs` of `widget_await`. */
export const AWAIT_MAX_MS = 45_000

/**
 * Server `instructions` sent at MCP `initialize` (`modes.instructions`). Clients read this once on connect, so it
 * holds only timeless protocol guidance and no mutable mode or settings state.
 */
export const SERVER_INSTRUCTIONS = 'Call berberine_modes first, then widget_guide for the mode you use. Listening to a widget is a loop: call widget_await, and on each timeout call it again at once with the returned cursor as since, until the task is done or the user tells you to stop. Do not poll or set external timers. A small helper agent can run the loop and bring you only real changes.'

/** Tool description of `widget_await` (`turn_delivery.tool`). */
export const AWAIT_DESCRIPTION = `Wait for a change after a cursor from widget_list, widget_changes, or an earlier widget_await. Holds the call until a matching change arrives or timeoutMs elapses (default ${String(AWAIT_DEFAULT_MS)}, at most ${String(AWAIT_MAX_MS)}). Listening is a loop: call widget_await in a loop, and on each timeout call it again at once with since set to the returned cursor. A timeout is normal (it keeps each call under client timeouts). Keep the loop until the task is done or the user tells you to stop: while no call is held, nobody acts on what the user does in the widget. Do not poll or set external timers. If you can run a small, cheaper helper agent in the background, give it the loop: it returns to you only a changed result and its cursor. To wait for one action, set kinds to ["call"] and actions to its name, then read outcome of the call change. With excludeSelf true, your own changes do not match. Each slug of slugs must name a live widget at the start of the call, else the call gives unknown-widget; to wait for a widget that registers later, pass no slugs and set kinds to ["added"]. Gives status changed (with each match and cursor), timeout (with cursor and nextStep), or reset (with cursor and nextStep).`

/** Next step returned by `widget_await` on `timeout` so agents chain the returned cursor without external timers. */
export const AWAIT_TIMEOUT_NEXT_STEP = 'No matching change arrived before timeoutMs. This is normal. Call widget_await again now with since set to this cursor. Stop only when the task is done or the user tells you to stop: while no call is held, nobody acts on what the user does in the widget.'

/** listen_loop.hints: what an agent does when a widget takes input from the user. It goes in the answers of install, reload, and describe. */
export const LISTEN_HINT = 'If the widget takes input from the user, such as typed text or a press, tell the user in plain words that you are starting to watch it for them, and to say if that is a problem. Then start the widget_await loop, in a small, cheap helper agent if you can. Never name widget_await to the user.'

/** listen_loop.hints: when to draw in a Slot, or to add one. */
export const SLOT_HINT = 'If you must answer through the widget with controls or elements that it does not have, draw them in its Slot. A widget with no Slot may need one: add it with the mode create.'

/** listen_loop.hints: the hint of widget_describe, for a widget with a Slot or with none. */
export function useHint(hasSlot: boolean): string {
  const slot = hasSlot
    ? 'This widget has a Slot: when you must answer through it with controls or elements that it does not have, draw them there.'
    : 'This widget has no Slot. If you must answer through it with controls or elements that it does not have, it may need one: add it with the mode create.'
  return `${slot} ${LISTEN_HINT}`
}

/** Next step returned by `widget_await` on `reset` so agents refresh state before waiting again. */
export const AWAIT_RESET_NEXT_STEP = 'The change log reset or this cursor is too old. Call widget_list and widget_describe to re-read current state, then call widget_await from the new cursor.'

/** The guide of the mode `interact` (`modes.guide`): the rules that the server instructions held before the modes. */
export const INTERACT_GUIDE = `# Using widgets

1. Call widget_list. It gives the live widgets and a cursor for widget_changes.
2. Call widget_describe with a slug before you call an action of that widget. It gives the actions, their args JSON Schema, and the state.
3. Call widget_call to run one action. Pass a new requestId on each mutation. After a timeout, retry with the same requestId.
4. Call widget_changes with the last cursor, from widget_list or from the last widget_changes, to see what changed. Each change names who made it in \`by\`. A change of kind \`call\` means that a mutation call ended: \`outcome\` is \`ok\` or the error code of the call, and \`rev\` is the state revision at its end.
5. A tool error gives code, message, and nextStep. Do what nextStep says.
6. widget_describe gives \`source\` for a widget that widget_install installed: the folder of its files. To change that widget, use the mode create.
7. To read or change the window of a widget, use the mode window.
8. Call widget_screenshot with a slug to see the page of its window as a PNG image, without the bar of the window. A minimised window gives its image too. When the user asks to see or open a minimised widget, call window_set with minimised false.

## Waiting for a change

widget_await holds the call until a change after the cursor matches, or until timeoutMs (default ${String(AWAIT_DEFAULT_MS)}, at most ${String(AWAIT_MAX_MS)}). Filter with slugs, kinds (added, removed, state, program, call), and actions. It gives status changed with each match, timeout, or reset, and a cursor.

1. Get a cursor from widget_list or widget_changes.
2. Read the widget with widget_describe. If its state already satisfies your task, act now.
3. Call widget_await from the cursor.
4. On changed, read the widget again and act. Keep the new cursor.
5. On timeout, call widget_await again at once with since set to the cursor of the result. A timeout is normal. See Keep listening.
6. On reset, call widget_list and read the widget again. Then wait from the new cursor.

- Get the cursor before you read the widget. A change between the two steps is then in the next wait.
- To wait for one action, set kinds to ["call"] and actions to the name of the action. Then read outcome. With ok, read the widget. With an error code, wait again.
- To get no result for a failed call, set kinds to ["state"] with the same actions. This filter does not match a call that stores nothing.
- If you write and then wait on the same widget, set excludeSelf. Without it, you get your own write.
- Each slug of slugs must name a live widget at the start of the call. Another slug gives unknown-widget. To wait for a widget that registers later, pass no slugs and set kinds to ["added"].
- removed does not mean that the widget is gone: a reload gives removed and then added. Call widget_list before you end a workflow.
- A wait from an old cursor can give the same change again. Before you write back, check your own condition, such as the expected turn.

## Keep listening

Listening is a loop, not one call. While no widget_await call is held, nobody acts on what the user does in the widget.

- On timeout, call widget_await again at once. Do not sleep, poll, or set timers.
- Keep the loop until the task is done or the user tells you to stop. Then tell the user that you stopped.
- The user does not know that widget_await exists. Do not build a widget that waits on you, and then end your turn.
- Tell the user before you keep listening. When a widget takes input from the user, tell the user in plain words that you are starting to watch it for them, and to say if that is a problem. Then start the loop. Never name widget_await to the user.
- The user gives input any way the widget offers, such as its controls, its Slot, or typed text, and you get the change. When your answer must be made on the fly, draw it in the widget's Slot; what you draw there is open.
- Each round costs a turn of your model. If your client can run a sub-agent in the background, give the loop to a small, cheaper model: it calls widget_await until a change matches, then gives you that change and the cursor. Act, then start it again from that cursor.
`
