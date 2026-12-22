/**
 * The design rules of a widget (`agent_library.guide.design`): the field `design` of `widget_guide` with the mode
 * `create`. It comes from the skill `berberine-widget-ui` and the design language note of the operator, for an agent
 * that has no skill, no repository, and maybe no second model. It names no argument of the kit matching, so both versions of
 * `kit_matching` give the same text.
 * @module @berberine/mcp/design-guide
 */

/** The rules for every widget. At most 5,000 characters. */
const WIDGET_RULES = `# Designing a widget

A good widget shows what matters now in two seconds, and the user likes to open it. Check these rules on screenshots before you say that the widget is ready.

## First, the concept

A plain tool, such as a form, a review queue, a table, or settings, needs no scene. A picture in front of that work makes it worse, so go to Layout. For a piece of the user's day, such as a habit, a plan, time, or progress, do this first:

1. Write one sentence: "They look at it to ..., and then they ...". Start from what the user said about their life. Leave out what put them off before.
2. Name three real objects, far apart, whose pieces can be values. Two that look like cards in a grid are one idea. The first is often the icon of the subject, which each app draws, so look further: a place, a journey, a thing that grows. Choose the one whose pieces say the most. Examples: books to read are a shelf, where the width of a spine is the length of the book, and a ribbon hangs where you stopped. A trip is a railway line, where the space between two stops is the time between them, and the train is now.
3. Draw it large, as the widget itself, in few flat shapes and in the colours of the real thing. It is not a small picture beside a normal layout. A ring, a bar, or a tile of numbers fits any app: look again.
4. When you can take a piece away and lose no fact, leave it out. Cover the words: a stranger must still guess the subject.
5. Make one thing loud: what to do now. What comes next is one quiet line each. Fold the rest behind a few plain words.
6. Let the user act on the object: drag it, pull it, or press it. A key does the same, and the way back is as easy. One short line at the object tells how. Plain buttons are for the answer to a question.
7. Never draw what the user did not do: no streak, no missed day, no overdue pile, no row of empty places. What they did stays and looks good, and any amount counts.
8. While the user does the thing, hide all but the one thing. When they move, one line tells how to end it.
9. The scene is the user's and stays the same. You are a guest with one place, the Slot. Do not put back what the user removed.

## Layout

- Action first, history below. The current decision, or the loud thing, is in view with no scroll.
- In a queue, group the items: Needs you, Working, and Done. Done starts closed. When no item waits, show a calm "Nothing needs you".
- A tool has one primary button, clear by its fill and its place. When it is off, say why beside it.
- After an action, one line says what happened. Show an error beside the control that failed. Add no "are you sure?" for a step that the user can undo.
- Put ids and paths in a closed "Details". Never hide a fact that the decision depends on, such as a risk.
- Below 768 px, show the list or the detail, with a Back button. Nothing is wider than the window at 320 px.

## Words

- Use plain words, and talk to the user, not about the system: "Approve the plan". Name a choice by its result: "Keep the edit".
- Say the real name, date, and minutes. Do not cheer or scold.
- Keep the draft of a form under the id of its item.

## Input from the user

The user answers with buttons, a Slot, or typed text in a Composer. Keep widget_await running, so you see it. Draw an answer made on the fly in a Slot.

## Type, colour, and surface

- The window already draws a card and shows the title. Add no second Card or title.
- 18 px for a heading, 14 px for text, 12 px for quiet text. Only the loud thing is far larger. Use tabular-nums for counts. Text is at most 72ch wide.
- Keep the weight, focus ring, and press effect of a ready component.
- Text, controls, and surfaces use only the skin tokens, so both skins work. The drawn object is the one exception: give it real colours as CSS variables, with a second value for each in @media (prefers-color-scheme: dark).
- Each colour has one meaning: primary or warning is your move, destructive is broken, success is done. Waiting is not red.
- Show the selected row with a tinted fill and a bar at its left. Connect each label to its input with htmlFor and id.

## Look at it, then score it

Use test data: widget_call sets a state, and widget_screenshot gives the image. When the widget holds data of the user, install a copy with another slug, and remove it at the end. Look at loading and long text, and then score these five states, with an image before and after each action:

1. Empty, or nothing waits.
2. The main action.
3. A choice between two results.
4. A failure.
5. Ten items, or a full day.

A model of another family sees only the images. It gives 1 point for each answer it can read: What matters now? What do I do? What happened after? Fix the lowest score, install again, and score again until each point is there (15 of 15). Leave out a state that the widget does not have, and lower the total by 3. When you cannot reach another model, answer yourself, and tell the user that no other model checked the widget.
`

/** The rules for a widget with a composable slot (`composable_slot`, section 3.4). At most 4,000 characters. */
const SLOT_RULES = `
## A Slot: a program you draw at run time

When the widget must show something made on the fly, put a program in a Slot. You change it with draw and edit, and the widget is never installed again.

What goes in it is open, and yours to find. It might be a knob for the one quality the user cares about now, a compare of two versions, a list or chart of what you just found, an answer for this moment, or, once the catalog has them, message bubbles. Try a drawing, read what draw answers, change it. Keep what helps the user's next step.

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
2. Call draw with a name of 1 to 40 characters that says the result, and a program with a root statement.
3. draw and edit answer when the page has drawn the new rev (seen.rev === rev): shown true, with the errors that the page found. A minimised window answers at once with shown false. After 5 s, shown is false: not shown yet.
4. Send edit({change, rev}) with changed statements and the rev of your last draw or edit. For a stale rev, call get and review the new drawing before editing. Correct an invalid program. For slot-catalog-unavailable, restore the shell catalog and restart the host before retrying.

Use open to recall one of 6 drawings. Query requires a query action and Mutation requires a mutation. Saved drawings are checked against current actions. In repair mode, correct the drawing or restore the matching action.

Check empty, broken and busy drawings at 320 px. Redraw without restarting the page.
`

/** The field `design` of `widget_guide`. */
export const DESIGN_GUIDE = WIDGET_RULES + SLOT_RULES
