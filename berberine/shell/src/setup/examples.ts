/**
 * The example requests of the step Try it (`first_run.wizard.examples`). This is the one list of the examples. Each
 * request makes a widget with no account and no key.
 * @module @berberine/shell/setup/examples
 */

/** One example: a short title for the card, and the request to copy. */
export interface Example {
  title: string
  request: string
}

/**
 * first_run.wizard.first_request: the test request of a long wait. It makes the app call berberine and changes nothing.
 */
export const CHECK_REQUEST = 'Can you list my berberine widgets?'

export const EXAMPLES: readonly Example[] = [
  { title: 'Pomodoro timer', request: 'Make me a berberine widget: a pomodoro timer with start, pause, and reset.' },
  { title: 'To-do list', request: 'Make me a berberine widget: a to-do list that I can check off.' },
  { title: 'World clock', request: 'Make me a berberine widget: a clock that shows the time in London, New York, and Tokyo.' },
]

/** first_run.wizard.first_request: the first request that the step Connect shows after the add. */
export const STARTER: Example = EXAMPLES[0] ?? { title: 'Pomodoro timer', request: 'Make me a berberine widget: a pomodoro timer with start, pause, and reset.' }
