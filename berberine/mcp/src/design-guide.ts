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

## Input from the user

- The user gives input any way the widget offers: buttons, a Slot, or typed text in a Composer. Keep widget_await running, so you see it.
- Put your answer in the controls or the Slot by default. When it must be text, show it in a box that appears for the moment and then goes away. Do not keep a growing chat history.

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

/** The rules for a widget with a composable slot (`composable_slot`, section 3.4). At most 4,000 characters. */
const SLOT_RULES = `
## A Slot: controls that an agent draws at run time

Imagine several likely tasks, loaded items and follow-up requests. For each, sketch the smallest useful set of controls. Which controls stay? Which change together?

Group tasks that use the same controls, even if the data differs. Keep one layout or a few predictable modes fixed. Use a Slot when the remaining combinations would bury the next action or require a custom panel for each case.

For example, a console can keep a common controller and swap game-specific inputs. A planner can offer different ways to resolve each scheduling conflict.

Keep the main view, navigation and primary action usable with an empty or broken Slot. Place one Slot near what it changes. Declare each adjustable value as a port with a label, start value, range, unit and hint as applicable.

In src/index.ts use ctx.slot directly:
  initialState: ctx.slot.start(PORTS),
  actions: [...ctx.slot.actions(PORTS, ABOUT), ...yourActions],
Use Port[] from berberine:widget. ABOUT describes the widget. Inside a handler, ctx.slot.check(text) validates without writing.

In the page, library.tsx shows the view only when isSlotData(s) is true, where s is the answer of get:
  import { isCommitted, isSlotData, KnobView, PortsContext, SlotFrame, usePort, useSlotPorts, useValues } from '@berberine/shell/slot'
  import { useCall } from '@berberine/widget-kit'
  const ports = useSlotPorts(s)
  <PortsContext.Provider value={ports}>
    <MainView />
    <SlotFrame data={s} id="main" hint="Ask to compare options" />
  </PortsContext.Provider>
- Keep the main view mounted. Use the shared Slot code. Read values with usePort(id) or useValues(). Use KnobView for fixed knobs.
- Call useCall() in the component. Let show display feedback by Reset.
  const call = useCall()
  async function reset() {
    const r = await call('reset', {})
    if (!r.ok) show(r.message)
    else if (isCommitted(r.result)) ports.sync(r.result)
    else show("Unexpected reset result")
  }
- set and reset return all values and valuesRev. ports.measure(readings) saves after 400 ms of quiet. Unmount cancels pending work. Saved readings return on remount.

When you draw in the Slot:
1. Call the action guide for the ports and the controls.
2. Call draw with a name of 1 to 40 characters that says the result, such as "Compare options", and a screen of one to four controls with a root statement.
3. Call look. validated reports the host check. shown means the page acknowledged this revision (seen.rev === rev). It says nothing about current visibility. Check errors.
4. Send edit({change, rev}) with changed statements and the rev from look. For a stale rev, look again and review the new drawing before editing. Correct an invalid program. For slot-catalog-unavailable, restore the shell catalog and restart the host before retrying.

Use open to recall one of 6 drawings. Query requires a query action and Mutation requires a mutation. Saved drawings are checked against current actions. In repair mode, correct the drawing or restore the matching action.

| The user wants | Draw |
|---|---|
| One quality in plain words, such as "warmer" | Macro: one knob that moves several ports, the best part |
| Ideas to try | Two to four Look buttons, side by side |
| To see or hear the difference | Compare: hold it for the state before the drawing |
| One exact value | Knob or Fader, with a small range |
| Two values together | Pad, with names on its edges |
| On and off, or one of a few options | OnOff or Choice |
| A pattern of steps | Roll |
| A target to reach | Goal, only when the widget has readings |

- Label a control by its effect, "Dirt", and not by its port, "bassDrive".
- Put Compare in each drawing that changes how something looks or sounds.
- Do not draw a control for each port. A wall of knobs is the problem that the Slot solves.

Check empty, broken and four-control layouts at 320 px. Redraw without restarting the page.
`

/** The field `design` of `widget_guide`. */
export const DESIGN_GUIDE = WIDGET_RULES + SLOT_RULES
