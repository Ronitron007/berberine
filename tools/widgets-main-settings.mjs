/**
 * Parts of the settings check of tools/widgets-main.mjs, with the route and the check of that tool: a settings file
 * that does not parse, and the skin setting (skins.switch).
 */
import { readFileSync, writeFileSync } from 'node:fs'

/**
 * skins.switch: setSkin of main writes skin.mode through mcpSettings and keeps each other key. It refuses a value that is
 * not a skin mode. A CLI host has no Electron main, so the answer has applied false.
 */
export async function skinPart(settingsFile, route, check) {
  writeFileSync(settingsFile, JSON.stringify({ note: 'kept', modes: { create: true }, kit: { refuseBuilds: ['core-js'] } }))
  const none = (await route('main', 'settings')).body?.result?.skin
  check('with no key skin, the query settings gives the skin system', none?.ok === true && none.mode === 'system', JSON.stringify(none))
  for (const mode of ['dark', 'light', 'system']) {
    const set = await route('main', 'setSkin', { mode })
    const written = JSON.parse(readFileSync(settingsFile, 'utf8'))
    const read = (await route('main', 'settings')).body?.result?.skin
    check(`setSkin ${mode} writes skin.mode, keeps each other key, and the query settings gives it`,
      set.body?.result?.ok === true && set.body.result.mode === mode && set.body.result.applied === false
        && JSON.stringify(written) === JSON.stringify({ note: 'kept', modes: { create: true }, kit: { refuseBuilds: ['core-js'] }, skin: { mode } })
        && read?.ok === true && read.mode === mode,
      JSON.stringify({ set: set.body, written, read }))
  }
  const before = readFileSync(settingsFile, 'utf8')
  const bad = await route('main', 'setSkin', { mode: 'sepia' })
  const code = bad.body?.ok === true && bad.body.result?.ok === false ? bad.body.result.code : undefined
  check('setSkin sepia refuses with bad-skin and keeps the file', code === 'bad-skin' && readFileSync(settingsFile, 'utf8') === before, JSON.stringify(bad.body))
  writeFileSync(settingsFile, JSON.stringify({ modes: { create: true } }))
}

/** A settings file that does not parse: the tab shows its error, and a switch does not change it. */
export async function brokenFilePart(settingsFile, route, check) {
  const broken = '{ "modes": { "create": false '
  writeFileSync(settingsFile, broken)
  const brokenRead = (await route('main', 'settings')).body?.result?.modes
  const brokenSet = await route('main', 'setMode', { mode: 'create', on: true })
  check('a settings file that does not parse shows its parse error, and setMode refuses with settings-unreadable and keeps the file',
    typeof brokenRead?.error === 'string' && brokenRead.error.includes('not JSON') && brokenSet.body?.result?.ok === false && brokenSet.body.result.code === 'settings-unreadable'
      && readFileSync(settingsFile, 'utf8') === broken,
    JSON.stringify({ brokenRead, brokenSet: brokenSet.body?.result, file: readFileSync(settingsFile, 'utf8') }))
}
