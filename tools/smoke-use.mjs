import { writtenLines } from './written-lines.mjs'

const INPUTS = [
  { type: 'mouseMove', x: 20, y: 20 },
  { type: 'mouseDown', x: 20, y: 20, button: 'left', clickCount: 1 },
  { type: 'mouseUp', x: 20, y: 20, button: 'left', clickCount: 1 },
  { type: 'mouseWheel', x: 20, y: 20, deltaX: 0, deltaY: -20 },
  { type: 'keyDown', keyCode: 'Q' },
  { type: 'keyUp', keyCode: 'Q' },
]

const send = (inputs) => `function () {
  const page = this.windows.get('sample').page.webContents
  for (const input of ${JSON.stringify(inputs)}) page.sendInputEvent(input)
  return true
}`

export async function checkUse({ deadline, home, mcpTool, withWidgetWindows, pollUntil, note }) {
  const { lines } = writtenLines(home, 'events')
  const of = (event) => { try { return lines().filter((line) => line.event === event && line.widget === 'sample') } catch { return [] } }
  const count = (event, wanted) => pollUntil(async () => of(event).length, (found) => found >= wanted, Math.min(deadline, Date.now() + 15_000), 100)
  await count('shown', 1)
  if (of('shown').length !== 1) return `use: the start gave ${String(of('shown').length)} shown lines of sample, not 1`

  const secondsLeft = 60 - new Date().getSeconds()
  if (secondsLeft < 10) await new Promise((resolve) => { setTimeout(resolve, secondsLeft * 1000 + 500) })
  await withWidgetWindows(deadline, send(INPUTS.slice(0, 1)))
  await new Promise((resolve) => { setTimeout(resolve, 500) })
  if (of('used').length !== 0) return 'use: a move of the mouse gave a used line'
  for (let i = 0; i < 3; i += 1) await withWidgetWindows(deadline, send(INPUTS))
  await count('used', 1)
  await new Promise((resolve) => { setTimeout(resolve, 500) })
  const used = of('used')
  note(`use: ${JSON.stringify(used)}`)
  if (used.length !== 1 || used[0].by !== 'user') return `use: clicks, a scroll, and keys in one minute gave ${JSON.stringify(used)}, not one line of the user`

  const tool = await mcpTool(deadline)
  for (const minimised of [true, false]) {
    const answer = await tool('window_set', { slug: 'sample', minimised })
    if (answer.isError) return `use: window_set gave ${JSON.stringify(answer.body)}`
    await new Promise((resolve) => { setTimeout(resolve, 1_000) })
  }
  await count('shown', 2)
  const shown = of('shown')
  note(`use: ${JSON.stringify(shown)}`)
  if (shown.length !== 2 || shown.some((line) => line.by !== 'app')) return `use: after Minimise and Open, the shown lines are ${JSON.stringify(shown)}, not two of the app`
  return undefined
}
