import { Renderer } from '@openuidev/react-lang'
import { widgetLibrary } from '@berberine/shell/library'

// The one way that a story draws an OpenUI program: with the library of the shared page, as an agent writes it. A program
// error goes to the console, so the check of the Storybook fails on it.

export interface ProgramProps {
  /** The OpenUI program. */
  text: string
}

/** Draws one program with the library of the shared page. */
export function Program({ text }: ProgramProps) {
  return (
    <Renderer.Root response={text} library={widgetLibrary} onError={(errors) => { for (const error of errors) console.error(`program error: ${error.message}`) }}>
      <Renderer.Content />
    </Renderer.Root>
  )
}
