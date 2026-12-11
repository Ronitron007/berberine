// Reader words for the window state model (WindowState.tla).
const list = (x) => (x === undefined || x === null ? [] : Array.isArray(x) ? x : Object.values(x))
const keys = (x) => (x === undefined || x === null || Array.isArray(x) ? [] : Object.keys(x))

const FIELD = { shown: 'shown', min: 'minimised', layer: 'layer', locked: 'lock', pos: 'position', chip: 'chip place', auto: 'auto-minimise' }

/** One value of a field, in words. */
function value(f, v) {
  switch (f) {
    case 'shown': return v ? 'shown' : 'hidden'
    case 'min': return v ? 'minimised' : 'not minimised'
    case 'layer': return `layer ${v}`
    case 'locked': return v ? 'locked' : 'unlocked'
    case 'pos': return v === 'd' ? 'at your drop' : v === 'a' ? 'at the agent place' : 'at the default place'
    case 'chip': return v === 'c' ? 'chip at your place' : 'chip at the window'
    case 'auto': return v ? 'auto-minimise on' : 'auto-minimise off'
    default: return `${f} ${String(v)}`
  }
}

/** The fields of a record that differ from a new widget, in words. */
function record(r) {
  const parts = [r.shown ? 'shown' : 'hidden']
  if (r.min) parts.push('minimised')
  if (r.layer === 'normal') parts.push('layer normal')
  if (r.locked) parts.push('locked')
  if (r.pos !== 'none') parts.push(value('pos', r.pos))
  if (r.chip !== 'none') parts.push('chip moved')
  if (r.auto) parts.push('auto-minimise')
  return parts.join(', ')
}

/** A change or the choices that wait: a partial function from fields to values. */
const change = (c) => keys(c).map((f) => value(f, c[f])).join(', ')

function screen(v, s) {
  if (!v.win[s]) return 'no window'
  if (v.vis[s] && v.cv[s]) return 'window and chip on screen'
  if (v.vis[s]) return `window on screen${v.focus === s ? ' with the focus' : ''}`
  if (v.cv[s]) return 'chip on screen'
  return 'nothing on screen'
}

export const state = (v) => {
  const slugs = Object.keys(v.live)
  const parts = [v.up ? 'host up' : 'host down']
  for (const s of slugs) {
    const life = v.live[s] === 'live' ? '' : ` (${v.live[s] === 'off' ? 'turned off' : 'removed'})`
    const chosen = list(v.rc[s])
    const waits = change(v.pd[s])
    const bits = [`${s}${life}: record ${record(v.rv[s])}${chosen.length > 0 ? `, you chose ${chosen.map((f) => FIELD[f]).join(' and ')}` : ''}`,
      `${screen(v, s)}${v.win[s] ? ` showing ${record(v.md[s])}` : ''}`]
    if (waits !== '') bits.push(`waits: ${waits}`)
    if (v.drag[s]) bits.push('drag')
    parts.push(bits.join('; '))
  }
  if (v.focus === 'panel') parts.push('panel open')
  return parts.join(' | ')
}

export const group = (v) => (v.up ? 'host up' : 'host down')
export const colors = { 'host up': 'teal', 'host down': 'pink' }
export const title = 'Widget windows: the record, the mirror in Electron main, and the screen'

/** The slug whose Electron or host data changed. */
function moved(from, to) {
  for (const s of Object.keys(to.live)) {
    for (const k of ['md', 'pd', 'vis', 'cv', 'drag', 'live', 'rv', 'sst', 'win']) {
      if (JSON.stringify(from[k][s]) !== JSON.stringify(to[k][s])) return s
    }
  }
  return Object.keys(to.live)[0]
}

