/**
 * The design rules of a widget (`agent_library.guide.design`): the field `design` of `widget_guide` with the mode
 * `create` or `library`. It comes from the skill `berberine-widget-ui` of the operator, for an agent that has no skill,
 * no repository, and maybe no second model. It names no argument of the kit matching, so both versions of
 * `kit_matching` give the same text.
 * @module @berberine/mcp/design-guide
 */

/** The rules for every widget. At most 5,000 characters. */
const WIDGET_RULES = `# Designing a widget

A good widget answers "what needs me right now?" in two seconds. Read these rules before you write the layout, and check them on screenshots before you tell the user that the widget is ready.

## Before the code

1. Write one line for what the user decides or reads first. That block goes at the top.
2. Remove each block, label, and button that does not help it.
3. Write the final words of each button, status, and error.
4. If you can ask a model of another family, show it the plan of the layout and fix what it finds.

## Layout

- Action first, history below. The current decision is at the top, in view with no scroll. Progress and history go below it.
- With many items, group them: Needs you, Working, and Done. Done starts closed. Open the one item that waits. When no item waits, show a calm "Nothing needs you".
- Make one primary button clear by its fill, its contrast, and its place. In a narrow window, keep it in view at the bottom. When it is off, say why beside it, for example "Pick an answer first".
- Name a choice by its result, for example "Keep the edit" and "Cancel the edit". Who suggested it is quiet text.
- After a press, show one line that says what happened, for example "Approved. The build starts now." Do not add a dialog that only asks "are you sure?" for a step that the user can undo.
- Show an error beside the button that failed, not at the top of the page.
- Put paths, ids, and other details in a closed "Details". Never hide a fact that the decision depends on, such as a risk, a conflict, or what the user asked for. Show a label only when it is not the usual value.

## Words

- Use plain, active words, not the names of states in the code: "Approve the plan", "Must fix", "Changed since review".
- Show no text that the user can do nothing with, such as a raw file path. Give a button that does the step.
- Keep the draft of a form under the id of its item. Then a draft never goes to another item.

## Type, colour, and surface

- The window already draws a card and shows the title. Do not put the whole page in a second Card, and do not repeat the title.
- Sizes: 18 px for the heading of an item, 14 px for text, 12 px for quiet text. Use tabular-nums for counts.
- Keep the weight, size, focus ring, and press effect of a ready component. Do not add your own font or press scale.
- Text is at most 72ch wide, also in a wide window. Lines that divide have the same width.
- Each colour has one meaning. Use the skin tokens:

| Meaning | Token |
|---|---|
| Your move: the user must act | primary, or warning |
| Broken: a failure, or a fix that blocks | destructive |
| Done: checked or solved | success |

Waiting is not red. A solved item is not yellow.

- Show the selected row with a tinted fill and a clear bar at its left. A faint border is not enough.
- Connect each label to its input with htmlFor and id.
- Below 768 px, show the list or the detail, with a Back button. Do not stack a long list above the detail. Nothing is wider than the window at 320 px.

## The states to build and see

Build and look at each one: loading, an error beside its button, nothing waits, ten items with real titles, and long text. Use only the skin tokens, so the light and the dark skin both work.

## Score the screenshots

Do this before the user gets the widget. Use test data: widget_call puts the widget into a state, and widget_screenshot gives the image. When the widget already holds data of the user, install a copy with another slug, and remove the copy at the end.

Take these five states. For the ones with a press, take an image before it and one after it:

1. Nothing waits.
2. One item waits: before and after the primary action.
3. A choice between two results: before and after the pick.
4. A failure.
5. Ten items in the list: before and after the primary action.

When the widget has no such state, leave it out, and lower the total by 3.

For each state, the reviewer sees only the images and answers three questions, 1 point each:

- What waits right now?
- What button do I press?
- What happened after, or where is the result?

The reviewer is a model of another family. Your own review does not count, also not in a new chat. Fix the lowest score first, install again, take new images, and score again until each point is there (15 of 15 with all five states). Then show the widget to the user, and say what still blocks it. When you cannot reach another model, answer the questions yourself, fix what you find, and tell the user that no other model checked the widget.
`

/**
 * The rules for a widget with a composable slot (`composable_slot`, section 3.4). It was at most 4,000 characters. With
 * the built API (unit `slot.guide`) it is about 4,600, and the whole field is at most 9,200.
 */
