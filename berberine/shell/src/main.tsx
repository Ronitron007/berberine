import { Renderer } from '@openuidev/react-lang'
import { mountWidget, type ChildProps } from '@berberine/widget-kit'
import { CATALOG_ID, widgetLibrary } from './library.tsx'
import './scroll-thumb.ts'
import './styles.css'

function DefaultChild({ root, children }: ChildProps) {
  return <Renderer.Root {...root} library={widgetLibrary}>{children}</Renderer.Root>
}

mountWidget({ catalog: CATALOG_ID, child: DefaultChild })
