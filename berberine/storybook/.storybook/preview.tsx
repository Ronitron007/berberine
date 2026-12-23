import { useLayoutEffect } from 'react'
import type { Preview } from '@storybook/react-vite'
import { applySkin, type Skin } from './skin.ts'
import './preview.css'

const preview: Preview = {
  parameters: {
    layout: 'fullscreen',
    controls: { expanded: true },
  },
  globalTypes: {
    skin: {
      description: 'The skin of the widget',
      toolbar: { title: 'Skin', icon: 'contrast', dynamicTitle: true, items: [{ value: 'system', title: 'Skin: system' }, { value: 'light', title: 'Skin: light' }, { value: 'dark', title: 'Skin: dark' }] },
    },
  },
  initialGlobals: { skin: 'system' },
  decorators: [function WidgetWindow(Story, { globals, parameters, viewMode }) {
    const skin = globals['skin'] as Skin
    useLayoutEffect(() => { applySkin(skin) }, [skin])
    return (
      <div className="bg-card p-4 text-foreground" style={{ width: parameters['wide'] === true ? 'clamp(320px, 100vw, 672px)' : 320, minHeight: viewMode === 'docs' && parameters['tall'] !== true ? undefined : 300 }}>
        <Story />
      </div>
    )
  }],
}

export default preview
