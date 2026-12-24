export interface Example {
  title: string
  request: string
}

export const CHECK_REQUEST = 'Can you list my berberine widgets?'

export const EXAMPLES: readonly Example[] = [
  { title: 'Pomodoro timer', request: 'Make me a berberine widget: a pomodoro timer with start, pause, and reset.' },
  { title: 'To-do list', request: 'Make me a berberine widget: a to-do list that I can check off.' },
  { title: 'World clock', request: 'Make me a berberine widget: a clock that shows the time in London, New York, and Tokyo.' },
]

export const STARTER: Example = EXAMPLES[0] ?? { title: 'Pomodoro timer', request: 'Make me a berberine widget: a pomodoro timer with start, pause, and reset.' }
