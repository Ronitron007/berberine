#!/usr/bin/env node
import { readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { loadChats } from './chats.mjs'
import { compare, splitTime } from './compare.mjs'
import { loadFacts } from './facts.mjs'
import { installsReport, ownInstall, readRows } from './installs.mjs'
import { lastWeeks, numbersOf, prepare } from './numbers.mjs'
import { compareText, installsText, reportText } from './text.mjs'

const WEEKS = 8
const SEED_FOLDER = fileURLToPath(new URL('../../berberine/mcp/widget/seed/', import.meta.url))

const builtInWidgets = () => new Set(['main', 'sample', ...readdirSync(SEED_FOLDER)])

export async function makeReport({ home, chatsRoot, split, now = Date.now(), builtIn = builtInWidgets() }) {
  const data = join(home, 'berberine')
  const { chats, unreadable, failed } = await loadChats(chatsRoot, join(data, 'metrics', 'chats.json'))
  const { facts, eventsFrom, from, unreadable: badFacts } = await loadFacts({ eventsFolder: join(data, 'events'), kitFile: join(data, 'kit-matching-metrics.jsonl'), chats })
  const prepared = prepare({ facts, eventsFrom, chats, now, builtIn })
  return {
    madeAt: now,
    from: Number.isFinite(from) ? from : now,
    eventsFrom: Number.isFinite(eventsFrom) ? eventsFrom : null,
    leftOut: prepared.leftOut,
    reading: {
      chats: chats.length,
      calls: chats.reduce((sum, { calls }) => sum + calls.length, 0),
      chatsWithNoAsk: chats.filter(({ asks }) => asks.length === 0).length,
      unreadable: unreadable + badFacts,
      failed,
    },
    numbers: numbersOf(prepared, -Infinity, Infinity),
    weeks: lastWeeks(now, WEEKS).map((week) => ({ ...week, numbers: numbersOf(prepared, week.from, week.to) })),
    ...(split === undefined ? {} : { compared: compare(prepared, facts, { at: splitTime(split, facts), from }) }),
  }
}

async function main() {
  const { values } = parseArgs({ options: { json: { type: 'boolean', default: false }, split: { type: 'string' }, all: { type: 'boolean', default: false }, 'with-me': { type: 'boolean', default: false }, install: { type: 'string' }, home: { type: 'string' }, chats: { type: 'string' } } })
  const home = resolve(values.home ?? process.env.BERBERINE_HOME ?? process.env.DSH_HOME ?? join(homedir(), '.berberine'))
  if (values.install === '') throw new Error('--install needs the start of an ID')
  if (values.all || values.install !== undefined) {
    if (values.split !== undefined) throw new Error('--split works for this computer only, not with --all or --install')
    const all = installsReport({ rows: await readRows(), own: await ownInstall(join(home, 'berberine', 'usage.json')), withMe: values['with-me'], only: values.install, builtIn: builtInWidgets() })
    console.log(values.json ? JSON.stringify(all) : installsText(all))
    return
  }
  const report = await makeReport({
    home,
    chatsRoot: resolve(values.chats ?? join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'projects')),
    split: values.split,
  })
  const text = report.compared === undefined ? reportText : compareText
  console.log(values.json ? JSON.stringify(report) : text(report))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`metrics: ${error.message}`)
    process.exitCode = 1
  })
}