const SLOT_RULES = `
## A Slot: controls that an agent draws at run time

A Slot is one region of a page where an agent draws and changes OpenUI controls while the widget runs, with no install. The engine stays. The controls change.

Use a Slot only when at least 3 of these 4 are true:
1. A fixed, rich engine must keep running: audio, WebGL, a simulation, or an interactive canvas.
2. There are too many values or questions to show at once.
3. The controls depend on what the user asked just now, for example "make the bass dirtier".
4. To drag and see the result at once is better than one more chat turn.

It fits a music studio, a photo grader, or a simulator. It does not fit notes, boards, to-do lists, settings, timers, or fixed dashboards: build a normal page for those.

When you build the widget:
- The engine, the main view, the navigation, and the primary action are fixed code of the page. Only the controls that depend on a request go in the Slot.
- A widget has one Slot, below or beside the engine, so the user sees a control and its effect together.
- Declare the ports first. A port is a named value that the engine reads, with a label, a range, a unit, a start value, and a hint. An agent can draw a control only for a port, so make a port for each value that is worth a change.
- An empty Slot shows one line with an example request, for example "Ask for a dirtier bass".
- The engine works when the Slot is empty or broken.

The setup in src/index.ts. The runtime gives ctx.slot, so import nothing for it:
  initialState: ctx.slot.start(PORTS),
  actions: [...ctx.slot.actions(PORTS, ABOUT), ...yourActions],
PORTS is a Port[] (the type is in berberine:widget). ABOUT tells an agent in two sentences what the widget is. ctx.slot.check(text) checks a program as draw does, with no write.

The setup in the page, where s is the answer of the query get. library.tsx shows the view only when isSlotData(s) is true:
  import { isCommitted, isSlotData, KnobView, PortsContext, SlotFrame, usePort, useSlotPorts, useValues } from '@berberine/shell/slot'
  import { useCall } from '@berberine/widget-kit'
  const ports = useSlotPorts(s)
  <PortsContext.Provider value={ports}>
    <Engine />
    <SlotFrame data={s} id="main" hint="Ask for a dirtier bass" />
  </PortsContext.Provider>
- The engine and your fixed controls read a port with usePort(id) or useValues(), or show a KnobView.
- Make the engine one time. Do not make it again when s changes: that stops the sound or the picture.
- Your own Reset runs const r = await call('reset', {}) from useCall(). When r.ok and isCommitted(r.result), pass r.result to ports.sync. Else show r.message.
- For a Goal, the engine gives its readings to ports.measure(readings).
- Do not copy the files of a Slot from another widget.

When you draw in the Slot:
1. Call the action guide of the widget. It gives the ports and the controls.
2. Call draw with one to four controls that answer the words of the user, and a root statement. Name the drawing by its result in 1 to 40 characters, for example "Dirty bass".
3. Call look. validated true means that the host took the drawing. shown true means that the window painted it. It stays false while the window is minimised, so do not wait for it. Fix each entry of errors.
4. For a small change, call edit with only the statements that change, and with the rev that look gave. A refused edit means that the drawing changed after that look: call look again. open shows an earlier drawing again.

A Slot keeps 6 drawings. Query must name a query action, and Mutation a mutation action, or the drawing shows a repair message until it is drawn again.

| The user wants | Draw |
|---|---|
| One quality in plain words, such as "warmer" | Macro: one knob that moves several ports, the best part |
| Ideas to try | Two to four Look buttons, side by side |
| To see or hear the difference | Compare: hold it to get the state before the drawing |
| One exact value | Knob or Fader, with a small, useful range |
| Two values together | Pad, with names on its edges |
| On and off, or one of a few options | OnOff or Choice |
| A pattern of steps | Roll |
| A target to reach | Goal, only when the widget has readings |

- Label a control by its effect, "Dirt", and not by its port, "bassDrive".
- Put Compare in each drawing that changes how something looks or sounds.
- Do not draw a control for each port. A wall of knobs is the problem that the Slot solves.

Also look at these states: an empty Slot, four controls at 320 px, a broken control while the engine runs, and a change of the drawing with no restart of the engine.
`

/** The field `design` of `widget_guide`. */
export const DESIGN_GUIDE = WIDGET_RULES + SLOT_RULES
