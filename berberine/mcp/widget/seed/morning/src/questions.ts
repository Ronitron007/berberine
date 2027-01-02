import { z } from 'zod'

const WHEN = { now: 'at once', today: 'later today', tomorrow: 'from tomorrow' } as const
const cardId = z.string().min(1).max(60)
const words = (most: number, about: string) => z.string().trim().min(1).max(most).describe(about)

const answer = z.object({
  label: words(40, 'the answer, in the words of the user'),
  then: words(110, 'what this answer changes, said to the user, clear without the question, with no time in it: "The tax letter gets Monday morning"'),
  when: z.enum(['now', 'today', 'tomorrow']).describe('now: does happens the moment that the user presses. today, tomorrow: a promise that a later plan has to carry out'),
  does: z.object({ do: z.enum(['done', 'tomorrow', 'drop', 'back']), id: cardId }).optional()
    .describe('only with now: mark a card done, move it to tomorrow, drop it, or put it back on the ruler'),
}).refine((one) => (one.when === 'now') === (one.does !== undefined), 'An answer with when "now" needs does, and only that one has it.')

export const question = z.object({
  name: words(24, 'a word or two that names the question, such as Tax letter'),
  question: words(200, 'the question, in one sentence'),
  why: words(200, 'what you know already, when that helps the user answer').optional(),
  about: cardId.optional().describe('the card it is about: the question then shows inside that card'),
  answers: z.array(answer).min(2).max(3),
})
export type Question = z.infer<typeof question>

export interface Owed { line: string, when: 'today' | 'tomorrow', ask?: Question }

export const promise = z.object({ line: words(160, 'what the user gets for pressing it'), when: z.enum(['today', 'tomorrow']) })

export const painting = z.object({
  name: words(24, 'a word or two that names the idea'),
  screen: z.string().min(1).max(40_000).describe('the program, with the real words of the user. It has to do the real work, not show a sample'),
  what: words(90, 'the idea in general words, said to the user, such as: finish a sentence instead of starting from a blank page'),
  because: words(160, 'what the user keeps doing or avoiding that it answers, said to the user'),
  seen: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).min(2).max(7).describe('the days that show it. One day is not a pattern'),
  changes: words(160, 'what the user sees happen after using it, at once and later'),
  leaves: words(120, 'what takes it away'),
  replaces: words(120, 'what goes out when the user keeps it'),
  next: z.array(words(60, 'another widget or card with the same problem')).max(3),
})
export type Painted = Omit<z.infer<typeof painting>, 'screen'> & { day: string }

export interface Tried { at: number, name: string, what: string, because: string, next: string[], kept: boolean | null }

export const lineOf = ({ then, when }: Question['answers'][number]) => `${then}, ${WHEN[when]}`

export function screenOf({ name, question: text, why, answers }: Question): string {
  const quoted = (value: string) => JSON.stringify(value)
  const rows = answers.map((_one, index) => `r${String(index)}`)
  return [
    `root = Card([${['q', ...(why === undefined ? [] : ['w']), ...rows].join(', ')}])`,
    `q = Text(${quoted(text)}, "lg")`,
    ...(why === undefined ? [] : [`w = Text(${quoted(why)})`]),
    ...answers.flatMap((one, index) => {
      const at = String(index)
      return [
        `r${at} = Row([b${at}, t${at}])`,
        `m${at} = Mutation("answer", {name: ${quoted(name)}, pick: ${at}})`,
        `b${at} = Button(${quoted(one.label)}, Action([@Run(m${at})]), "outline")`,
        `t${at} = Text(${quoted(`${lineOf(one)}.`)})`,
      ]
    }),
  ].join('\n')
}

export function refuseDeadEnds(name: string, screen: string): void {
  const idle = [...screen.matchAll(/(\w+)\s*=\s*Mutation\(/g)].flatMap((match) => match[1] ?? []).filter((id) => !new RegExp(`@Run\\(\\s*${id}\\s*\\)`).test(screen))
  const [first] = idle
  if (first !== undefined) throw new Error(`Nothing runs ${idle.join(', ')}. Write Button("Yes", Action([@Run(${first})])).`)
  const closes = [...screen.matchAll(/Mutation\(\s*"drop"\s*,\s*\{\s*"?name"?\s*:\s*"([^"]*)"/g)].some((match) => match[1] === name)
  if (!screen.includes('Mutation(') || closes) return
  throw new Error(`“${name}” would stay on the screen after the user answers. Take it away as the last step: close = Mutation("drop", {name: "${name}"}), Button("Yes", Action([@Run(yes), @Run(close)])).`)
}
