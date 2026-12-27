import { setTimeout as delay } from 'node:timers/promises'

export async function setDockHide({ deadline, hostWidgets, note }, hide) {
  const out = await hostWidgets(deadline, "async (widgets, hide) => widgets.call('main', 'setDockHide', { hide }, { caller: 'smoke-wm' })", [hide])
  note(`dock setDockHide ${String(hide)}: ${JSON.stringify(out?.result ?? out)}`)
  return out?.result?.hide === hide && out.result.applied === true ? undefined : `setDockHide ${String(hide)} did not reach Electron main: ${JSON.stringify(out)}`
}

export async function checkDockSwitch({ deadline, target, evaluate, clickMain, withWidgetWindows, settingsFileValue, note }) {
  const read = async () => ({
    page: JSON.parse(String(await evaluate(target.webSocketDebuggerUrl, `JSON.stringify((() => {
      const control = document.querySelector('[data-brne=settings-skin] [data-brne=dock-hide-switch]')
      return { on: control?.getAttribute('aria-checked') ?? null, busy: control?.disabled ?? null, note: document.querySelector('[data-brne=dock-hide-note]')?.textContent ?? null }
    })())`, deadline))),
    file: settingsFileValue()?.dock?.hide ?? null,
    main: await withWidgetWindows(deadline, 'function () { return this.dock.hides }'),
  })
  const start = await read()
  note(`main settings dock start=${JSON.stringify(start)}`)
  if (start.page.on !== 'false' || start.main !== false) return `main settings: the dock hides by default: ${JSON.stringify(start)}`
  for (const hide of [true, false]) {
    if (await clickMain(target, '[data-brne=dock-hide-switch]', deadline) !== true) return 'main settings: no switch that hides the dock'
    const done = (value) => value.page.on === String(hide) && value.page.busy === false && value.file === hide && value.main === hide
    let seen = await read()
    for (const end = Math.min(deadline, Date.now() + 15_000); Date.now() < end && !done(seen); await delay(100)) seen = await read()
    note(`main settings dock hide=${String(hide)} ${JSON.stringify(seen)}`)
    if (!done(seen) || seen.page.note !== null) return `main settings: the switch did not set dock.hide to ${String(hide)} in the file and in Electron main at once: ${JSON.stringify(seen)}`
  }
  return undefined
}