function job(j) {
  const who = j.by === 'agent' ? 'an agent' : j.rid === 'route' ? 'your window choice' : j.rid === 'all' ? 'Show all or Hide all' : 'the panel'
  switch (j.kind) {
    case 'show': return `${who}: Show ${j.s}`
    case 'hide': return `${who}: Hide ${j.s}`
    case 'reset': return `${who}: Reset position of ${j.s}`
    case 'forget': return `the Remove of main forgets the record of ${j.s}`
    default: return `${who} for ${j.s}: ${change(j.ch)}`
  }
}

export const step = (action, from, to) => {
  const s = moved(from, to)
  switch (action) {
    case 'OpClose': return `you close ${s} on its window`
    case 'OpMinimise': return `you minimise ${s} on its window`
    case 'OpRestore': return `you click the chip of ${s}${to.focus === s ? ', and it opens with the focus' : ''}`
    case 'OpLayer': return `you change the layer of ${s} on its window`
    case 'OpLock': return `you ${to.md[s].locked ? 'lock' : 'unlock'} ${s} on its window`
    case 'OpAuto': return `you turn auto-minimise ${to.md[s].auto ? 'on' : 'off'} for ${s}`
    case 'DragStart': return `you start a drag of ${s}`
    case 'DragEnd': return `you drop ${s}`
    case 'ChipDrag': return `you drag the chip of ${s}`
    case 'ClickIn': return `you click in ${s}`
    case 'ClickOut': return 'you click in another app'
    case 'PanelOpen': return 'you open the panel'
    case 'PanelClose': return 'you close the panel'
    case 'MinimiseAll': return 'you press Minimise all'
    case 'BringAllToFront': return 'you press Bring all to front'
    case 'PanelJob': case 'PanelShow': case 'PanelHide': case 'PanelSet': case 'PanelReset': case 'ShowAll': case 'HideAll': case 'AgentSet': {
      const added = list(to.chain).slice(list(from.chain).length)
      if (added.length === 0) return `an agent calls window_set of ${s}, and the call refuses at once`
      return `${added.map(job).join('; ')} goes on the write chain`
    }
    case 'LifeStep': case 'TurnOff': case 'TurnOn': case 'RemoveMain': case 'AgentRemove': case 'Install': {
      const was = from.live[s]
      const now = to.live[s]
      if (now === 'off') return `you turn ${s} off`
      if (was === 'off' && now === 'live') return `you turn ${s} on`
      if (now === 'live') return `an agent installs ${s} again`
      const forgets = list(to.chain).length > list(from.chain).length
      return forgets ? `you remove ${s} in the panel` : `an agent removes ${s}`
    }
    case 'Connect': return 'Electron main connects to the events of the host'
    case 'FrameArrive': {
      const fr = list(from.sse)[0]
      if (fr === undefined) return 'Electron main gets a frame'
      if (fr.t === 'hello') return 'Electron main gets the hello frame'
      if (fr.t === 'removed') return `Electron main gets the frame removed of ${fr.s}`
      return `Electron main gets the frame ${fr.t} of ${fr.s}: ${record(fr.d)}`
    }
    case 'Flush': return `Electron main sends the choices of ${s}: ${change(to.snd[s])}`
    case 'RouteArrive': return to.sst[s] === 'host' ? `the route puts the choices of ${s} on the write chain` : `the route answers no-window for ${s}, so the choices wait`
    case 'ChainTurn': {
      const j = list(from.chain)[0]
      if (j === undefined) return 'the host writes'
      if (j.kind === 'forget') return `the host forgets the record of ${j.s} (the Remove of main)`
      const frame = list(to.sse).length > list(from.sse).length
      const wrote = frame || JSON.stringify(from.rv[j.s]) !== JSON.stringify(to.rv[j.s])
      return wrote ? `the host writes ${job(j)}` : `the host refuses ${job(j)}`
    }
    case 'AnswerArrive': return from.ans[s] === 'later' ? `the send of ${s} fails, so the choices wait` : `the answer stored reaches Electron main for ${s}`
    case 'HostKill': return 'the host dies'
    case 'HostStart': return 'the next host starts'
    case 'Done': return 'nothing more happens'
    default: return action
  }
}
