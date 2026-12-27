import { readFileSync, writeFileSync } from 'node:fs'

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

export async function dockHidePart(settingsFile, route, check) {
  writeFileSync(settingsFile, JSON.stringify({ note: 'kept', skin: { mode: 'dark' } }))
  const none = (await route('main', 'settings')).body?.result?.dock
  check('with no key dock, the query settings gives a dock that does not hide', none?.ok === true && none.hide === false, JSON.stringify(none))
  for (const hide of [true, false]) {
    const set = await route('main', 'setDockHide', { hide })
    const written = JSON.parse(readFileSync(settingsFile, 'utf8'))
    const read = (await route('main', 'settings')).body?.result?.dock
    check(`setDockHide ${String(hide)} writes dock.hide, keeps each other key, and the query settings gives it`,
      set.body?.result?.ok === true && set.body.result.hide === hide && set.body.result.applied === false
        && JSON.stringify(written) === JSON.stringify({ note: 'kept', skin: { mode: 'dark' }, dock: { hide } }) && read?.ok === true && read.hide === hide,
      JSON.stringify({ set: set.body, written, read }))
  }
  writeFileSync(settingsFile, JSON.stringify({ modes: { create: true } }))
}

export async function brokenFilePart(settingsFile, route, check) {
  const broken = '{ "modes": { "create": false '
  writeFileSync(settingsFile, broken)
  const brokenRead = (await route('main', 'settings')).body?.result?.modes
  const brokenSet = await route('main', 'setMode', { mode: 'create', on: true })
  const brokenDock = await route('main', 'setDockHide', { hide: true })
  check('a settings file that does not parse shows its parse error, and setMode and setDockHide refuse with settings-unreadable and keep the file',
    typeof brokenRead?.error === 'string' && brokenRead.error.includes('not JSON') && brokenSet.body?.result?.ok === false && brokenSet.body.result.code === 'settings-unreadable'
      && brokenDock.body?.result?.code === 'settings-unreadable'
      && readFileSync(settingsFile, 'utf8') === broken,
    JSON.stringify({ brokenRead, brokenSet: brokenSet.body?.result, file: readFileSync(settingsFile, 'utf8') }))
}
