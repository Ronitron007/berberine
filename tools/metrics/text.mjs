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
const WHAT_ALL = {
  'fast.first_call': ['Fast?', 'first call of the agent to screen, new widget', 'time'],
  'fast.slow_calls': ['Fast?', 'calls over 1 s, without installs', 'share'],
  'fast.start': ['Fast?', 'start of the app to all windows', 'time'],
  ...Object.fromEntries(['right.hour', 'right.closed_soon', 'right.header'].map((name) => [name, WHAT[name]])),
  'right.failed_calls': ['Right?', 'calls that failed', 'share'],
  'right.failures': ['Right?', 'failures of the app', 'failures'],
  ...Object.fromEntries(['sticks.made', 'sticks.weeks', 'sticks.again'].map((name) => [name, WHAT[name]])),
}
const NEEDS_EVENTS = new Set(['right.closed_soon', 'right.header', 'sticks.again'])
const COLUMNS = [46, 24, 24]

const day = (at) => new Date(at).toLocaleDateString('en-CA')
const time = (ms) => ms < 90_000 ? `${String(Math.round(ms / 1000))} s` : `${(ms / 60_000).toFixed(1)} min`
const round = (value) => Number.isInteger(value) ? String(value) : value.toFixed(1)

function valueText(name, number, what = WHAT) {
  const kind = what[name][2]
  if (kind === 'total') return String(number.value)
  if (number.count === 0) return '-'
  if (kind === 'failures') return `${String(number.value)} (${String(number.byWidget)} by a widget) in ${String(number.starts)} starts, ${String(number.ended)} ended with no quit`
  if (kind === 'time') return `${time(number.value)} (most ${time(number.highest)}, n=${String(number.count)})`
  if (kind === 'number') return `${round(number.value)} (most ${String(number.highest)}, n=${String(number.count)})`
  if (kind === 'share') return `${String(Math.round(number.value * 100))}% of ${String(number.count)}`
  return `user ${String(sum(number.kinds, 'user'))}, agent ${String(sum(number.kinds, 'agent'))}`
}

const sum = (kinds, who) => Object.values(kinds).reduce((total, kind) => total + kind[who], 0)
const row = (...cells) => cells.map((cell, at) => cell.padEnd(COLUMNS[at] ?? 0)).join('  ').trimEnd()

function sections(names, rowOf, what = WHAT) {
  let last
  return names.flatMap((name) => {
    const [group, label] = what[name]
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

const OWN_INSTALL = {
  unknown: 'This computer sends nothing, so no install is left out as yours.',
  counted: 'Your own install is in these numbers.',
  'left out': 'Your own install is left out. Use --with-me to count it.',
  'sent nothing': 'Your own install sent nothing yet.',
}

const EACH_COLUMNS = [10, 12, 12, 11, 9, 9, 9, 10, 10]
const eachRow = (...cells) => cells.map((cell, at) => cell.padEnd(EACH_COLUMNS[at] ?? 0)).join('').trimEnd()

function eachText(each) {
  return [
    'Each install (add --install and the start of its ID to see one alone):',
    eachRow('ID', 'first', 'last', 'days used', 'widgets', 'calls', 'failed', 'failures', 'version', 'agents'),
    ...each.map(({ install, first, last, daysInUse, widgets, calls, failedCalls, failures, version, agents }) => eachRow(install.slice(0, 8), day(first), day(last), ...[daysInUse, widgets, calls, failedCalls, failures].map(String), version, agents.join(', '))),
    '',
  ]
}

export function installsText({ installs, lines, days, ownInstall, only, people, each, numbers, weeks }) {
  if (installs === 0) return `The server has no data of other people yet. ${OWN_INSTALL[ownInstall]}`
  const codes = Object.entries(numbers['right.failed_calls'].codes).slice(0, 5).map(([code, count]) => `${code} ${String(count)}`)
  const kinds = Object.entries(numbers['right.failures'].kinds).slice(0, 10).map(([kind, { count, versions }]) => row(`  ${kind}`, String(count), `in ${versions.join(', ')}`))
  return [
    `Read ${String(lines)} lines of ${String(installs)} installs, from the last ${String(Math.ceil(days))} days. ${only === undefined ? OWN_INSTALL[ownInstall] : `Only the install ${only}.`}`,
    ...sections(Object.keys(WHAT_ALL), (name, label) => row(label, valueText(name, numbers[name], WHAT_ALL), `${String(numbers[name].installs)} installs`), WHAT_ALL),
    '',
    ...(codes.length === 0 ? [] : [`Why calls failed: ${codes.join(', ')}`]),
    ...(kinds.length === 0 ? [] : ['What failed in the app ("app ended" is also a power loss or a Force Quit):', ...kinds, '']),
    `In use today: ${String(people.today)}. In the last 7 days: ${String(people.week)}, and ${String(people.back)} of ${String(people.before)} came back from the 7 days before.`,
    '',
    ...eachText(each),
    row('Week from', 'installs in use', 'back from the week before'),
    ...weeks.map(({ from, inUse, before, back }) => row(day(from), String(inUse), before === 0 ? '-' : `${String(back)} of ${String(before)}`)),
    'Not measured: if the user got what they wanted, the wait from the ask, and widgets that the user only looks at.',
  ].join('\n')
}
