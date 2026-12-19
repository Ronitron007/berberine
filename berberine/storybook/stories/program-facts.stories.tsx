import { Renderer } from '@openuidev/react-lang'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor } from 'storybook/test'
import { widgetLibrary } from '@berberine/shell/library'

// The entries of the facts and content parts (`kit_in_programs.entries.facts`), each drawn from an OpenUI program with the
// library of the shared page, as an agent writes it. A program error goes to the console, so the check of the Storybook
// fails on it.

interface ProgramProps {
  /** The OpenUI program. */
  text: string
}

/** Draws one program with the library of the shared page. */
function Program({ text }: ProgramProps) {
  return (
    <Renderer.Root response={text} library={widgetLibrary} onError={(errors) => { for (const error of errors) console.error(`program error: ${error.message}`) }}>
      <Renderer.Content />
    </Renderer.Root>
  )
}

export default { title: 'Programs/Facts', component: Program } satisfies Meta<typeof Program>
type Story = StoryObj<typeof Program>

const MINUTE = 60_000
/** The svg of each Icon of the story, when the chunk of the icon data is there. */
const icons = (count: number) => waitFor(() => {
  const found = document.querySelectorAll('#storybook-root svg[data-brne=icon]')
  expect(found).toHaveLength(count)
  return [...found]
})

export const Text: Story = { args: { text: `root = Card([Text("Release notes", "lg", 2), Text("The build of the release runs on the Mac."), Text("Last change by Ada", "xs", null, true)])` } }

export const Icon: Story = {
  args: { text: 'root = Card([Row([Icon("bell", "Alerts"), Icon("trash-2"), Icon("calendar"), Icon("bot")]), Text("Four Lucide icons by name")])' },
  play: async () => {
    const [bell] = await icons(4)
    await expect(bell).toHaveAttribute('aria-label', 'Alerts')
  },
}

export const Avatar: Story = { args: { text: 'root = Card([Row([Avatar("Ada Lovelace", null, null, null, "sm"), Avatar("Grace Hopper"), Avatar("Model", null, "bot", null, "lg")])])' } }

export const StatusDot: Story = { args: { text: 'root = Card([StatusDot("Running", "success", true), StatusDot("Waits for you", "warning"), StatusDot("Failed", "destructive"), StatusDot("Idle"), Row([Text("Only the dot"), StatusDot("Draft", "info", null, true)])])' } }

export const StatusLine: Story = { args: { text: 'root = Card([Text("Notes", "base", 2), Text("Each note saves itself."), StatusLine("Saved")])' } }

export const TimeText: Story = {
  render: () => {
    const now = Date.now()
    return <Program text={`root = Card([KeyValue([{label: "Edited", value: TimeText(${String(now - 5 * MINUTE)})}, {label: "Meeting", value: TimeText(${String(now + 90 * MINUTE)}, "clock")}, {label: "Tea", value: TimeText(${String(now + 4 * MINUTE)}, "countdown")}])])`} />
  },
}

export const KeyValue: Story = {
  render: () => <Program text={`root = Card([KeyValue([{label: "State", value: Badge("Ready", "success")}, {label: "Owner", value: "Ada Lovelace"}, {label: "Runs", value: 12}, {label: "Edited", value: TimeText(${String(Date.now() - 3 * MINUTE)})}, {label: "Left out", value: null}])])`} />,
}

/** Rows from @Each. A press on a row runs the action of that row, and the row shows as the open one. */
export const ListRow: Story = {
  args: { text: `root = Card([List(@Each(rows, "r", ListRow(r.title, r.note, Action([@Set($open, r.title)]), Badge(r.count, "secondary"), Icon(r.icon), $open == r.title))), StatusLine("Open: " + $open)])
$open = "Inbox"
rows = [{title: "Inbox", note: "3 new", count: "3", icon: "inbox"}, {title: "Sent", note: "Last one today", count: "12", icon: "send"}, {title: "Archive", note: "Older than a month", count: "240", icon: "archive"}]` },
  play: async ({ canvas }) => {
    await icons(3)
    await userEvent.click(canvas.getByRole('button', { name: /^Sent/u }))
    await expect(canvas.getByRole('status')).toHaveTextContent('Open: Sent')
    await expect(canvas.getByRole('button', { name: /^Sent/u })).toHaveAttribute('aria-current', 'true')
  },
}

export const Message: Story = {
  render: () => {
    const now = Date.now()
    return <Program text={`root = Card([Message("Ada Lovelace", "Can you check the build?", ${String(now - 12 * MINUTE)}, [Button("Reply", null, "ghost")]), Message("Model", "The build passed.\\nThe release is ready.", ${String(now - 2 * MINUTE)}, null, {author: "Ada Lovelace", text: "Can you check the build?"}, {icon: "bot"})])`} />
  },
}

export const ClampedText: Story = { args: { text: 'root = Card([ClampedText("The build of the release runs on the Mac of the operator. It signs the app, puts the image in the store, and writes the notes of the release. A person can read each step in the log.", 2)])' } }

export const Skeleton: Story = { args: { text: 'root = Card([Skeleton("Loading the board", ["mark", "line", "line", "box"]), Skeleton("Loading the notes")])' } }

/** The new arguments of the old entries: Stat, Empty, Badge, and a Node in a cell of a Table. */
export const OldEntriesGrow: Story = { args: { text: 'root = Card([Row([Stat("Weight", 72, "since May", "kg", "-2", "success"), Stat("Steps", "8,412", null, null, "+12%", null, "lg")]), Row([Badge("Info", "info"), Badge("Merged", "success"), Badge("Waits", "warning")]), Table([Col("Name"), Col("State")], [["Ada", Badge("Ready", "success")], ["Grace", Badge("Away", "secondary")]]), Empty("No notes", "Write the first one.", "notebook", Button("New note"))])' } }
