import { Renderer } from '@openuidev/react-lang'
import { widgetLibrary } from '@berberine/shell/library'

export interface ProgramProps {
  text: string
}

export function Program({ text }: ProgramProps) {
  return (
    <Renderer.Root response={text} library={widgetLibrary} onError={(errors) => { for (const error of errors) console.error(`program error: ${error.message}`) }}>
      <Renderer.Content />
    </Renderer.Root>
  )
}
