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
    kit: {
      description: 'The version of the components',
      toolbar: { title: 'Components', icon: 'component', dynamicTitle: true, items: [{ value: 'today', title: 'Components: today' }, { value: 'next', title: 'Components: next' }] },
    },
  },
  initialGlobals: { skin: 'system', kit: 'today' },
  decorators: [function WidgetWindow(Story, { globals, parameters, viewMode }) {
    const skin = globals['skin'] as Skin
    useLayoutEffect(() => { applySkin(skin) }, [skin])
    useLayoutEffect(() => { document.body.dataset['kit'] = String(globals['kit']) }, [globals])
    return (
      <div className="bg-card p-4 text-foreground" style={{ width: parameters['wide'] === true ? 'clamp(320px, 100vw, 672px)' : 320, minHeight: viewMode === 'docs' && parameters['tall'] !== true ? undefined : 300 }}>
        <Story />
      </div>
    )
  }],
}

export default preview
