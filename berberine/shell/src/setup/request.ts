export type StarterId = 'handoff' | 'canvas' | 'scene-slot' | 'morning'

export interface StarterWidget {
  id: StarterId
  name: string
  about: string
  request: string
}

export const STARTER_WIDGETS: readonly StarterWidget[] = [
  {
    id: 'handoff',
    name: 'Sync',
    about: 'What you asked each chat to do.',
    request: 'Sync (the widget "handoff"): keep my list of what I ask you for. Add each thing that I ask for before you start on it, and tick it when it is done. Add this message as the first one.',
  },
  {
    id: 'canvas',
    name: '2D canvas',
    about: 'You and your chat app draw together.',
    request: '2D canvas (the widget "canvas"): draw a simple picture that shows how you and my widgets work together. When I ask how something works, draw it there.',
  },
  {
    id: 'scene-slot',
    name: '3D scene',
    about: 'Turn an object and take it apart.',
    request: '3D scene (the widget "scene-slot"): build a small desk lamp in 3D, with names on its parts and a control that pulls them apart.',
  },
  {
    id: 'morning',
    name: 'Morning',
    about: 'Your day in one place, at 8 am.',
    request: 'Morning (the widget "morning"): set up a schedule that runs each day at 8 am. It brings together what I have connected to you, such as my calendar and my mail, and shows my day in this widget. Do it one time now, so that I can see it.',
  },
]

const GENERAL = 'I use berberine. It shows small widgets on my desktop, and you can use them. Call berberine_modes first, then widget_list to see the widgets that I have. Open a widget when you change it, so that I can see it. Use plain words with me.'
const LAST = 'When you are done, tell me what I can see now, and ask me what I want next.'

export function requestText(picks: ReadonlySet<StarterId>): string {
  const parts = STARTER_WIDGETS.filter((widget) => picks.has(widget.id)).map((widget) => widget.request)
  return [GENERAL, ...parts, LAST].join('\n\n')
}
