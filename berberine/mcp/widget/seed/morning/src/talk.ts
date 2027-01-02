import type { z } from 'zod'
import { known } from './cards'
import type { Owed } from './questions'
import type { message } from './schemas'
import type { Day, Scope, Talk } from './state'

type Message = z.infer<typeof message> & { urgent?: boolean | undefined, owes?: Owed | undefined }

export function speak(day: Day, w: Scope, by: Talk['by'], { text, about, urgent, owes }: Message): Promise<{ day: string }> {
  if (urgent === true) w.attention()
  return day.edit(w, (state, now) => {
    const card = about === undefined || about.startsWith('day:') ? undefined : known(state.core, about)
    const line: Talk = {
      at: Date.now(),
      day: now,
      by,
      text,
      ...(about === undefined ? {} : { about }),
      ...(card === undefined ? {} : { title: card.title }),
      ...(urgent === true ? { urgent } : {}),
      ...(owes === undefined ? {} : { answer: true, owed: owes }),
    }
    return { ...state, talk: [...state.talk, line].slice(-200) }
  })
}

export function looseNote(talk: Talk[], at: number): Talk {
  const found = talk.find((line) => line.at === at && line.about === undefined && line.gone !== true)
  if (found === undefined) throw new Error('There is no such loose note.')
  return found
}
