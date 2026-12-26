export interface TaughtWidget { slug: string, name: string }

const INTRO = 'I use berberine. It shows small widgets on my desktop, and you can use them.'
const SAVE = 'Please save these rules, so that each new chat knows them.'
const RULES = [
  '1. When an answer to me is longer than a few lines, think first if it can be a small tool that I use. If it can, show it in berberine.',
  '2. Each berberine widget has memories: when I want you to use it. Keep a copy of them. Each copy ends with a short code, the mark. When widget_list shows another mark, get the new memories with widget_describe, and replace your old copy.',
  '3. When I correct you about when to use a widget, save that in the widget with widget_memory and kind "when". Then tell me in one line.',
]
const LAST = 'When you are done, tell me in a short list what you saved. If you cannot save there, give me the lines to paste, and tell me where.'

function widgetParts(picks: readonly TaughtWidget[]): string[] {
  if (picks.length === 0) return []
  const which = picks.length === 1 ? 'this widget' : 'each of these widgets'
  const names = picks.map(({ slug, name }) => `${name} (${slug})`).join(', ')
  const morning = picks.find((widget) => widget.slug === 'morning')
  return [
    `Now get the memories of ${which} with widget_describe and part "memories", and save them in the same place: ${names}.`,
    ...(morning === undefined ? [] : [`Also set up a schedule that fills ${morning.name} each day at 8 am.`]),
  ]
}

export function requestText(place: string | undefined, picks: readonly TaughtWidget[]): string {
  const save = place === undefined ? SAVE : `${SAVE} ${place}`
  return [INTRO, save, ...RULES, ...widgetParts(picks), LAST].join('\n\n')
}
