import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const SKIN = JSON.parse(readFileSync(new URL('../berberine/shell/src/skin/default.json', import.meta.url), 'utf8'))
const READ = `JSON.stringify({
  ready: document.readyState,
  marks: Object.fromEntries([...document.documentElement.attributes].filter(({ name }) => name.startsWith('data-skin-')).map(({ name, value }) => [name, value])),
  sheets: [...document.styleSheets].filter(({ href }) => href !== null).map(({ href, cssRules }) => [new URL(href).pathname, cssRules.length]),
})`

function faultOf(seen, old) {
  if (seen?.ready !== 'complete') return 'the page did not load'
  const marks = [...SKIN.marks, ...(old ? [SKIN.oldPage.mark] : [])]
  if (Object.keys(seen.marks).length !== marks.length || marks.some((mark) => seen.marks[mark] !== SKIN.name)) return `the marks are not ${marks.join(', ')}`
  const sheets = [SKIN.sheet, ...(old ? [SKIN.oldPage.sheet] : [])]
  const loaded = seen.sheets.slice(0, sheets.length)
  return sheets.every((sheet, index) => loaded[index]?.[0] === sheet && loaded[index][1] > 0) ? undefined : `the first sheets are not ${sheets.join(', ')}`
}

export async function checkSkinDoor({ slug, page, socket, evaluate, cdpSession, cdpCall, soon, note }) {
  const wears = async (label, old) => {
    const until = soon()
    let seen
    do {
      seen = JSON.parse(String(await evaluate(await socket(), READ, until).catch(() => 'null')))
      if (faultOf(seen, old) === undefined) break
      await delay(200)
    } while (Date.now() < until)
    note(`skin door ${label}=${JSON.stringify(seen)}`)
    const fault = faultOf(seen, old)
    return fault === undefined ? undefined : `skin door: ${label}: ${fault}: ${JSON.stringify(seen)}`
  }
  const reload = async () => {
    const session = await cdpSession(await socket(), soon())
    try {
      await cdpCall(session, 'Page.reload', { ignoreCache: true })
    } finally {
      session.close()
    }
  }
  const sheets = readdirSync(page, { recursive: true }).filter((name) => name.endsWith('.css')).map((name) => join(page, name)).map((path) => ({ path, text: readFileSync(path, 'utf8') }))
  const failed = await wears('a page of today', false)
  if (failed !== undefined) return failed
  for (const { path, text } of sheets) writeFileSync(path, text.replaceAll(SKIN.oldPage.lacks, 'brne-before'))
  try {
    await reload()
    const older = await wears(`the same page of ${slug} with no word of the skins`, true)
    if (older !== undefined) return older
  } finally {
    for (const { path, text } of sheets) writeFileSync(path, text)
  }
  await reload()
  return wears('the page as it was', false)
}
