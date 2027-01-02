import { z } from 'zod'

type Rule = readonly [inside: string, look: string]
interface Kind { about: string, on?: string, own: string, forms: Record<string, readonly Rule[]> }

const space = (steps: number) => `calc(var(--spacing) * ${String(steps)})`
const CLOSE = `max(24px, ${space(6)})`
const TICK = space(8)
const SIDE = `var(--brne-option-side, ${space(2)})`
const LABEL_SHOWS = ':where(:has(> :first-child:not(.sr-only)))'

export const ARRANGEMENTS = {
  actions: {
    about: 'the Buttons at the end of a Card, a StatusCard, and a Dialog',
    own: 'start',
    forms: {
      start: [['', 'justify-content: flex-start']],
      end: [['', 'justify-content: flex-end']],
      fill: [[' > *', 'flex: 1 1 0; min-width: min-content']],
    },
  },
  labels: {
    about: 'the label of a field',
    own: 'above',
    forms: {
      above: [['', 'display: flex; flex-direction: column']],
      beside: [
        [LABEL_SHOWS, `display: grid; grid-template-columns: fit-content(40%) minmax(0, 1fr); align-items: baseline`],
        [`${LABEL_SHOWS} > :first-child`, `padding-inline-end: max(0px, calc(${space(3)} - var(--brne-field-gap, ${space(1)})))`],
        [`${LABEL_SHOWS} > :not(:first-child)`, 'grid-column: 2'],
      ],
    },
  },
  rows: {
    about: 'the rows of a List',
    own: 'lines',
    forms: {
      lines: [],
      apart: [['', `--brne-between: 0px; row-gap: ${space(1)}`]],
    },
  },
  tabs: {
    about: 'the bar of Tabs',
    own: 'fit',
    forms: {
      fit: [['', 'width: fit-content']],
      fill: [['', 'width: 100%']],
    },
  },
  titles: {
    about: 'the title of a Dialog, and the head of a Card with no action',
    own: 'start',
    forms: {
      start: [],
      center: [
        [':where(:not(:has(> [data-slot=card-action], > [data-brne=dialog-close])))', 'text-align: center'],
        [' > :where(:has(+ [data-brne=dialog-close]))', `flex: 1; text-align: center; padding-inline-start: calc(${CLOSE} + ${space(2)})`],
      ],
    },
  },
  popups: {
    about: 'the edge of a popup that lines up with its button. With `mixed`, a list starts where its button starts, and a box stands in the middle',
    on: 'body',
    own: 'mixed',
    forms: {
      mixed: [],
      start: [['', '--brne-popups-edge: start']],
      center: [['', '--brne-popups-edge: center']],
      end: [['', '--brne-popups-edge: end']],
    },
  },
  tick: {
    about: 'the mark of the picked option in a Select and a Combobox',
    own: 'end',
    forms: {
      end: [['', `padding-inline: ${SIDE} ${TICK}`], [' > .brne-tick-mark', `inset-inline-end: ${space(2)}`]],
      start: [['', `padding-inline: ${TICK} ${SIDE}`], [' > .brne-tick-mark', `inset-inline: ${space(2)} auto`]],
    },
  },
} as const satisfies Record<string, Kind>

export type Arranged = keyof typeof ARRANGEMENTS
export const ARRANGED = Object.keys(ARRANGEMENTS) as Arranged[]
const formsOf = (name: Arranged): Kind['forms'] => ARRANGEMENTS[name].forms
const placeOf = (name: Arranged) => { const { on }: Kind = ARRANGEMENTS[name]; return on ?? `.brne-${name}` }

const either = new Intl.ListFormat('en', { type: 'disjunction' })
const choice = (name: Arranged) => {
  const names = Object.keys(formsOf(name))
  return z.enum(names, `write ${either.format(names)}`).optional()
}
export const arrangement = z.strictObject(Object.fromEntries(ARRANGED.map((name) => [name, choice(name)])) as Record<Arranged, ReturnType<typeof choice>>)
export type Arrangement = z.output<typeof arrangement>

export const formRules = (name: Arranged, form: string, scope = '') => (formsOf(name)[form] ?? []).map(([inside, look]) => `${scope}${placeOf(name)}${inside} { ${look} }`)
export const ownForms = () => ARRANGED.flatMap((name) => formRules(name, ARRANGEMENTS[name].own)).join('\n')
