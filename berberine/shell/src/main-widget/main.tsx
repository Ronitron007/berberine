import { Renderer } from '@openuidev/react-lang'
import { mountWidget, type ChildProps } from '@berberine/widget-kit'
import { MAIN_CATALOG, mainLibrary } from './library.tsx'
import '../scroll-thumb.ts'
import '../styles.css'
import './main.css'

function MainChild({ root, children }: ChildProps) {
  return <Renderer.Root {...root} library={mainLibrary}>{children}</Renderer.Root>
}

mountWidget({ catalog: MAIN_CATALOG, child: MainChild, openGate: true })
