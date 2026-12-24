const WHAT = {
  'fast.existing': ['Fast?', 'ask to screen, widget exists', 'time'],
  'fast.new': ['Fast?', 'ask to screen, new widget', 'time'],
  'right.asks': ['Right?', 'asks that changed a new widget, first day', 'number'],
  'right.hour': ['Right?', 'installs of a new widget, first hour', 'number'],
  'right.own_changes': ['Right?', 'of these, by the agent with no new ask', 'number'],
  'right.closed_soon': ['Right?', 'agent opened, user closed in 60 s', 'share'],
  'right.header': ['Right?', 'window clicks, user and agent', 'kinds'],
  'sticks.made': ['Sticks?', 'new widgets', 'total'],
  'sticks.weeks': ['Sticks?', 'widgets changed in 2 weeks or more', 'share'],
  'sticks.again': ['Sticks?', 'used again after 7 days', 'share'],
}
const NEEDS_EVENTS = new Set(['right.closed_soon', 'right.header', 'sticks.again'])
const COLUMNS = [46, 24, 24]

const day = (at) => new Date(at).toLocaleDateString('en-CA')
const time = (ms) => ms < 90_000 ? `${String(Math.round(ms / 1000))} s` : `${(ms / 60_000).toFixed(1)} min`
const round = (value) => Number.isInteger(value) ? String(value) : value.toFixed(1)

function valueText(name, number) {
  const kind = WHAT[name][2]
  if (kind === 'total') return String(number.value)
  if (number.count === 0) return '-'
  if (kind === 'time') return `${time(number.value)} (most ${time(number.highest)}, n=${String(number.count)})`
  if (kind === 'number') return `${round(number.value)} (most ${String(number.highest)}, n=${String(number.count)})`
  if (kind === 'share') return `${String(Math.round(number.value * 100))}% of ${String(number.count)}`
  return `user ${String(sum(number.kinds, 'user'))}, agent ${String(sum(number.kinds, 'agent'))}`
}

const sum = (kinds, who) => Object.values(kinds).reduce((total, kind) => total + kind[who], 0)
const row = (...cells) => cells.map((cell, at) => cell.padEnd(COLUMNS[at] ?? 0)).join('  ').trimEnd()

function sections(names, rowOf) {
  let last
  return names.flatMap((name) => {
    const [group, label] = WHAT[name]
    const head = group === last ? [] : ['', group]
    last = group
    return [...head, rowOf(name, `  ${label}`)]
  })
}

function readText({ reading, leftOut, from, eventsFrom }) {
  return [
    `Read ${String(reading.chats)} Claude Code chats with ${String(reading.calls)} berberine calls, from ${day(from)}.`,
    ...(reading.chatsWithNoAsk > 0 ? [`${String(reading.chatsWithNoAsk)} of these chats have no ask that a person typed.`] : []),
    ...(reading.unreadable > 0 || reading.failed > 0 ? [`Not read: ${String(reading.unreadable)} lines and ${String(reading.failed)} files.`] : []),
    ...(leftOut > 0 ? [`Left out: ${String(leftOut)} built-in or test widgets.`] : []),
    eventsFrom === null ? 'berberine has no recorded events yet, so window clicks and use are not known.' : `berberine records events since ${day(eventsFrom)}. Earlier numbers come from chat logs and installs.`,
  ]
}

export function reportText(report) {
  const { numbers, weeks } = report
  const made = weeks.map((week) => String(week.numbers['sticks.made'].value)).join(' ')
  return [
    ...readText(report),
    ...sections(Object.keys(WHAT), (name, label) => row(label, report.eventsFrom === null && NEEDS_EVENTS.has(name) ? 'no events yet' : valueText(name, numbers[name]))),
    '',
    `New widgets in each of the last ${String(weeks.length)} weeks: ${made}`,
    'Not measured: if the user got what they wanted, asks in other apps, and widgets that the user only looks at.',
  ].join('\n')
}

export function compareText({ compared, ...report }) {
  const { at, days, versions, numbers } = compared
  const byName = new Map(numbers.map((number) => [number.name, number]))
  return [
    ...readText(report),
    '',
    `Split at ${new Date(at).toLocaleString('en-CA')}, ${days.toFixed(1)} days on each side.`,
    `Versions that started in this time: ${versions.map(({ version }) => version).join(', ') || 'not recorded'}. The report cannot tell their effects apart.`,
    row('', 'before', 'after'),
    ...sections(Object.keys(WHAT), (name, label) => {
      const { before, after, direction } = byName.get(name)
      return row(label, valueText(name, before), valueText(name, after), direction ?? '')
    }),
  ].join('\n')
}
