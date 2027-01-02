const BACK_HELPERS = `
    const backOf = () => this.windows.get('sample').back.current
    const backPage = () => backOf()?.view.webContents
    const settled = async (side) => {
      for (const end = Date.now() + 10000; Date.now() < end; await sleep(30)) {
        if (side === 'front' ? backOf() === undefined : backOf()?.phase === 'settled') return true
      }
      return false
    }
    const turns = async () => {
      const seen = { hidden: false, flip: null }
      for (const end = Date.now() + 10000; Date.now() < end; await sleep(10)) {
        if (window.getOpacity() === 0) {
          const flip = backOf().flip.window
          const { width, height } = flip.getBounds()
          return { hidden: true, flip: { visible: flip.isVisible(), focused: window.isFocused(), width, height } }
        }
      }
      return seen
    }
    const size = () => window.getBounds().width + 'x' + window.getBounds().height`

export async function checkWmBack({ deadline, wmMain, saveWmShot, note }) {
  const turned = await wmMain(deadline, `${BACK_HELPERS}
    const before = size()
    window.focus()
    for (const end = Date.now() + 3000; Date.now() < end && !window.isFocused(); await sleep(30));
    if (!window.isFocused()) return { failed: 'the window did not take the focus' }
    const failed = await openMenu() ?? await press('settings')
    if (failed !== undefined) return { failed }
    const turn = await turns()
    if (!await settled('back')) return { failed: 'the back did not show: ' + String(backOf()?.phase) }
    const text = await backPage().executeJavaScript('document.querySelector("[data-brne=widget-back]")?.innerText ?? ""')
    const view = backOf().view
    const shot = { size: view.getBounds(), layers: [{ ...(await raw(backPage())), bounds: view.getBounds() }, { ...(await raw(contents)), bounds: bar.view.getBounds() }] }
    const done = await inView('done')
    const shown = window.getOpacity() === 1
    const focused = backPage().isFocused()
    const left = await press('done')
    if (left !== undefined) return { failed: left }
    const front = await settled('front')
    hover({ x: -100000, y: -100000 })
    return { turn, text, shot, done: done !== null, shown, focused, front, back: window.getOpacity() === 1, same: size() === before }`)
  note(`wm back: ${JSON.stringify({ ...turned, shot: turned?.shot === undefined ? null : 'taken' })}`)
  if (turned?.failed !== undefined) return `wm back: ${String(turned.failed)}`
  await saveWmShot('back.png', turned.shot)
  for (const [name, ok] of [['the window goes away during the turn, and the see-through window shows', turned.turn.hidden && turned.turn.flip.visible], ['the window comes back with Done', turned.shown && turned.done],
    ['the back shows the settings', /Turn off/u.test(turned.text) && /Position/u.test(turned.text)], ['the back has the focus', turned.focused],
    ['Done shows the widget and its header again', turned.front && turned.back], ['the window keeps its size', turned.same]]) {
    if (ok !== true) return `wm back: not true: ${name}`
  }
  return undefined
}
